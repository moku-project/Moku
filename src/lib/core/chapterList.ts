import type { Chapter } from '#lib/types/index.ts'

export type ChapterSortMode = 'source' | 'chapterNumber' | 'uploadDate'
export type ChapterSortDir  = 'asc' | 'desc'

export type ChapterShowKey = 'unread' | 'downloaded' | 'bookmarked'
export type ChapterShowFilter = Partial<Record<ChapterShowKey, 'only' | 'hide'>>

const SHOW_KEYS: ChapterShowKey[] = ['unread', 'downloaded', 'bookmarked']

// A chapter read in any copy isn't unread, as readProgress counts it.
export function filterChapters(list: Chapter[], filter: ChapterShowFilter): Chapter[] {
  const keys = SHOW_KEYS.filter(k => filter[k])
  if (!keys.length) return list
  const readNumbers = new Set(list.filter(c => c.read && c.chapterNumber > 0).map(c => c.chapterNumber))
  const has: Record<ChapterShowKey, (c: Chapter) => boolean> = {
    unread:     c => !c.read && !readNumbers.has(c.chapterNumber),
    downloaded: c => c.downloaded,
    bookmarked: c => c.bookmarked,
  }
  return list.filter(c => keys.every(k => has[k](c) === (filter[k] === 'only')))
}

export interface ChapterDisplayPrefs {
  sortMode?:           ChapterSortMode
  sortDir?:            ChapterSortDir
  preferredScanlator?: string
  scanlatorFilter?:    string[]
  scanlatorBlacklist?: string[]
  scanlatorForce?:     boolean
}

function uploadMs(v: string | null | undefined): number {
  if (!v) return 0
  if (/^\d+$/.test(v)) { const n = Number(v); return n > 1e10 ? n : n * 1000 }
  const t = Date.parse(v)
  return Number.isNaN(t) ? 0 : t
}

function sortByMode(a: Chapter, b: Chapter, mode: ChapterSortMode): number {
  const bySource = a.sourceOrder - b.sourceOrder
  const byNumber = a.chapterNumber - b.chapterNumber
  const byDate   = uploadMs(a.uploadDate) - uploadMs(b.uploadDate)
  if (mode === 'chapterNumber') return byNumber || bySource || byDate
  if (mode === 'uploadDate')    return byDate   || byNumber || bySource
  return bySource || byNumber || byDate
}

export function buildChapterList(chapters: Chapter[], prefs: ChapterDisplayPrefs = {}): Chapter[] {
  const {
    sortMode           = 'source',
    sortDir            = 'asc',
    preferredScanlator = '',
    scanlatorFilter    = [],
    scanlatorBlacklist = [],
    scanlatorForce     = false,
  } = prefs

  let base = [...chapters]

  if (scanlatorBlacklist.length > 0) {
    base = base.filter(c => !scanlatorBlacklist.includes(c.scanlator ?? ''))
  }

  base.sort((a, b) => sortByMode(a, b, sortMode))

  if (preferredScanlator) {
    // Drop other groups' copies of chapters the preferred group has.
    const covered = new Set(
      base.filter(c => c.scanlator === preferredScanlator && c.chapterNumber >= 0).map(c => c.chapterNumber),
    )
    base = base.filter(c => c.scanlator === preferredScanlator || c.chapterNumber < 0 || !covered.has(c.chapterNumber))
  }

  if (scanlatorFilter.length > 0) {
    const seen = new Map<number, Chapter>()
    const unnumbered: Chapter[] = []
    for (const ch of base) {
      if (ch.chapterNumber < 0) {
        if (!scanlatorForce || scanlatorFilter.includes(ch.scanlator ?? '')) unnumbered.push(ch)
        continue
      }
      const existing = seen.get(ch.chapterNumber)
      if (!existing) {
        if (!scanlatorForce || scanlatorFilter.includes(ch.scanlator ?? '')) {
          seen.set(ch.chapterNumber, ch)
        }
      } else {
        const np = scanlatorFilter.indexOf(ch.scanlator ?? '')
        const op = scanlatorFilter.indexOf(existing.scanlator ?? '')
        if (np !== -1 && (op === -1 || np < op)) seen.set(ch.chapterNumber, ch)
      }
    }
    base = [...seen.values(), ...unnumbered].sort((a, b) => sortByMode(a, b, sortMode))
  }

  return sortDir === 'desc' ? base.reverse() : base
}

export function chaptersAscending(chapters: Chapter[]): Chapter[] {
  return [...chapters].sort((a, b) => a.sourceOrder - b.sourceOrder)
}

