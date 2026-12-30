<script lang="ts">
  import { ArrowsClockwise } from 'phosphor-svelte'
  import { untrack } from 'svelte'
  import { platformService } from '#lib/platform-service/index.ts'
  import { addToast, errorToast } from '#lib/state/notifications.svelte.ts'
  import { serverSettingsState } from '#lib/state/serverSettings.svelte.ts'
  import { settingsState, updateSettings, replaceStoredSettings } from '#lib/state/settings.svelte.ts'
  import { showExitCountdown } from '#lib/state/quit.svelte.ts'
  import { STORE_VERSION } from '#lib/core/persistence/persist.ts'
  import { DEFAULT_SETTINGS } from '#lib/types/settings.ts'
  import { historyState } from '#lib/state/history.svelte.ts'
  import { clearBlobCache } from '#lib/core/cache/imageCache.ts'
  import { cache as queryCache } from '#lib/core/cache/queryCache.ts'
  import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
  import { canOpenFolder, openCustomFolder, isLocalServer } from '#lib/core/filesystem.ts'
  import { serverFetch } from '#lib/core/net/serverFetch.ts'
  import { t, type MessageKey } from '#lib/i18n/index.svelte.ts'
  import { formatBytes, errorMessage } from '#lib/core/util.ts'
  import BackupSection from './BackupSection.svelte'

  // The server names its storage categories in English; known ones are shown in the app's language.
  const CATEGORY_LABELS: Record<string, MessageKey> = {
    database:      'settings.storage.categories.database',
    covers:        'settings.storage.categories.covers',
    icons:         'settings.storage.categories.icons',
    localSource:   'settings.storage.categories.localSource',
    downloads:     'settings.storage.categories.downloads',
    jarCache:      'settings.storage.categories.jarCache',
    extensions:    'settings.storage.categories.extensions',
    pluginStorage: 'settings.storage.categories.pluginStorage',
    logs:          'settings.storage.categories.logs',
  }
  const categoryLabel = (c: { key: string; label: string }) => CATEGORY_LABELS[c.key] ? t(CATEGORY_LABELS[c.key]) : c.label

  const supportsFilesystem = platformService.isSupported('filesystem')

  type ResetState = 'idle' | 'busy' | 'done' | 'error'
  interface ResetItem { key: string; label: MessageKey; desc: MessageKey; state: ResetState; error: string | null; confirm: boolean }

  let resetItems = $state<ResetItem[]>([
    { key: 'all-cache',       label: 'settings.storage.resetAllCache',      desc: 'settings.storage.resetAllCacheDesc', state: 'idle', error: null, confirm: false },
    { key: 'reading-history', label: 'settings.storage.resetHistory', desc: 'settings.storage.resetHistoryDesc',                                                  state: 'idle', error: null, confirm: true  },
    { key: 'reading-stats',   label: 'settings.storage.resetStats',   desc: 'settings.storage.resetStatsDesc',                         state: 'idle', error: null, confirm: true  },
    { key: 'moku-settings',   label: 'settings.storage.resetSettings',   desc: 'settings.storage.resetSettingsDesc',                                                       state: 'idle', error: null, confirm: true  },
  ])

  let confirming = $state<string | null>(null)

  function patchReset(key: string, update: Partial<ResetItem>) {
    resetItems = resetItems.map(i => i.key === key ? { ...i, ...update } : i)
  }

  async function clearAllCaches(): Promise<void> {
    clearBlobCache()
    queryCache.clearAll()
    await Promise.all([
      platformService.clearMokuCache(),
      tsunagu.clearImageCache(),
      caches.keys().then(names => Promise.all(names.map(n => caches.delete(n)))),
    ])
  }

  async function runReset(key: string) {
    confirming = null
    patchReset(key, { state: 'busy', error: null })
    try {
      switch (key) {
        case 'all-cache':
          await clearAllCaches()
          break
        case 'reading-history':
          await historyState.clearHistory()
          break
        case 'reading-stats':
          await historyState.resetStats()
          break
        case 'moku-settings':
          localStorage.clear()
          await replaceStoredSettings({ settings: DEFAULT_SETTINGS, storeVersion: STORE_VERSION })
          patchReset(key, { state: 'done' })
          await showExitCountdown(t('settings.storage.exitTitle'), t('settings.storage.exitBody'))
          platformService.exitApp()
          return
      }
      patchReset(key, { state: 'done' })
      setTimeout(() => patchReset(key, { state: 'idle' }), 3000)
    } catch (e) {
      patchReset(key, { state: 'error', error: errorMessage(e) })
    }
  }

  interface StorageInfo { manga_bytes: number; total_bytes: number; free_bytes: number; path: string }

  const isExternalServer = $derived(!isLocalServer())

  let storageInfo    = $state<StorageInfo | null>(null)
  let storageLoading = $state(false)
  let storageError   = $state<string | null>(null)

  let downloadsPathInput   = $state(settingsState.settings.serverDownloadsPath ?? '')
  let localSourcePathInput = $state(settingsState.settings.serverLocalSourcePath ?? '')
  let rescanning           = $state(false)

  async function rescanLocal() {
    if (rescanning) return
    rescanning = true
    try {
      const found = await tsunagu.rescanLocalMedia()
      const { loadLibrary } = await import('#lib/state/library.svelte.ts')
      await loadLibrary(true)
      addToast({ kind: 'success', title: t('settings.storage.rescannedToast'), body: t('settings.storage.localTitleCount', { count: found.length }) })
    } catch (e) {
      errorToast(t('settings.storage.rescanFailedToast'), e)
    } finally { rescanning = false }
  }
  let pathsSaving          = $state(false)
  let pathsError           = $state<string | null>(null)
  let pathsFieldError      = $state<{ dl?: string; loc?: string }>({})
  let pathsSaved           = $state(false)

  let confirmedDownloadsPath   = $state(settingsState.settings.serverDownloadsPath ?? '')
  let confirmedLocalSourcePath = $state(settingsState.settings.serverLocalSourcePath ?? '')

  let migrateKind     = $state<'downloads' | 'local'>('downloads')
  let migrateFrom     = $state<string | null>(null)
  let migrateTo       = $state<string | null>(null)
  let migrating       = $state(false)
  let migrateProgress = $state<{ done: number; total: number; current: string } | null>(null)
  let migrateError    = $state<string | null>(null)

  let extraScanDirs     = $state<string[]>([...(settingsState.settings.extraScanDirs ?? [])])
  let newScanDir        = $state('')
  let multiStorageInfos = $state<(StorageInfo & { label: string; labelKey: MessageKey | undefined })[]>([])
  let advStorageOpen    = $state(false)
  let resetSectionOpen  = $state(false)

  async function fetchStorage() {
    if (!supportsFilesystem) return
    storageLoading = true; storageError = null
    try {
      if (isExternalServer) { multiStorageInfos = []; storageInfo = null; return }
      const dl  = settingsState.settings.serverDownloadsPath ?? ''
      const loc = settingsState.settings.serverLocalSourcePath ?? ''
      const effectiveDl = dl || defaultDownloadsPath
      const dirsToScan: { path: string; label: string; labelKey: MessageKey | undefined }[] = []
      if (effectiveDl) dirsToScan.push({ path: effectiveDl, label: effectiveDl, labelKey: dl ? 'settings.storage.dirDownloads' : 'settings.storage.dirDownloadsDefault' })
      if (loc && loc !== effectiveDl) dirsToScan.push({ path: loc, label: loc, labelKey: 'settings.storage.dirLocalSource' })
      for (const p of extraScanDirs) {
        if (p && !dirsToScan.find(d => d.path === p)) dirsToScan.push({ path: p, label: p, labelKey: undefined })
      }
      if (dirsToScan.length === 0) { multiStorageInfos = []; storageInfo = null; return }
      const results = await Promise.allSettled(
        dirsToScan.map(d => platformService.getStorageInfo(d.path).then(info => ({ ...info, label: d.label, labelKey: d.labelKey })))
      )
      multiStorageInfos = results
        .filter((r): r is PromiseFulfilledResult<StorageInfo & { label: string; labelKey: MessageKey | undefined }> => r.status === 'fulfilled')
        .map(r => r.value)
      storageInfo = multiStorageInfos[0] ?? null
    } catch (e) {
      storageError = errorMessage(e)
    } finally { storageLoading = false }
  }

  async function validatePath(path: string): Promise<string | null> {
    if (!path.trim() || isExternalServer || !supportsFilesystem) return null
    try {
      const exists = await platformService.checkPathExists(path.trim())
      return exists ? null : t('settings.storage.dirMissing')
    } catch { return t('settings.storage.pathCheckFailed') }
  }

  async function createDirectory(path: string): Promise<void> {
    if (isExternalServer) throw new Error(t('settings.storage.createDirExternal'))
    await platformService.createDirectory(path)
  }

  async function savePaths() {
    const dl  = downloadsPathInput.trim()
    const loc = localSourcePathInput.trim()
    pathsError = null; pathsFieldError = {}
    const [dlErr, locErr] = await Promise.all([validatePath(dl), validatePath(loc)])
    if (dlErr || locErr) { pathsFieldError = { ...(dlErr ? { dl: dlErr } : {}), ...(locErr ? { loc: locErr } : {}) }; return }

    if (loc !== confirmedLocalSourcePath) {
      migrateKind = 'local'; migrateFrom = confirmedLocalSourcePath; migrateTo = loc
      migrateError = null
      return
    }

    const newDl = dl || defaultDownloadsPath
    const oldDl = confirmedDownloadsPath || defaultDownloadsPath
    if (dl === confirmedDownloadsPath || (newDl && oldDl && newDl === oldDl)) {
      pathsSaved = true; setTimeout(() => pathsSaved = false, 2000)
      return
    }
    // A downloads-path change is applied server-side: prompt for migration.
    migrateKind = 'downloads'; migrateFrom = oldDl; migrateTo = dl
    migrateError = null
  }

  async function applyRelocation(migrate: boolean) {
    if (migrateTo === null) return
    migrating = true; migrateError = null
    migrateProgress = migrate ? { done: 0, total: 0, current: 'Moving files…' } : null
    try {
      if (migrateKind === 'local') {
        const res = await tsunagu.relocateLocalSource(migrateTo, migrate)
        updateSettings({ serverLocalSourcePath: migrateTo })
        confirmedLocalSourcePath = migrateTo
        localSourcePathInput = migrateTo
        migrateFrom = null; migrateTo = null; migrateProgress = null
        pathsSaved = true; setTimeout(() => pathsSaved = false, 2000)
        addToast({
          kind: 'success',
          title: migrate ? t('settings.storage.localMigratedToast') : t('settings.storage.localChangedToast'),
          body: migrate
            ? t('settings.storage.movedFiles', { count: res.movedFiles, size: formatBytes(res.movedBytes), path: res.newPath })
            : t('settings.storage.localChangedBody', { path: res.newPath }),
        })
        const { loadLibrary } = await import('#lib/state/library.svelte.ts')
        await Promise.all([loadLibrary(true), fetchStorage(), loadServerStorage()])
      } else {
        const res = await tsunagu.relocateDownloads(migrateTo, migrate)
        updateSettings({ serverDownloadsPath: migrateTo })
        confirmedDownloadsPath = migrateTo
        downloadsPathInput = migrateTo
        migrateFrom = null; migrateTo = null; migrateProgress = null
        pathsSaved = true; setTimeout(() => pathsSaved = false, 2000)
        addToast({
          kind: 'success',
          title: migrate ? t('settings.storage.downloadsMigratedToast') : t('settings.storage.downloadsChangedToast'),
          body: migrate
            ? t('settings.storage.movedFiles', { count: res.movedFiles, size: formatBytes(res.movedBytes), path: res.newPath })
            : t('settings.storage.downloadsChangedBody', { path: res.newPath }),
        })
        await Promise.all([fetchStorage(), loadServerStorage()])
      }
    } catch (e) {
      migrateError = errorMessage(e)
    } finally { migrating = false }
  }

  const startMigration = () => applyRelocation(true)
  const switchWithoutMigration = () => applyRelocation(false)

  function dismissMigration() {
    if (migrateKind === 'local') localSourcePathInput = confirmedLocalSourcePath
    else downloadsPathInput = confirmedDownloadsPath
    migrateFrom = null; migrateTo = null; migrateError = null; migrateProgress = null
  }

  async function browseDownloadsFolder() {
    const picked = await platformService.pickFolder()
    if (picked) { downloadsPathInput = picked; pathsFieldError = { ...pathsFieldError, dl: undefined }; await savePaths() }
  }

  async function browseLocalSourceFolder() {
    const picked = await platformService.pickFolder()
    if (picked) { localSourcePathInput = picked; pathsFieldError = { ...pathsFieldError, loc: undefined }; await savePaths() }
  }

  async function browseExtraScanDir() {
    const picked = await platformService.pickFolder()
    if (picked) { newScanDir = picked; addExtraScanDir() }
  }

  function addExtraScanDir() {
    const dir = newScanDir.trim()
    if (!dir || extraScanDirs.includes(dir)) return
    extraScanDirs = [...extraScanDirs, dir]
    updateSettings({ extraScanDirs }); newScanDir = ''; fetchStorage()
  }

  function removeExtraScanDir(path: string) {
    extraScanDirs = extraScanDirs.filter(d => d !== path)
    updateSettings({ extraScanDirs }); fetchStorage()
  }

  let srvStorage    = $state<import('#lib/server-adapters/types.ts').StorageInfo | null>(null)
  const defaultDownloadsPath = $derived(srvStorage?.mediaDir ?? '')
  let srvLoading    = $state(false)
  let srvError      = $state<string | null>(null)
  let srvClearing   = $state<string | null>(null)

  async function loadServerStorage() {
    srvLoading = true; srvError = null
    try { srvStorage = await tsunagu.storageInfo() }
    catch (e) { srvError = errorMessage(e); srvStorage = null }
    finally { srvLoading = false }
  }

  async function clearCategory(key: string) {
    if (srvClearing) return
    srvClearing = key
    try {
      srvStorage = await tsunagu.clearStorageCategory(key)
      addToast({ kind: 'success', title: t('settings.storage.clearedToast'), body: key })
    } catch (e) {
      errorToast(t('settings.storage.clearFailedToast'), e)
    } finally { srvClearing = null }
  }

  let mangaFormat     = $state<'loose' | 'cbz'>('loose')
  let formatBusy      = $state(false)
  let formatMigrating = $state(false)

  async function loadMangaFormat() {
    try {
      await serverSettingsState.load()
      const v = serverSettingsState.value('manga_download_format')
      if (v === 'cbz' || v === 'loose') mangaFormat = v
    } catch { /* keep default */ }
  }

  async function setMangaFormat(v: 'loose' | 'cbz') {
    if (formatBusy || v === mangaFormat) return
    formatBusy = true
    try {
      const r = await serverSettingsState.update('manga_download_format', v)
      mangaFormat = r.setting.value === 'cbz' ? 'cbz' : 'loose'
    } catch (e) {
      errorToast(t('settings.storage.formatToast'), e)
    } finally { formatBusy = false }
  }

  async function migrateMangaFormat() {
    if (formatMigrating) return
    formatMigrating = true
    try {
      const res = await tsunagu.migrateMangaDownloadFormat(mangaFormat)
      const parts: string[] = []
      if (res.chaptersMigrated > 0) parts.push(t('settings.storage.convertedChapters', { count: res.chaptersMigrated, pages: res.pagesMigrated }))
      if (res.chaptersFailed > 0) parts.push(t('settings.storage.convertFailedCount', { count: res.chaptersFailed }))
      addToast({
        kind: res.chaptersFailed > 0 ? 'error' : 'success',
        title: res.chaptersMigrated > 0 ? t('settings.storage.convertedToast') : t('settings.storage.nothingToConvertToast'),
        body: parts.length > 0 ? parts.join(' ') : (mangaFormat === 'cbz' ? t('settings.storage.alreadyCbz') : t('settings.storage.alreadyLoose')),
      })
    } catch (e) {
      errorToast(t('settings.storage.migrationFailedToast'), e)
    } finally { formatMigrating = false }
  }

  $effect(() => { untrack(() => { fetchStorage(); loadServerStorage(); loadMangaFormat() }) })
