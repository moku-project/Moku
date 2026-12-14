import { t } from "#lib/i18n/index.svelte.ts";
import type { Folder } from "#lib/server-adapters/types.ts";

// Removing a title from the library also takes it out of its folders, so ask first when it has any.
export function confirmLibraryRemoval(folders: Folder[]): boolean {
  if (!folders.length) return true;
  return confirm(folders.length === 1
    ? t("series.detail.confirmRemoveInFolder", { folder: folders[0].name })
    : t("series.detail.confirmRemoveInFolders", { count: folders.length }));
}
