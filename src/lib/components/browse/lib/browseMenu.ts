import { goto } from "$app/navigation";
import { Info, BookOpenText, Books, FolderSimple, Folder as FolderIcon, FolderSimplePlus } from "phosphor-svelte";
import type { MenuEntry } from "#lib/components/shared/ui/ContextMenu.svelte";
import { confirmLibraryRemoval, askFolderName } from "#lib/components/shared/manga/lib/libraryAsk.ts";
import { libraryState, isInLibrary, foldersOf, setInLibrary, setInFolder, createFolder } from "#lib/state/library.svelte.ts";
import { seriesHref } from "#lib/state/series.svelte.ts";
import { addToast } from "#lib/state/notifications.svelte.ts";
import { errorMessage } from "#lib/core/runBulk.ts";
import type { Manga } from "#lib/types/index.ts";
import { t } from "#lib/i18n/index.svelte.ts";

function failed(title: string) {
  return (e: unknown) => addToast({ kind: "error", title, body: errorMessage(e) });
}

async function toggleLibrary(m: Manga) {
  const inLibrary = isInLibrary(m);
  if (inLibrary && !(await confirmLibraryRemoval(m.title, foldersOf(m.id)))) return;
  await setInLibrary(m.id, !inLibrary).catch(failed(t("series.detail.addFailed")));
}

async function newFolderWith(m: Manga) {
  const name = await askFolderName();
  if (!name) return;
  try { await setInFolder(m.id, (await createFolder(name)).id, true); }
  catch (e) { failed(t("series.detail.folderFailed"))(e); }
}

export function browseMenu(m: Manga, onPreview: () => void): MenuEntry[] {
  const inFolders = new Set(foldersOf(m.id).map((f) => f.id));
  const folderEntries = libraryState.visibleFolders.map((f): MenuEntry => ({
    label:   inFolders.has(f.id) ? t("library.menu.removeFromFolder", { folder: f.name }) : f.name,
    icon:    FolderIcon,
    onClick: () => setInFolder(m.id, f.id, !inFolders.has(f.id)).catch(failed(t("series.detail.folderFailed"))),
  }));
  return [
    { label: t("browse.menu.details"), icon: Info, onClick: onPreview },
    { label: t("browse.menu.openSeries"), icon: BookOpenText, onClick: () => goto(seriesHref(m)) },
    { separator: true },
    { label: isInLibrary(m) ? t("library.menu.removeFromLibrary") : t("library.menu.addToLibrary"), icon: Books, onClick: () => toggleLibrary(m) },
    {
      label: t("browse.menu.folders"), icon: FolderSimple, onClick: () => {},
      children: [...folderEntries, ...(folderEntries.length ? [{ separator: true } as MenuEntry] : []),
        { label: t("library.menu.newFolder"), icon: FolderSimplePlus, onClick: () => newFolderWith(m) }],
    },
  ];
}
