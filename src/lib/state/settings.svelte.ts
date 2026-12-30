import type { Settings }    from '#lib/types/settings.ts'
import { DEFAULT_SETTINGS, ZOOM_MIN, ZOOM_MAX } from '#lib/types/settings.ts'
import { loadSettings, saveSettings, STORE_VERSION, type PersistedSettings } from '#lib/core/persistence/persist.ts'
import { addToast }         from '#lib/state/notifications.svelte.ts'
import { errorMessage }     from '#lib/core/util.ts'
import { t }                from '#lib/i18n/index.svelte.ts'
import { migrateLibrarySort } from '#lib/core/librarySort.ts'
import { DEFAULT_KEYBINDS } from '#lib/core/keybinds/defaultBinds.ts'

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

function loadSettingsIntoState(raw: unknown) {
  if (raw && typeof raw === 'object') {
    const loaded = raw as Record<string, unknown>
    const migrated = migrateLibrarySort(migrateReaderSettings(loaded))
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
    // Binds added since these settings were saved start at their defaults.
    const keybinds = loaded.keybinds
    migrated.keybinds = { ...DEFAULT_KEYBINDS, ...(keybinds && typeof keybinds === 'object' ? keybinds : {}) }
    if (typeof loaded.appLockWindowsHello === 'boolean') {
      migrated.appLockBiometric ??= loaded.appLockWindowsHello
      delete migrated.appLockWindowsHello
    }
    Object.assign(settingsState.settings, migrated)
  }
  settingsState.loaded = true
}

export async function loadStoredSettings() {
  try {
    loadSettingsIntoState((await loadSettings()).settings)
  } catch (e) {
    stopSavingSettings()
    settingsState.loaded = true
    addToast({ kind: 'error', title: t('notices.storage.settingsUnreadable'), body: t('notices.storage.notSaving', { error: errorMessage(e) }), duration: 10000 })
  }
}

const SAVE_DELAY_MS = 400
let saveTimer: ReturnType<typeof setTimeout> | null = null
// Off once the file couldn't be read or changed on disk, so it can't be overwritten.
let saving = true
// Saves run in order so an older snapshot never lands last; never rejects.
let lastSave: Promise<void> = Promise.resolve()

function stopSavingSettings() {
  saving = false
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = null
}

// After a restore or reset nothing in memory may save over the file.
export async function replaceStoredSettings(data: PersistedSettings): Promise<void> {
  stopSavingSettings()
  await lastSave
  await saveSettings(data)
}

export function updateSettings(patch: Partial<Settings>) {
  Object.assign(settingsState.settings, patch)
  if (!saving) return
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(() => void flushSettings(), SAVE_DELAY_MS)
}

export function flushSettings(): Promise<void> {
  if (!saveTimer) return lastSave
  clearTimeout(saveTimer)
  saveTimer = null
  const save = lastSave.then(() => saveSettings({ storeVersion: STORE_VERSION, settings: settingsState.settings }))
  lastSave = save.catch(() => {})
  return save
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.hidden) void flushSettings() })
  window.addEventListener('pagehide', () => void flushSettings())
}
