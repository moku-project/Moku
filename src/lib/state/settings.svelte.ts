import type { Settings }    from '#lib/types/settings.ts'
import { DEFAULT_SETTINGS, ZOOM_MIN, ZOOM_MAX } from '#lib/types/settings.ts'
import { saveSettings }     from '#lib/core/persistence/persist.ts'

export const settingsState = $state({
  settings: { ...DEFAULT_SETTINGS } as Settings,
  loaded:   false,
})

function migrateReaderSettings(value: Record<string, unknown>): Record<string, unknown> {
  const migrated = { ...value }
  if (typeof migrated.readerZoom === 'number' && Number.isFinite(migrated.readerZoom)) {
    const minZoom = migrated.readerZoomMinFit === true ? 1 : ZOOM_MIN
    migrated.readerZoom = Math.max(minZoom, Math.min(ZOOM_MAX, migrated.readerZoom))
  }
  if (typeof migrated.tapZones === 'boolean') {
    migrated.tapZoneLayout ??= migrated.tapZones ? 'default' : 'disabled'
    delete migrated.tapZones
  }
  if (migrated.tapZoneLayout === 'kindle-ish') migrated.tapZoneLayout = 'kindle'
  else if (migrated.tapZoneLayout !== undefined && !['default', 'kindle', 'disabled'].includes(migrated.tapZoneLayout as string)) migrated.tapZoneLayout = 'default'
  delete migrated.tapZoneInvert
  switch (migrated.pageStyle) {
    case 'single':
      migrated.pageStyle = 'paged'
      migrated.doublePage = false
      break
    case 'double':
      migrated.pageStyle = 'paged'
      migrated.doublePage = true
      break
    case 'longstrip':
      migrated.pageStyle = 'strip'
      break
  }
  return migrated
}

export async function loadSettingsIntoState(raw: unknown) {
  if (raw && typeof raw === 'object') {
    const loaded = raw as Record<string, unknown>
    const migrated = migrateReaderSettings(loaded)
    const mangaSettings = loaded.mangaReaderSettings
    if (mangaSettings && typeof mangaSettings === 'object' && !Array.isArray(mangaSettings)) {
      migrated.mangaReaderSettings = Object.fromEntries(
        Object.entries(mangaSettings).map(([id, value]) => [
          id,
          value && typeof value === 'object' && !Array.isArray(value)
            ? migrateReaderSettings(value as Record<string, unknown>)
            : value,
        ]),
      )
    }
    const presets = loaded.readerPresets
    if (Array.isArray(presets)) {
      migrated.readerPresets = presets.map(preset => {
        if (!preset || typeof preset !== 'object' || Array.isArray(preset)) return preset
        const entry = preset as Record<string, unknown>
        const settings = entry.settings
        return {
          ...entry,
          ...(settings && typeof settings === 'object' && !Array.isArray(settings)
            ? { settings: migrateReaderSettings(settings as Record<string, unknown>) }
            : {}),
        }
      })
    }
    Object.assign(settingsState.settings, migrated)
  }
  settingsState.loaded = true
}

const SAVE_DELAY_MS = 400
let saveTimer: ReturnType<typeof setTimeout> | null = null

export function updateSettings(patch: Partial<Settings>) {
  Object.assign(settingsState.settings, patch)
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => void flushSettings(), SAVE_DELAY_MS)
}

/** Call before quitting, restarting, backing up or overwriting the settings file. */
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
