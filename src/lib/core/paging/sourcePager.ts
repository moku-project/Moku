import { eachLimit } from '#lib/core/pool.ts'

export interface PageResult<T> { items: T[]; hasNextPage: boolean }
export interface PagerState { loading: boolean; loadingMore: boolean; hasMore: boolean }

export interface PagerOptions<S, T> {
  fetch:        (source: S, page: number, signal: AbortSignal) => Promise<PageResult<T>>
  key:          (item: T) => string
  // Already deduped against this source's earlier pages.
  onItems:      (items: T[], source: S) => void
  onChange:     (state: PagerState) => void
  onError?:     (error: unknown, source: S, page: number) => void
  firstPages?:  number
  morePages?:   number
  concurrency?: number
}

interface Cursor { next: number; seen: Set<string>; failed: boolean }

// Pages several sources at once: each keeps its own next page and stops at its end, on an error, or when it repeats itself.
export class SourcePager<S, T> {
  #opts: PagerOptions<S, T>
  #cursors = new Map<S, Cursor>()
  #ctrl: AbortController | null = null
  #state: PagerState = { loading: false, loadingMore: false, hasMore: false }

  constructor(opts: PagerOptions<S, T>) { this.#opts = opts }

  get state(): PagerState { return this.#state }

  start(sources: readonly S[]): Promise<void> {
    this.#ctrl?.abort()
    const ctrl = this.#ctrl = new AbortController()
    this.#cursors = new Map(sources.map(s => [s, { next: 1, seen: new Set<string>(), failed: false }]))
    this.#set({ loading: sources.length > 0, loadingMore: false })
    return this.#run(ctrl, [...sources], this.#opts.firstPages ?? 1, 'loading')
  }

  more(): Promise<void> {
    const ctrl = this.#ctrl
    if (!ctrl || this.#state.loading || this.#state.loadingMore) return Promise.resolve()
    const ready = [...this.#cursors].filter(([, c]) => c.next > 0 && !c.failed).map(([s]) => s)
    if (!ready.length) return Promise.resolve()
    this.#set({ loadingMore: true })
    return this.#run(ctrl, ready, this.#opts.morePages ?? 1, 'loadingMore')
  }

  // Gives sources whose last page failed another go.
  retry(): Promise<void> {
    for (const c of this.#cursors.values()) c.failed = false
    return this.more()
  }

  cancel(): void {
    this.#ctrl?.abort()
    this.#ctrl = null
    this.#cursors = new Map()
    this.#set({ loading: false, loadingMore: false })
  }

  async #run(ctrl: AbortController, sources: S[], pages: number, flag: 'loading' | 'loadingMore') {
    await eachLimit(sources, this.#opts.concurrency ?? 4, s => this.#pages(ctrl.signal, s, pages), () => ctrl.signal.aborted)
    if (!ctrl.signal.aborted) this.#set({ [flag]: false })
  }

  async #pages(signal: AbortSignal, source: S, count: number) {
    const c = this.#cursors.get(source)
    if (!c) return
    for (let i = 0; i < count && c.next > 0; i++) {
      const page = c.next
      let result: PageResult<T>
      try {
        result = await this.#opts.fetch(source, page, signal)
      } catch (e) {
        if (signal.aborted) return
        c.failed = true
        this.#opts.onError?.(e, source, page)
        this.#set({})
        return
      }
      if (signal.aborted) return
      const fresh = result.items.filter(item => !c.seen.has(this.#opts.key(item)))
      for (const item of fresh) c.seen.add(this.#opts.key(item))
      // A source that keeps returning the same page would otherwise be asked forever.
      c.next = result.hasNextPage && fresh.length > 0 ? page + 1 : 0
      if (fresh.length) this.#opts.onItems(fresh, source)
      this.#set({})
    }
  }

  #set(patch: Partial<PagerState>) {
    const hasMore = [...this.#cursors.values()].some(c => c.next > 0 && !c.failed)
    this.#state = { ...this.#state, ...patch, hasMore }
    this.#opts.onChange(this.#state)
  }
}
