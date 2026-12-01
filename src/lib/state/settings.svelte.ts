import type { Settings }    from '#lib/types/settings.ts'
import { DEFAULT_SETTINGS } from '#lib/types/settings.ts'
import { saveSettings }     from '#lib/core/persistence/persist.ts'

export const settingsState = $state({
  settings: { ...DEFAULT_SETTINGS } as Settings,
  loaded:   false,
})

export async function loadSettingsIntoState(raw: unknown) {
  if (raw && typeof raw === 'object') {
    Object.assign(settingsState.settings, raw)
  }
  settingsState.loaded = true
}

// Sliders and text fields update settings on every input event, and each save rewrites the whole
// settings file, so changes are written once input pauses instead of on every step.
const SAVE_DELAY_MS = 400
let saveTimer: ReturnType<typeof setTimeout> | null = null

export function updateSettings(patch: Partial<Settings>) {
  Object.assign(settingsState.settings, patch)
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => void flushSettings(), SAVE_DELAY_MS)
}

/** Writes any change still waiting on the save delay. Call before quitting, restarting, backing
 *  up or overwriting the settings file, so a late save can't drop or clobber anything. */
export async function flushSettings(): Promise<void> {
  if (!saveTimer) return
  clearTimeout(saveTimer)
  saveTimer = null
  await saveSettings({ storeVersion: 2, settings: settingsState.settings })
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.hidden) void flushSettings() })
  window.addEventListener('pagehide', () => void flushSettings())
}
