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

// One entry per chapter number: the copy you've read or started stands for it, else the first listed.
export function oneCopyPerChapter(list: Chapter[]): Chapter[] {
  const started = (c: Chapter) => c.read || (c.lastPageRead ?? 0) > 0
  const pick = new Map<number, Chapter>()
  for (const c of list) {
    if (c.chapterNumber <= 0) continue
    const cur = pick.get(c.chapterNumber)
    if (!cur || (!started(cur) && started(c))) pick.set(c.chapterNumber, c)
  }
  return list.filter(c => c.chapterNumber <= 0 || pick.get(c.chapterNumber) === c)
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

export function pickResume(asc: Chapter[], resume?: { chapterId: string; pageNumber: number } | null): ResumeTarget | null {
  if (!asc.length) return null
  // A chapter read in one copy, such as the Sub of an episode, is done in every copy, as readProgress counts it.
  const readNumbers = new Set(asc.filter(c => c.read && c.chapterNumber > 0).map(c => c.chapterNumber))
  const done = (c: Chapter) => c.read || readNumbers.has(c.chapterNumber)
  const lastRead = asc.findLastIndex(done)
  const type = lastRead >= 0 ? 'continue' : 'start'
  const at = resume ? asc.findIndex(c => c.id === resume.chapterId) : -1
  if (at >= 0 && !done(asc[at])) return { chapter: asc[at], type, resumePage: resume!.pageNumber || null }
  // Finished where you last were, so carry on after it rather than at an older unfinished chapter.
  const nextUnread = at >= 0 ? asc.find((c, i) => i > at && !done(c)) : undefined
  // Stays with the copy you were on, such as Sub over Dub, when the next one has it.
  const after = nextUnread && (asc.find(c => c.chapterNumber === nextUnread.chapterNumber && c.chapterNumber > 0 && c.scanlator === asc[at].scanlator) ?? nextUnread)
  if (after) return { chapter: after, type, resumePage: after.lastPageRead ?? null }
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
