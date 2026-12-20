import { t } from "#lib/i18n/index.svelte.ts";
import { askConfirm } from "#lib/state/ask.svelte.ts";
import { settingsState, updateSettings } from "#lib/state/settings.svelte.ts";

export async function deleteCustomTheme(id: string, name: string): Promise<boolean> {
  const ok = await askConfirm({
    title:  t("settings.theme.deleteTheme"),
    body:   t("settings.theme.deleteConfirm", { name }),
    action: t("common.delete"),
  });
  if (!ok) return false;
  const s = settingsState.settings;
  updateSettings({ customThemes: (s.customThemes ?? []).filter((th) => th.id !== id), ...(s.theme === id && { theme: "dark" }) });
  return true;
}