</script>

<div class="s-panel">

  {#if migrateTo !== null}
    <div class="s-migrate-banner">
      <div class="s-migrate-body">
        <span class="s-migrate-title">
          {migrateKind === 'local' ? t('settings.storage.migrateLocalTitle') : t('settings.storage.migrateDownloadsTitle')}
        </span>
        <span class="s-migrate-paths">{migrateFrom || t('settings.storage.currentPath')} → {migrateTo || (migrateKind === 'local' ? 'media_dir/local' : t('settings.storage.serverDefault'))}</span>
        <span class="s-desc">
          {migrateKind === 'local'
            ? t('settings.storage.migrateLocalDesc')
            : t('settings.storage.migrateDownloadsDesc')}
        </span>
        {#if migrating && !migrateProgress}<span class="s-desc">{t('settings.storage.working')}</span>{/if}
        {#if migrateError}<span class="s-desc" style="color:var(--color-error)">{migrateError}</span>{/if}
      </div>
      <div class="s-migrate-actions">
        <button class="s-btn s-btn-accent" onclick={startMigration} disabled={migrating}>
          {migrating ? t('settings.storage.migrating') : t('settings.storage.migrate')}
        </button>
        <button class="s-btn" onclick={switchWithoutMigration} disabled={migrating}>{t('settings.storage.switchWithoutMoving')}</button>
        <button class="s-btn" onclick={dismissMigration} disabled={migrating}>{t('common.cancel')}</button>
      </div>
    </div>
  {/if}

  <div class="s-section">
    <p class="s-section-title">
      {t('settings.storage.diskUsageTitle')}
      <button class="s-btn" onclick={() => { loadServerStorage(); fetchStorage() }} disabled={srvLoading || storageLoading}>{srvLoading || storageLoading ? '…' : '↻'}</button>
    </p>
    <div class="s-section-body">
      {#if srvStorage}
        {@const limitGb    = settingsState.settings.storageLimitGb ?? null}
        {@const limitBytes = limitGb !== null ? limitGb * 1024 ** 3 : null}
        {@const cap        = limitBytes !== null ? Math.min(limitBytes, srvStorage.totalBytes) : srvStorage.totalBytes}
        {@const pct        = cap > 0 ? Math.min(100, (srvStorage.usedBytes / cap) * 100) : 0}
        <div class="s-storage-wrap">
          <div class="s-storage-header">
            <span class="s-storage-label">{t('settings.storage.serverData')}</span>
            <span class="s-storage-used">{t('settings.storage.usedOf', { used: formatBytes(srvStorage.usedBytes), total: formatBytes(cap) })}</span>
          </div>
          <div class="s-storage-bar">
            <div class="s-storage-fill" class:critical={pct > 90} class:warn={pct > 75 && pct <= 90} style="transform:scaleX({(pct) / 100})"></div>
          </div>
          <div class="s-storage-footer">
            <span>{srvStorage.mediaDir ?? srvStorage.dataDir ?? ''}</span>
            <span>{t('settings.storage.free', { size: formatBytes(srvStorage.freeBytes) })}</span>
          </div>
        </div>
        {#each srvStorage.categories ?? [] as c (c.key)}
          <div class="s-row">
            <div class="s-row-info"><span class="s-label">{categoryLabel(c)}</span></div>
            <span class="s-desc" style="flex-shrink:0;white-space:nowrap">{t('settings.storage.sizeFiles', { size: formatBytes(c.bytes), count: c.fileCount })}</span>
          </div>
        {/each}
      {:else if multiStorageInfos.length > 0}
        {#each multiStorageInfos as info}
          {@const limitGb    = settingsState.settings.storageLimitGb ?? null}
          {@const limitBytes = limitGb !== null ? limitGb * 1024 ** 3 : null}
          {@const available  = info.manga_bytes + info.free_bytes}
          {@const cap        = limitBytes !== null ? Math.min(limitBytes, available) : available}
          {@const pct        = cap > 0 ? Math.min(100, (info.manga_bytes / cap) * 100) : 0}
          <div class="s-storage-wrap">
            <div class="s-storage-header">
              <span class="s-storage-label">{info.labelKey ? t(info.labelKey) : info.label}</span>
              <span class="s-storage-used">{t('settings.storage.usedOf', { used: formatBytes(info.manga_bytes), total: formatBytes(cap) })}</span>
            </div>
            <div class="s-storage-bar">
              <div class="s-storage-fill" class:critical={pct > 90} class:warn={pct > 75 && pct <= 90} style="transform:scaleX({(pct) / 100})"></div>
            </div>
            <div class="s-storage-footer">
              <span>{info.path}</span>
              <span>{t('settings.storage.free', { size: formatBytes(info.free_bytes) })}</span>
            </div>
          </div>
        {/each}
      {:else if srvLoading || storageLoading}
        <p class="s-empty">{t('settings.storage.readingStorage')}</p>
      {:else if srvError || storageError}
        <p class="s-empty" style="color:var(--color-error)">{srvError ?? storageError}</p>
      {:else if !supportsFilesystem}
        <p class="s-empty">{t('settings.storage.webModeUnavailable')}</p>
      {:else}
        <p class="s-empty">{t('settings.storage.noStorageData')}</p>
      {/if}
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.storage.downloadsPathTitle')}</p>
    <div class="s-section-body">
      {#if isExternalServer}
        <div class="s-row">
          <span class="s-desc">{t('settings.storage.externalServerNote')}</span>
        </div>
      {/if}
      <div class="s-row" style="gap:var(--sp-2)">
        <input class="s-input full" class:error={!!pathsFieldError.dl}
          bind:value={downloadsPathInput}
          placeholder={defaultDownloadsPath || t('settings.storage.defaultLocation')}
          spellcheck="false"
          onkeydown={(e) => e.key === 'Enter' && savePaths()}
          oninput={() => { pathsFieldError = { ...pathsFieldError, dl: undefined } }} />
        {#if !isExternalServer && supportsFilesystem}
          <button class="s-btn" onclick={browseDownloadsFolder}>{t('settings.storage.browse')}</button>
        {/if}
        {#if canOpenFolder()}
          <button class="s-btn" onclick={() => openCustomFolder(confirmedDownloadsPath.trim() || defaultDownloadsPath)}>{t('settings.storage.openFolder')}</button>
        {/if}
      </div>
      <div class="s-row">
        <div class="s-row-info">
          {#if pathsFieldError.dl}
            <span class="s-desc" style="color:var(--color-error)">{pathsFieldError.dl}</span>
          {/if}
          {#if pathsError}
            <span class="s-desc" style="color:var(--color-error)">{pathsError}</span>
          {/if}
        </div>
        <div class="s-btn-row">
          {#if pathsFieldError.dl && !isExternalServer && supportsFilesystem}
            <button class="s-btn" onclick={async () => {
              try { await createDirectory(downloadsPathInput.trim()); pathsFieldError = { ...pathsFieldError, dl: undefined } }
              catch (e) { pathsFieldError = { ...pathsFieldError, dl: errorMessage(e) } }
            }}>{t('settings.storage.create')}</button>
          {/if}
          {#if downloadsPathInput.trim() !== confirmedDownloadsPath}
            <button class="s-btn s-btn-accent" onclick={savePaths} disabled={pathsSaving}>
              {pathsSaved ? t('settings.storage.savedCheck') : pathsSaving ? t('settings.storage.saving') : t('common.save')}
            </button>
          {/if}
        </div>
      </div>
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.storage.formatTitle')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info">
          <span class="s-label">{t('settings.storage.storeAs')}</span>
          <span class="s-desc">{t('settings.storage.storeAsDesc')}</span>
        </div>
        <div class="s-btn-row">
          <button class="s-btn" class:s-btn-accent={mangaFormat === 'loose'} disabled={formatBusy} onclick={() => setMangaFormat('loose')}>{t('settings.storage.looseImages')}</button>
          <button class="s-btn" class:s-btn-accent={mangaFormat === 'cbz'} disabled={formatBusy} onclick={() => setMangaFormat('cbz')}>{t('settings.storage.cbzArchive')}</button>
        </div>
      </div>
      <div class="s-row">
        <div class="s-row-info">
          <span class="s-label">{t('settings.storage.convertExisting')}</span>
          <span class="s-desc">{t('settings.storage.convertExistingDesc')}</span>
        </div>
        <button class="s-btn s-btn-accent" disabled={formatMigrating} onclick={migrateMangaFormat}>
          <ArrowsClockwise size={13} />
          {formatMigrating ? t('settings.storage.converting') : t('settings.storage.convert')}
        </button>
      </div>
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.storage.limitTitle')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info">
          <span class="s-label">{t('settings.storage.limitWarn')}</span>
          <span class="s-desc">{settingsState.settings.storageLimitGb === null ? t('settings.storage.noLimit') : t('settings.storage.warnAbove', { gb: settingsState.settings.storageLimitGb })}</span>
        </div>
        {#if settingsState.settings.storageLimitGb === null}
          <button class="s-btn" onclick={() => updateSettings({ storageLimitGb: 10 })}>{t('settings.storage.setLimit')}</button>
        {:else}
          <div class="s-stepper">
            <button class="s-step-btn" onclick={() => updateSettings({ storageLimitGb: Math.max(1, (settingsState.settings.storageLimitGb ?? 10) - 1) })} disabled={(settingsState.settings.storageLimitGb ?? 10) <= 1}>−</button>
            <input type="number" min="1" step="1" class="s-slider-val" style="width:52px"
              value={settingsState.settings.storageLimitGb}
              oninput={(e) => { const n = parseFloat(e.currentTarget.value); if (!isNaN(n) && n > 0) updateSettings({ storageLimitGb: n }) }} />
            <span class="s-slider-unit">GB</span>
            <button class="s-step-btn" onclick={() => updateSettings({ storageLimitGb: (settingsState.settings.storageLimitGb ?? 10) + 1 })}>+</button>
            <button class="s-btn-icon" title={t('settings.storage.removeLimit')} onclick={() => updateSettings({ storageLimitGb: null })}>↺</button>
          </div>
        {/if}
      </div>
    </div>
  </div>

  <div class="s-section">
    <button class="s-collapsible-trigger" onclick={() => advStorageOpen = !advStorageOpen}>
      <span class="s-label">{t('settings.storage.advancedTitle')}</span>
      <svg class="s-collapsible-caret" class:open={advStorageOpen} width="10" height="6" viewBox="0 0 10 6"><path d="M0 0l5 6 5-6" fill="currentColor"/></svg>
    </button>
    {#if advStorageOpen}
      <div class="s-collapsible-body">
        <div class="s-row">
          <div class="s-row-info">
            <span class="s-label">{t('settings.storage.localSourcePath')}</span>
            <span class="s-desc">{t('settings.storage.localSourcePathDesc')}</span>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
            <div class="s-btn-row">
              <input class="s-input mono" class:error={!!pathsFieldError.loc}
                bind:value={localSourcePathInput} placeholder={t('settings.storage.optional')} spellcheck="false"
                onkeydown={(e) => e.key === 'Enter' && savePaths()}
                oninput={() => { pathsFieldError = { ...pathsFieldError, loc: undefined } }} />
              {#if !isExternalServer && supportsFilesystem}
                <button class="s-btn" onclick={browseLocalSourceFolder}>{t('settings.storage.browse')}</button>
              {/if}
              {#if pathsFieldError.loc && !isExternalServer && supportsFilesystem}
                <button class="s-btn" onclick={async () => {
                  try { await createDirectory(localSourcePathInput.trim()); pathsFieldError = { ...pathsFieldError, loc: undefined } }
                  catch (e) { pathsFieldError = { ...pathsFieldError, loc: errorMessage(e) } }
                }}>{t('settings.storage.create')}</button>
              {/if}
              <button class="s-btn" onclick={rescanLocal} disabled={rescanning}>{rescanning ? t('settings.storage.scanning') : t('settings.storage.rescan')}</button>
            </div>
            {#if pathsFieldError.loc}<span class="s-desc" style="color:var(--color-error)">{pathsFieldError.loc}</span>{/if}
          </div>
        </div>

        {#each extraScanDirs as dir}
          <div class="s-row">
            <div class="s-row-info">
              <span class="s-label mono" style="font-family:monospace;font-size:var(--text-xs)">{dir}</span>
              <span class="s-desc">{t('settings.storage.extraScanDir')}</span>
            </div>
            <button class="s-btn s-btn-danger" onclick={() => removeExtraScanDir(dir)}>{t('common.remove')}</button>
          </div>
        {/each}

        <div class="s-row">
          <div class="s-row-info">
            <span class="s-label">{t('settings.storage.additionalScanPath')}</span>
            <span class="s-desc">{t('settings.storage.additionalScanPathDesc')}</span>
          </div>
          <div class="s-btn-row">
            <input class="s-input mono" bind:value={newScanDir} placeholder="/path/to/dir" spellcheck="false"
              onkeydown={(e) => e.key === 'Enter' && addExtraScanDir()} />
            {#if !isExternalServer && supportsFilesystem}
              <button class="s-btn" onclick={browseExtraScanDir}>{t('settings.storage.browse')}</button>
            {/if}
          </div>
        </div>

        {#if (srvStorage?.categories ?? []).some(c => c.clearable)}
          <p class="s-subsection-title">{t('settings.storage.clearCachesTitle')}</p>
          {#if srvError}<div class="s-banner s-banner-error">{srvError}</div>{/if}
          {#each (srvStorage?.categories ?? []).filter(c => c.clearable) as c (c.key)}
            <div class="s-row">
              <div class="s-row-info">
                <span class="s-label">{categoryLabel(c)}</span>
                <span class="s-desc">{t('settings.storage.sizeFiles', { size: formatBytes(c.bytes), count: c.fileCount })}</span>
              </div>
              <button class="s-btn s-btn-danger" disabled={srvClearing === c.key || c.bytes === 0} onclick={() => clearCategory(c.key)}>
                {srvClearing === c.key ? '…' : t('common.clear')}
              </button>
            </div>
          {/each}
        {/if}
      </div>
    {/if}
  </div>

  <BackupSection />

  <div class="s-section">
    <button class="s-collapsible-trigger" onclick={() => resetSectionOpen = !resetSectionOpen}>
      <span class="s-label">{t('settings.storage.resetTitle')}</span>
      <svg class="s-collapsible-caret" class:open={resetSectionOpen} width="10" height="6" viewBox="0 0 10 6"><path d="M0 0l5 6 5-6" fill="currentColor"/></svg>
    </button>
    {#if resetSectionOpen}
      <div class="s-collapsible-body">
        {#each resetItems as item}
          <div class="s-row">
            <div class="s-row-info">
              <span class="s-label">{t(item.label)}</span>
              <span class="s-desc">{t(item.desc)}</span>
              {#if item.error}<span class="s-desc" style="color:var(--color-error)">{item.error}</span>{/if}
            </div>
            <div class="s-btn-row">
              {#if item.state === 'done'}
                <span class="s-pill on">{t('common.done')}</span>
              {:else if item.state === 'busy'}
                <button class="s-btn" disabled>{t('settings.storage.working')}</button>
              {:else if confirming === item.key}
                <span class="s-desc" style="color:var(--text-muted)">{t('settings.storage.sure')}</span>
                <button class="s-btn s-btn-danger" onclick={() => runReset(item.key)}>{t('common.confirm')}</button>
                <button class="s-btn" onclick={() => confirming = null}>{t('common.cancel')}</button>
              {:else}
                <button
                  class="s-btn"
                  class:s-btn-danger={item.confirm}
                  onclick={() => item.confirm ? (confirming = item.key) : runReset(item.key)}
                >{t('common.reset')}</button>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    {/if}
  </div>

</div>