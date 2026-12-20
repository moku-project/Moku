import { t } from "#lib/i18n/index.svelte.ts";
import { askConfirm, askText } from "#lib/state/ask.svelte.ts";
import type { Folder } from "#lib/server-adapters/types.ts";

// Removing a title from the library also takes it out of its folders, so ask first when it has any.
export async function confirmLibraryRemoval(title: string, folders: Folder[]): Promise<boolean> {
  if (!folders.length) return true;
  return askConfirm({
    title:  t("library.menu.removeFromLibrary"),
    body:   folders.length === 1
      ? t("library.confirm.removeInFolder", { title, folder: folders[0].name })
      : t("library.confirm.removeInFolders", { title, count: folders.length }),
    action: t("common.remove"),
  });
}

export function askFolderName(current?: string): Promise<string | null> {
  return current === undefined
    ? askText({ title: t("library.menu.newFolder"), action: t("common.create") })
    : askText({ title: t("library.menu.renameFolder"), value: current, action: t("common.rename") });
}