export interface ResumeTarget { chapter: Chapter; type: 'start' | 'continue' | 'reread'; resumePage: number | null }

// finished is kept apart from read, since re-reading a read chapter leaves it unfinished.
export interface ResumePosition { chapterId: string; pageNumber: number; finished: boolean }

export interface ProgressRow { chapterId: string; progress: number; updatedAt: string }

// A bulk mark writes one timestamp, so a batch says you moved on, not which chapter you were on.
export type LastRead =
  | { kind: 'reading'; chapterId: string; finished: boolean; at: number }
  | { kind: 'marked'; at: number }

export function lastRead(rows: readonly ProgressRow[]): LastRead | null {
  let at = -Infinity
  let newest: ProgressRow[] = []
  for (const r of rows) {
    const t = Date.parse(r.updatedAt)
    if (!Number.isFinite(t)) continue
    if (t > at) { at = t; newest = [r] } else if (t === at) newest.push(r)
  }
  if (!newest.length) return null
  const finished = (r: ProgressRow) => r.progress >= 0.999
  // Finishing one chapter and starting the next can share a second; the unfinished one wins.
  const reading = newest.find(r => !finished(r) && r.progress > 0)
  if (reading) return { kind: 'reading', chapterId: reading.chapterId, finished: false, at }
  if (newest.length > 1) return { kind: 'marked', at }
  const only = newest[0]
  // A single chapter marked unread says nothing about where you were.
  if (!finished(only)) return { kind: 'marked', at }
  return { kind: 'reading', chapterId: only.chapterId, finished: true, at }
}

// Follows the last position even into read chapters, so a re-read carries on in order.
export function pickResume(asc: Chapter[], resume?: ResumePosition | null): ResumeTarget | null {
  if (!asc.length) return null
  // A chapter read in one copy, such as the Sub of an episode, is done in every copy, as readProgress counts it.
  const readNumbers = new Set(asc.filter(c => c.read && c.chapterNumber > 0).map(c => c.chapterNumber))
  const done = (c: Chapter) => c.read || readNumbers.has(c.chapterNumber)
  const lastRead = asc.findLastIndex(done)
  const type = lastRead >= 0 ? 'continue' : 'start'
  const at = resume ? asc.findIndex(c => c.id === resume.chapterId) : -1
  if (at >= 0) {
    const cur = asc[at]
    if (!resume!.finished) return { chapter: cur, type, resumePage: resume!.pageNumber || null }
    // Ignores read state so a re-read goes on, and skips copies of the number just finished.
    const next = asc.find((c, i) => i > at && !(c.chapterNumber > 0 && c.chapterNumber === cur.chapterNumber))
    // Same scanlator first, so a Sub stays on Sub when the next chapter has one.
    const after = next && (asc.find(c => c.chapterNumber === next.chapterNumber && c.chapterNumber > 0 && c.scanlator === cur.scanlator) ?? next)
    if (after) return { chapter: after, type, resumePage: after.read ? null : after.lastPageRead ?? null }
  }
  const inProgress = asc.find(c => !done(c) && (c.lastPageRead ?? 0) > 0)
  if (inProgress) return { chapter: inProgress, type, resumePage: inProgress.lastPageRead ?? null }
  const next = asc.find((c, i) => i > lastRead && !done(c)) ?? asc.find(c => !done(c))
  if (next) return { chapter: next, type, resumePage: null }
  return { chapter: asc[0], type: 'reread', resumePage: null }
}

export function deriveChapterNumber(backendNumber: number | null | undefined, title: string): number {
  if (typeof backendNumber === 'number' && Number.isFinite(backendNumber) && backendNumber > 0) {
    return backendNumber
  }
  if (!title) return -1
  const tagged = title.match(/(?:chapter|chap|episode|\bch|\bep|#)[\s._-]*([0-9]+(?:\.[0-9]+)?)/i)
  if (tagged) return parseFloat(tagged[1])
  const bare = title.match(/(?:^|[\s([])([0-9]+(?:\.[0-9]+)?)(?:$|[\s):.\-–—])/)
  if (bare) return parseFloat(bare[1])
  return -1
}

// Copies of one chapter from several scanlators count once, and it's read when any copy is; matches the server's counts.
export function readProgress(chapters: Chapter[]): { read: number; total: number } {
  const slots = new Map<number | string, boolean>()
  for (const c of chapters) {
    const key = c.chapterNumber > 0 ? c.chapterNumber : c.id
    slots.set(key, slots.get(key) || c.read)
  }
  let read = 0
  for (const r of slots.values()) if (r) read++
  return { read, total: slots.size }
}
