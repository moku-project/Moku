import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
import { historyUnsupported } from '#lib/server-adapters/tsunagu/history.ts'
import { clearLegacyLibrary, loadLegacyLibrary } from '#lib/core/persistence/persist.ts'
import type { ReadSession, ReadingStats, MediaKind } from '#lib/types/history.ts'
import { DEFAULT_READING_STATS } from '#lib/types/history.ts'
import { appState } from '#lib/state/app.svelte.ts'
import { serverOrigin } from '#lib/state/auth.svelte.ts'

const HISTORY_LIMIT  = 1000
const SESSION_GAP_MS = 60 * 60 * 1_000

export interface ActiveSession {
  id:               string
  mangaId:          string
  mangaTitle:       string
  thumbnailUrl:     string
  startChapterId:   string
  startChapterName: string
  endChapterId:     string
  endChapterName:   string
  startPage:        number
  endPage:          number
  startedAt:        number
  lastTickAt:       number
  seenChapterIds:   Set<string>
  contentType:      MediaKind
}

// Sessions not confirmed by the server yet, kept per server so closing the tab (or a crash) loses nothing.
function unsentKey(): string | null {
  return appState.serverUrl ? `moku.history.unsent:${serverOrigin(appState.serverUrl)}` : null
}

function timeZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone } catch { return 'UTC' }
}

// History and stats belong to the server, so a fresh server shows none and paired devices show the same.
class HistoryStore {
  sessions        = $state<ReadSession[]>([])
  active          = $state<ActiveSession | null>(null)
  stats           = $state.raw<ReadingStats>({ ...DEFAULT_READING_STATS })
  dailyReadCounts = $state.raw<Record<string, number>>({})
  /** False on servers from before history moved there; nothing is recorded then. */
  supported       = $state(true)

  #unsent: ReadSession[] = []
  #sending = new Set<string>()
  #statsTimer: ReturnType<typeof setTimeout> | null = null
  #generation = 0
  #refreshedAt = 0

