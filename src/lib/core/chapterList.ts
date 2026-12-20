import type { Chapter } from '#lib/types/index.ts'

export type ChapterSortMode = 'source' | 'chapterNumber' | 'uploadDate'
export type ChapterSortDir  = 'asc' | 'desc'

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
  const lastRead = asc.findLastIndex(c => c.read)
  const type = lastRead >= 0 ? 'continue' : 'start'
  const at = resume ? asc.findIndex(c => c.id === resume.chapterId) : -1
  if (at >= 0 && !asc[at].read) return { chapter: asc[at], type, resumePage: resume!.pageNumber || null }
  // Finished where you last were, so carry on after it rather than at an older unfinished chapter.
  const after = at >= 0 ? asc.find((c, i) => i > at && !c.read) : undefined
  if (after) return { chapter: after, type, resumePage: after.lastPageRead ?? null }
  const inProgress = asc.find(c => !c.read && (c.lastPageRead ?? 0) > 0)
  if (inProgress) return { chapter: inProgress, type, resumePage: inProgress.lastPageRead ?? null }
  const next = asc.find((c, i) => i > lastRead && !c.read) ?? asc.find(c => !c.read)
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

// Show only the chapters with a property, or hide them. Left out means no filter.
export type ChapterFilterMode = 'only' | 'hide'
export interface ChapterFilter {
  unread?:     ChapterFilterMode
  downloaded?: ChapterFilterMode
  bookmarked?: ChapterFilterMode
}
export const CHAPTER_FILTER_KEYS = ['unread', 'downloaded', 'bookmarked'] as const

export function hasChapterFilter(f: ChapterFilter | undefined): boolean {
  return !!f && CHAPTER_FILTER_KEYS.some(k => f[k])
}

// Off, then only, then hide, then off again.
export function nextFilterMode(mode: ChapterFilterMode | undefined): ChapterFilterMode | undefined {
  return mode === undefined ? 'only' : mode === 'only' ? 'hide' : undefined
}

// Unread counts by chapter number, as the progress does: a chapter read from any scanlator counts as read for all its copies.
export function filterChapters(list: Chapter[], f: ChapterFilter | undefined): Chapter[] {
  if (!hasChapterFilter(f)) return list
  const readNumbers = new Set(list.filter(c => c.read && c.chapterNumber > 0).map(c => c.chapterNumber))
  const isUnread = (c: Chapter) => !c.read && !(c.chapterNumber > 0 && readNumbers.has(c.chapterNumber))
  const pass = (mode: ChapterFilterMode | undefined, has: boolean) => mode === undefined || (mode === 'only') === has
  return list.filter(c => pass(f!.unread, isUnread(c)) && pass(f!.downloaded, c.downloaded) && pass(f!.bookmarked, c.bookmarked))
}
