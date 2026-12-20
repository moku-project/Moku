// Pages through one or more feeds (a source's popular list, a search on one source) into one list, with no DOM or Svelte, so it runs in node:test.

export interface Page<T> {
  items:       T[];
  hasNextPage: boolean;
}

export interface Feed<T> {
  id:      string;
  fetch:   (page: number, signal: AbortSignal) => Promise<Page<T>>;
  // Items from this feed that fail this are dropped after fetching, for filters that depend on the feed.
  accept?: (item: T) => boolean;
}

export interface FeedState {
  id:      string;
  loading: boolean;
  hasMore: boolean;
  // Pages fetched so far.
  pages:   number;
  error:   unknown;
}

export interface PagedSnapshot<T> {
  items:       T[];
  // True during the first load after start(), false during loadMore().
  loading:     boolean;
  loadingMore: boolean;
  hasMore:     boolean;
  feeds:       FeedState[];
  // A feed failed and retry() would try it again.
  failed:      boolean;
}

export interface PagedOptions<T> {
  // An item is dropped when any of its keys was already added; the first key is its identity.
  keys:          (item: T) => (string | null | undefined)[];
  accept?:       (item: T) => boolean;
  limit?:        number;
  concurrency?:  number;
  firstPages?:   number;
  pagesPerLoad?: number;
  onChange?:     (snapshot: PagedSnapshot<T>) => void;
}

interface FeedRun<T> {
  feed:     Feed<T>;
  state:    FeedState;
  nextPage: number;
  // Identities this feed has returned, for spotting a page with nothing new.
  fetched:  Set<string>;
}

export class PagedCollection<T> {
  private opts: Required<Omit<PagedOptions<T>, "accept" | "onChange">> & Pick<PagedOptions<T>, "accept" | "onChange">;
  private runs: FeedRun<T>[] = [];
  private items: T[] = [];
  private seen = new Set<string>();
  private ctrl: AbortController | null = null;
  private phase: "idle" | "first" | "more" = "idle";
  private current: PagedSnapshot<T>;

  constructor(options: PagedOptions<T>) {
    this.opts = { limit: Infinity, concurrency: 4, firstPages: 1, pagesPerLoad: 1, ...options };
    this.current = this.build();
  }

  get snapshot(): PagedSnapshot<T> {
    return this.current;
  }

  // Drops everything, cancels anything in flight and loads the first pages of these feeds.
  start(feeds: Feed<T>[]): Promise<void> {
    this.abort();
    this.runs = feeds.map((feed) => ({ feed, nextPage: 1, fetched: new Set<string>(), state: { id: feed.id, loading: false, hasMore: true, pages: 0, error: null } }));
    if (feeds.length === 0) { this.emit(); return Promise.resolve(); }
    return this.run("first", this.opts.firstPages, this.runs);
  }

  loadMore(): Promise<void> {
    if (this.phase !== "idle" || !this.current.hasMore) return Promise.resolve();
    return this.run("more", this.opts.pagesPerLoad, this.runs.filter((r) => r.state.hasMore && r.state.error == null));
  }

  // Tries failed feeds again from the page that failed.
  retry(): Promise<void> {
    if (this.phase !== "idle") return Promise.resolve();
    const failed = this.runs.filter((r) => r.state.error != null);
    if (failed.length === 0) return Promise.resolve();
    // A feed that never loaded a page gets the first load's page count.
    const neverLoaded = failed.every((r) => r.state.pages === 0);
    for (const r of failed) r.state = { ...r.state, error: null, hasMore: true };
    return this.run(this.items.length === 0 ? "first" : "more", neverLoaded ? this.opts.firstPages : this.opts.pagesPerLoad, failed);
  }

  // Cancels anything in flight and empties the list.
  reset(): void {
    this.abort();
    this.runs = [];
    this.emit();
  }

  dispose(): void {
    this.abort();
  }

  private abort(): void {
    this.ctrl?.abort();
    this.ctrl = null;
    this.phase = "idle";
    this.items = [];
    this.seen.clear();
  }

  private async run(phase: "first" | "more", pages: number, targets: FeedRun<T>[]): Promise<void> {
    if (targets.length === 0) return;
    const ctrl = new AbortController();
    this.ctrl = ctrl;
    this.phase = phase;
    for (const r of targets) r.state = { ...r.state, loading: true };
    this.emit();

    let next = 0;
    const worker = async () => {
      while (next < targets.length && !ctrl.signal.aborted) {
        const r = targets[next++];
        await this.fetchPages(r, pages, ctrl.signal);
        if (ctrl.signal.aborted) return;
        r.state = { ...r.state, loading: false };
        this.emit();
      }
    };
    await Promise.all(Array.from({ length: Math.min(this.opts.concurrency, targets.length) }, worker));
    if (ctrl.signal.aborted) return;
    this.phase = "idle";
    this.emit();
  }

  private async fetchPages(r: FeedRun<T>, pages: number, signal: AbortSignal): Promise<void> {
    for (let i = 0; i < pages && r.state.hasMore && !this.full(); i++) {
      let page: Page<T>;
      try {
        page = await r.feed.fetch(r.nextPage, signal);
      } catch (e) {
        if (signal.aborted) return;
        r.state = { ...r.state, error: e, hasMore: false };
        return;
      }
      if (signal.aborted) return;
      // A page with nothing new would come back the same forever, so the feed stops there.
      const fresh = page.items.filter((it) => !r.fetched.has(this.identity(it)));
      for (const it of fresh) r.fetched.add(this.identity(it));
      r.nextPage += 1;
      r.state = { ...r.state, pages: r.state.pages + 1, hasMore: page.hasNextPage && fresh.length > 0 };
      this.add(fresh.filter((it) => r.feed.accept?.(it) ?? true));
      this.emit();
    }
  }

  private identity(item: T): string {
    return this.opts.keys(item)[0] ?? "";
  }

  private add(incoming: T[]): void {
    const added: T[] = [];
    for (const it of incoming) {
      if (this.full(added.length)) break;
      if (this.opts.accept && !this.opts.accept(it)) continue;
      const keys = this.opts.keys(it).filter((k): k is string => !!k);
      if (keys.some((k) => this.seen.has(k))) continue;
      for (const k of keys) this.seen.add(k);
      added.push(it);
    }
    if (added.length) this.items = [...this.items, ...added];
  }

  private full(pending = 0): boolean {
    return this.items.length + pending >= this.opts.limit;
  }

  private build(): PagedSnapshot<T> {
    const feeds = this.runs.map((r) => r.state);
    return {
      items:       this.items,
      loading:     this.phase === "first",
      loadingMore: this.phase === "more",
      hasMore:     !this.full() && feeds.some((f) => f.hasMore && f.error == null),
      feeds,
      failed:      feeds.some((f) => f.error != null),
    };
  }

  private emit(): void {
    this.current = this.build();
    this.opts.onChange?.(this.current);
  }
}
