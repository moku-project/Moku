import { t } from "#lib/i18n/index.svelte.ts";
import { askConfirm, askText } from "#lib/state/ask.svelte.ts";
import { isInLibrary, foldersOf, setInLibrary } from "#lib/state/library.svelte.ts";
import { addToast } from "#lib/state/notifications.svelte.ts";
import { errorMessage } from "#lib/core/runBulk.ts";
import type { Folder } from "#lib/server-adapters/types.ts";
import type { Manga } from "#lib/types/index.ts";

// Removing a title from the library also takes it out of its folders, so ask first when it has any.
async function confirmLibraryRemoval(title: string, folders: Folder[]): Promise<boolean> {
  if (!folders.length) return true;
  return askConfirm({
    title:  t("library.menu.removeFromLibrary"),
    body:   folders.length === 1
      ? t("library.confirm.removeInFolder", { title, folder: folders[0].name })
      : t("library.confirm.removeInFolders", { title, count: folders.length }),
    action: t("common.remove"),
  });
}

export async function toggleInLibrary(m: Manga): Promise<void> {
  const inLibrary = isInLibrary(m);
  if (inLibrary && !(await confirmLibraryRemoval(m.title, foldersOf(m.id)))) return;
  try {
    await setInLibrary(m.id, !inLibrary);
    addToast({ kind: "success", title: t(inLibrary ? "series.detail.removedFromLibrary" : "series.detail.addedToLibrary"), body: m.title });
  } catch (e) {
    addToast({ kind: "error", title: t(inLibrary ? "series.detail.removeFailed" : "series.detail.addFailed"), body: errorMessage(e) });
  }
}

export function askFolderName(current?: string): Promise<string | null> {
  return current === undefined
    ? askText({ title: t("library.menu.newFolder"), action: t("common.create") })
    : askText({ title: t("library.menu.renameFolder"), value: current, action: t("common.rename") });
}
