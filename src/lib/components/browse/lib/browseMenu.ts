// The menu for a title in any browse grid: open it, and put it in the library or a folder without opening it first.
import { goto } from '$app/navigation'
import { Article, Books, Folder as FolderIcon, FolderSimplePlus, ArrowSquareOut } from 'phosphor-svelte'
import type { MenuEntry } from '#lib/components/shared/ui/ContextMenu.svelte'
import { confirmLibraryRemoval } from '#lib/components/shared/manga/lib/confirmRemoval.ts'
import { createFolder, foldersOf, isInLibrary, libraryState, setInFolder, setInLibrary } from '#lib/state/library.svelte.ts'
import { addToast } from '#lib/state/notifications.svelte.ts'
import { seriesHref } from '#lib/state/series.svelte.ts'
import { errorMessage } from '#lib/core/runBulk.ts'
import { t } from '#lib/i18n/index.svelte.ts'
import type { Manga } from '#lib/types/index.ts'

async function toggleLibrary(m: Manga) {
  const next = !isInLibrary(m)
  if (!next && !confirmLibraryRemoval(foldersOf(m.id))) return
  try {
    await setInLibrary(m.id, next)
    addToast({ kind: 'success', title: t(next ? 'series.detail.addedToLibrary' : 'series.detail.removedFromLibrary'), body: m.title })
  } catch (e) {
    addToast({ kind: 'error', title: t('series.detail.addFailed'), body: errorMessage(e) })
  }
}

async function toggleFolder(m: Manga, folderId: string, on: boolean) {
  try { await setInFolder(m.id, folderId, on) }
  catch (e) { addToast({ kind: 'error', title: t('series.detail.folderFailed'), body: errorMessage(e) }) }
}

async function newFolder(m: Manga) {
  const name = prompt(t('library.prompt.folderName'))?.trim()
  if (!name) return
  try { await setInFolder(m.id, (await createFolder(name)).id, true) }
  catch (e) { addToast({ kind: 'error', title: t('series.detail.folderFailed'), body: errorMessage(e) }) }
}

export function browseMenu(m: Manga, onPreview: (m: Manga) => void): MenuEntry[] {
  const inLib = isInLibrary(m)
  const mine = new Set(foldersOf(m.id).map(f => f.id))
  // Every folder, as in the preview panel, not just those shown as library tabs.
  const folders = [...libraryState.folders].sort((a, b) => (libraryState.folderFrecency[b.id] ?? 0) - (libraryState.folderFrecency[a.id] ?? 0))
  return [
    { label: t('browse.menu.preview'), icon: Article, onClick: () => onPreview(m) },
    { label: t('browse.menu.openSeries'), icon: ArrowSquareOut, onClick: () => goto(seriesHref(m)) },
    { separator: true },
    { label: inLib ? t('library.menu.removeFromLibrary') : t('library.menu.addToLibrary'), icon: Books, danger: inLib, onClick: () => toggleLibrary(m) },
    // Adding to a folder adds to the library too, as in the preview panel.
    { label: t('browse.menu.folders'), icon: FolderIcon, onClick: () => {}, children: [
      ...folders.map(f => ({ label: mine.has(f.id) ? t('library.menu.removeFromFolder', { folder: f.name }) : f.name, icon: FolderIcon, onClick: () => toggleFolder(m, f.id, !mine.has(f.id)) })),
      ...(folders.length ? [{ separator: true } as const] : []),
      { label: t('library.menu.newFolder'), icon: FolderSimplePlus, onClick: () => newFolder(m) },
    ] },
  ]
}