  /** Loads what the connected server has. Called on every connect; sessions not sent yet only belong to the same server. */
  async connect(switched = false) {
    const gen = ++this.#generation
    if (switched) {
      this.sessions = []
      this.stats = { ...DEFAULT_READING_STATS }
      this.dailyReadCounts = {}
      this.#unsent = []
    }
    this.#restoreUnsent()
    await this.#uploadLegacy().catch(e => console.warn('[moku] history upload:', e))
    if (gen !== this.#generation) return
    await this.#send()
    if (gen === this.#generation) await this.refresh()
  }

  /** Sessions read on paired devices arrive through the server, so views showing history call this when opened. */
  async refresh() {
    const gen = this.#generation
    this.#refreshedAt = Date.now()
    // Fetched apart, so stats failing (say, on an unknown time zone) still leaves the history list.
    const [sessions, stats] = await Promise.allSettled([
      tsunagu.readingSessions(HISTORY_LIMIT),
      tsunagu.readingStats(timeZone()),
    ])
    if (gen !== this.#generation) return
    if (sessions.status === 'rejected' && historyUnsupported(sessions.reason)) { this.supported = false; return }
    if (sessions.status === 'fulfilled') {
      this.supported = true
      const onServer = new Set(sessions.value.map(s => s.id))
      this.sessions  = [...this.#unsent.filter(s => !onServer.has(s.id)), ...sessions.value].slice(0, HISTORY_LIMIT)
    } else console.error('[moku] history:', sessions.reason)
    if (stats.status === 'fulfilled') {
      this.stats           = stats.value.stats
      this.dailyReadCounts = stats.value.daily
    } else console.error('[moku] reading stats:', stats.reason)
  }

  /** Like refresh, but skipped when history was just fetched. */
  refreshSoon() {
    if (Date.now() - this.#refreshedAt > 15_000) void this.refresh()
  }

  // A library title with the same ID and name shows this is the server the history came from. Titles read
  // outside the library count too; the server skips any it doesn't have.
  async #uploadLegacy() {
    const legacy = await loadLegacyLibrary()
    if (!legacy) return
    const library = await tsunagu.library()
    const titles  = new Map(library.map(e => [e.id, e.title]))
    if (legacy.sessions.length && !legacy.sessions.some(s => titles.get(s.mangaId) === s.mangaTitle)) return
    const days = Object.entries(legacy.stats.days).map(([date, [seconds, chapters]]) => ({ date, seconds, chapters }))
    await tsunagu.importReadingHistory(legacy.source, legacy.sessions, days)
    await clearLegacyLibrary()
  }

  openSession(
    mangaId:      string,
    mangaTitle:   string,
    thumbnailUrl: string,
    chapterId:    string,
    chapterName:  string,
    page:         number,
    contentType:  MediaKind = 'MANGA',
  ) {
    const a = this.active
    if (a && a.mangaId === mangaId && Date.now() - a.lastTickAt <= SESSION_GAP_MS) {
      this.tickSession(chapterId, chapterName, page)
      return
    }
    if (a) this.#commit(Date.now())
    this.#start(mangaId, mangaTitle, thumbnailUrl, chapterId, chapterName, page, contentType)
  }

  #start(
    mangaId: string, mangaTitle: string, thumbnailUrl: string,
    chapterId: string, chapterName: string, page: number, contentType: MediaKind,
  ) {
    this.active = {
      id:               crypto.randomUUID(),
      mangaId,
      mangaTitle,
      thumbnailUrl,
      startChapterId:   chapterId,
      startChapterName: chapterName,
      endChapterId:     chapterId,
      endChapterName:   chapterName,
      startPage:        page,
      endPage:          page,
      startedAt:        Date.now(),
      lastTickAt:       Date.now(),
      seenChapterIds:   new Set([chapterId]),
      contentType,
    }
  }

  tickSession(chapterId: string, chapterName: string, page: number) {
    const a = this.active
    if (!a) return
    const now = Date.now()

    if (now - a.lastTickAt > SESSION_GAP_MS) {
      this.#commit(a.lastTickAt)
      this.#start(a.mangaId, a.mangaTitle, a.thumbnailUrl, chapterId, chapterName, page, a.contentType)
      return
    }

    a.lastTickAt     = now
    a.endPage        = page
    a.endChapterId   = chapterId
    a.endChapterName = chapterName
    a.seenChapterIds.add(chapterId)
  }

  closeSession() {
    if (!this.active) return
    this.#commit(Date.now())
    this.active = null
  }

  async flush() {
    if (this.active) { this.#commit(Date.now()); this.active = null }
    await this.#send()
  }

  /** Hides the history list on the server; reading stats keep their totals. */
  async clearHistory() {
    this.sessions = []
    await tsunagu.clearReadingHistory()
  }

  async clearMangaHistory(mangaId: string) {
    this.sessions = this.sessions.filter(s => s.mangaId !== mangaId)
    await tsunagu.clearReadingHistory(mangaId)
  }

  async resetStats() {
    await tsunagu.resetReadingStats()
    await this.refresh()
  }

  #commit(endedAt: number) {
    const session = this.#toSession(endedAt)
    if (!session) return
    this.sessions = [session, ...this.sessions].slice(0, HISTORY_LIMIT)
    this.#unsent.push(session)
    this.#persistUnsent()
    void this.#send()
  }

  #toSession(endedAt: number): ReadSession | null {
    const a = this.active
    if (!a) return null

    const durationMs = Math.min(endedAt - a.startedAt, SESSION_GAP_MS)
    if (durationMs < 1_000 || !this.supported) return null

    return {
      id:               a.id,
      mangaId:          a.mangaId,
      mangaTitle:       a.mangaTitle,
      thumbnailUrl:     a.thumbnailUrl,
      startChapterId:   a.startChapterId,
      startChapterName: a.startChapterName,
      endChapterId:     a.endChapterId,
      endChapterName:   a.endChapterName,
      startPage:        a.startPage,
      endPage:          a.endPage,
      startedAt:        a.startedAt,
      endedAt,
      durationMs,
      chaptersSpanned:  a.seenChapterIds.size,
      contentType:      a.contentType,
    }
  }

  /**
   * The tab was hidden: save the open session as it stands, in case the browser discards the tab without
   * another event. It keeps its ID, so if reading goes on the finished session simply replaces it.
   */
  onHidden() {
    const open = this.#toSession(Date.now())
    this.#persistUnsent(open ? [open] : [])
  }

  /** The page is going away: end the open session and send everything unsent with keepalive requests. */
  onPageHide() {
    if (this.active) {
      const session = this.#toSession(Date.now())
      this.active = null
      if (session) {
        this.sessions = [session, ...this.sessions].slice(0, HISTORY_LIMIT)
        this.#unsent.push(session)
      }
    }
    this.#persistUnsent()
    if (this.#unsent.length && this.supported) tsunagu.sendReadingSessionsOnExit(this.#unsent)
  }

  #persistUnsent(extra: ReadSession[] = []) {
    const key = unsentKey()
    if (!key) return
    try {
      const list = [...this.#unsent, ...extra]
      if (list.length) localStorage.setItem(key, JSON.stringify(list))
      else localStorage.removeItem(key)
    } catch {}
  }

  #restoreUnsent() {
    const key = unsentKey()
    if (!key) return
    try {
      const raw = localStorage.getItem(key)
      if (!raw) return
      const list = JSON.parse(raw) as ReadSession[]
      for (const s of Array.isArray(list) ? list : []) {
        if (s?.id && !this.#unsent.some(u => u.id === s.id)) this.#unsent.push(s)
      }
    } catch {}
  }

  // A session that couldn't be sent waits for the next one, so a short server hiccup loses nothing.
  // A session stays in #unsent (and in storage) until the server confirms it, so closing the tab mid-send
  // still has it to send again.
  async #send() {
    const batch = this.#unsent.filter(s => !this.#sending.has(s.id))
    for (const s of batch) {
      this.#sending.add(s.id)
      try {
        await tsunagu.recordReadingSession(s)
        this.#unsent = this.#unsent.filter(u => u !== s)
      } catch (e) {
        if (historyUnsupported(e)) { this.supported = false; return }
        console.warn('[moku] session not saved yet:', e)
      } finally {
        this.#sending.delete(s.id)
      }
    }
    this.#persistUnsent()
    if (batch.length) this.#refreshStatsSoon()
  }

  #refreshStatsSoon() {
    if (this.#statsTimer) clearTimeout(this.#statsTimer)
    this.#statsTimer = setTimeout(() => {
      this.#statsTimer = null
      const gen = this.#generation
      tsunagu.readingStats(timeZone())
        .then(s => { if (gen === this.#generation) { this.stats = s.stats; this.dailyReadCounts = s.daily } })
        .catch(() => {})
    }, 1_000)
  }
}

export const historyState = new HistoryStore()

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => historyState.onPageHide())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') historyState.onHidden()
  })
}
