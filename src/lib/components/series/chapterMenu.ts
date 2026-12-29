import {
  CheckCircle, Circle, ArrowFatLinesUp, ArrowFatLinesDown,
  ArrowFatLineUp, ArrowFatLineDown, Download, Trash, DownloadSimple, CheckSquare, BookmarkSimple, Square, X, Stack, Check, Star,
} from 'phosphor-svelte'
import { t } from '#lib/i18n/index.svelte.ts'
import { shortDate } from '#lib/core/util.ts'
import type { MenuEntry } from '#lib/components/shared/ui/ContextMenu.svelte'
import type { Chapter } from '#lib/types/index.ts'

export interface ChapterMenuContext {
  anime:     boolean
  local:     boolean
  // Every chapter in reading order, and the ones the list's filters leave showing.
  sorted:    Chapter[]
  shown:     Chapter[]
  preferred: string | undefined
}

export interface ChapterMenuActions {
  markRead(ids: string[], read: boolean): Promise<void>
  bookmark(ids: string[], on: boolean): Promise<void>
  download(ids: string[]): Promise<void>
  downloadOne(id: string): void
  deleteDownloads(ids: string[]): Promise<void>
  select(id: string): void
  deselect(id: string): void
  clearSelection(): void
  open(ch: Chapter): void
  preferScanlator(name: string): void
}

const idsOf = (list: Chapter[], keep: (c: Chapter) => boolean) => list.filter(keep).map(c => c.id)

// The menu for a right click while chapters are selected: each action covers the selection.
export function selectionMenu(selected: Chapter[], clicked: Chapter, ctx: ChapterMenuContext, act: ChapterMenuActions): MenuEntry[] {
  const unread = idsOf(selected, c => !c.read), read = idsOf(selected, c => c.read)
  const unmarked = idsOf(selected, c => !c.bookmarked), marked = idsOf(selected, c => c.bookmarked)
  const missing = idsOf(selected, c => !c.downloaded), have = idsOf(selected, c => c.downloaded)
  const then = (run: () => Promise<void>) => () => { void run().then(act.clearSelection) }
  const items: MenuEntry[] = []
  if (unread.length) items.push({ label: t(ctx.anime ? 'series.menu.markCountWatched' : 'series.menu.markCountRead', { count: unread.length }), icon: CheckCircle, onClick: then(() => act.markRead(unread, true)) })
  if (read.length) items.push({ label: t(ctx.anime ? 'series.menu.markCountUnwatched' : 'series.menu.markCountUnread', { count: read.length }), icon: Circle, onClick: then(() => act.markRead(read, false)) })
  if (unmarked.length) items.push({ label: t('series.menu.bookmarkCount', { count: unmarked.length }), icon: BookmarkSimple, onClick: then(() => act.bookmark(unmarked, true)) })
  if (marked.length) items.push({ label: t('series.menu.unbookmarkCount', { count: marked.length }), icon: BookmarkSimple, onClick: then(() => act.bookmark(marked, false)) })
  if (!ctx.local) {
    items.push({ separator: true })
    if (missing.length) items.push({ label: t('series.menu.downloadCount', { count: missing.length }), icon: Download, onClick: then(() => act.download(missing)) })
    if (have.length) items.push({ label: t('series.menu.deleteCount', { count: have.length }), icon: Trash, danger: true, onClick: then(() => act.deleteDownloads(have)) })
  }
  items.push(
    { separator: true },
    { label: t('series.menu.deselect'), icon: Square, onClick: () => act.deselect(clicked.id) },
    { label: t('series.actions.clearSelection'), icon: X, onClick: act.clearSelection },
  )
  return items
}

function versionLabel(v: Chapter): string {
  return [v.scanlator || t('series.chapterList.noScanlator'), shortDate(v.uploadDate)].filter(Boolean).join(' · ')
}

// The menu for one chapter; versions are its copies from other scanlators, itself included.
export function chapterMenu(ch: Chapter, versions: Chapter[], ctx: ChapterMenuContext, act: ChapterMenuActions): MenuEntry[] {
  const { anime, sorted } = ctx
  const idx   = sorted.findIndex(c => c.id === ch.id)
  const above = sorted.slice(0, idx + 1)
  const below = sorted.slice(idx)
  const atEnd = idx === sorted.length - 1
  const unreadAbove = idsOf(above, c => !c.read), readAbove = idsOf(above, c => c.read)
  const unreadBelow = idsOf(below, c => !c.read), readBelow = idsOf(below, c => c.read)
  const items: MenuEntry[] = [
    { label: ch.read ? t(anime ? 'series.menu.markUnwatched' : 'series.menu.markUnread') : t(anime ? 'series.menu.markWatched' : 'series.menu.markRead'), icon: ch.read ? Circle : CheckCircle, onClick: () => act.markRead([ch.id], !ch.read) },
    { label: t(ch.bookmarked ? 'series.menu.removeBookmark' : 'series.menu.bookmark'), icon: BookmarkSimple, onClick: () => act.bookmark([ch.id], !ch.bookmarked) },
    { label: t('series.menu.select'), icon: CheckSquare, onClick: () => act.select(ch.id) },
    { separator: true },
    { label: t(anime ? 'series.menu.markAboveWatched' : 'series.menu.markAboveRead'),     icon: ArrowFatLinesUp,   onClick: () => act.markRead(unreadAbove, true),  disabled: !unreadAbove.length },
    { label: t(anime ? 'series.menu.markAboveUnwatched' : 'series.menu.markAboveUnread'), icon: ArrowFatLineUp,    onClick: () => act.markRead(readAbove, false),   disabled: !readAbove.length },
    { separator: true },
    { label: t(anime ? 'series.menu.markBelowWatched' : 'series.menu.markBelowRead'),     icon: ArrowFatLinesDown, onClick: () => act.markRead(unreadBelow, true),  disabled: atEnd || !unreadBelow.length },
    { label: t(anime ? 'series.menu.markBelowUnwatched' : 'series.menu.markBelowUnread'), icon: ArrowFatLineDown,  onClick: () => act.markRead(readBelow, false),   disabled: atEnd || !readBelow.length },
  ]
  if (versions.length > 1) {
    items.push(
      { separator: true },
      { label: t('series.menu.versions', { count: versions.length }), icon: Stack, onClick: () => {}, children: versions.map(v => ({
        label: versionLabel(v), icon: v.id === ch.id ? Check : undefined, onClick: () => act.open(v),
      })) },
    )
    const name = ch.scanlator
    if (name && ctx.preferred !== name) {
      items.push({ label: t('series.menu.preferScanlator', { name }), icon: Star, onClick: () => act.preferScanlator(name) })
    }
  }
  if (!ctx.local) {
    const ahead = ctx.shown.slice(Math.max(0, ctx.shown.findIndex(c => c.id === ch.id)))
    const missing = (list: Chapter[]) => idsOf(list, c => !c.downloaded)
    items.push(
      { separator: true },
      { label: ch.downloaded ? t('series.menu.deleteDownload') : t('series.menu.download'), icon: ch.downloaded ? Trash : Download, danger: ch.downloaded, onClick: () => ch.downloaded ? act.deleteDownloads([ch.id]) : act.downloadOne(ch.id) },
      { separator: true },
      { label: t('series.menu.downloadNext5'),       icon: DownloadSimple, onClick: () => act.download(missing(ahead.slice(0, 5))) },
      { label: t('series.menu.downloadAllFromHere'), icon: DownloadSimple, onClick: () => act.download(missing(ahead)) },
    )
  }
  return items
}
