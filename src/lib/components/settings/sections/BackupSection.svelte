<script lang="ts">
  import { untrack } from 'svelte'
  import { platformService } from '#lib/platform-service/index.ts'
  import { addToast, errorToast } from '#lib/state/notifications.svelte.ts'
  import { serverSettingsState } from '#lib/state/serverSettings.svelte.ts'
  import { flushSettings } from '#lib/state/settings.svelte.ts'
  import { exportAppData, importAppData } from '#lib/core/backup.ts'
  import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
  import { managesBackend } from '#lib/state/boot.svelte.ts'
  import { openCustomFolder, revealFile } from '#lib/core/filesystem.ts'
  import { serverFetch } from '#lib/core/net/serverFetch.ts'
  import { t, tSplit } from '#lib/i18n/index.svelte.ts'
  import { formatBytes, dateTime, errorMessage } from '#lib/core/util.ts'

  const importPick = $derived(tSplit('settings.storage.importBackupPick', 'file'))
  const supportsFilesystem = platformService.isSupported('filesystem')
  let backupSectionOpen = $state(false)

  let dbBackups        = $state<import('#lib/server-adapters/types.ts').DatabaseBackup[]>([])
  let dbBackupsErr     = $state<string | null>(null)
  let backingUp        = $state(false)
  let deletingBk       = $state<string | null>(null)
  let exportingMihon   = $state(false)
  let importingMihon   = $state<string | null>(null)
  let importingFile    = $state(false)

  let autoBackupIntervalHours = $state<number | null>(null)
  let autoBackupRetention     = $state<number | null>(null)
  let autoBackupBusy          = $state(false)
  let autoBackupRestartNote   = $state(false)

  async function loadAutoBackupSettings() {
    try {
      await serverSettingsState.load()
      autoBackupIntervalHours = Number(serverSettingsState.value('backup_interval_hours') ?? 24)
      autoBackupRetention     = Number(serverSettingsState.value('backup_retention_count') ?? 7)
    } catch { autoBackupIntervalHours = null; autoBackupRetention = null }
  }

  async function setAutoBackupSetting(key: 'backup_interval_hours' | 'backup_retention_count', value: number) {
    if (autoBackupBusy) return
    autoBackupBusy = true
    try {
      const r = await serverSettingsState.update(key, String(value))
      if (key === 'backup_interval_hours') autoBackupIntervalHours = Number(r.setting.value)
      else autoBackupRetention = Number(r.setting.value)
      if (r.restartRequired) autoBackupRestartNote = true
    } catch (e) {
      errorToast(t('settings.storage.autoBackupToast'), e)
    } finally { autoBackupBusy = false }
  }

  async function loadDbBackups() {
    dbBackupsErr = null
    try { dbBackups = await tsunagu.databaseBackups() }
    catch (e) { dbBackupsErr = errorMessage(e); dbBackups = [] }
  }

  async function makeDbBackup() {
    if (backingUp) return
    backingUp = true
    try {
      await tsunagu.createDatabaseBackup()
      await loadDbBackups()
      addToast({ kind: 'success', title: t('settings.storage.dbBackedUpToast') })
    } catch (e) {
      errorToast(t('settings.storage.backupFailedToast'), e)
    } finally { backingUp = false }
  }

  let restoringBk    = $state<string | null>(null)
  let confirmRestore = $state<string | null>(null)
  let restoreStaged  = $state(false)

  async function restoreDbBackup(name: string) {
    if (restoringBk) return
    if (confirmRestore !== name) { confirmRestore = name; return }
    confirmRestore = null
    restoringBk = name
    try {
      await tsunagu.restoreDatabaseBackup(name)
      if (managesBackend()) {
        addToast({ kind: 'success', title: t('settings.storage.restoreRestartingToast') })
        await flushSettings().catch(() => {})
        await platformService.restartApp()
      } else {
        restoreStaged = true
      }
    } catch (e) {
      errorToast(t('settings.storage.restoreFailedToast'), e)
    } finally { restoringBk = null }
  }

  async function deleteDbBackup(name: string) {
    if (deletingBk) return
    deletingBk = name
    try {
      await tsunagu.deleteDatabaseBackup(name)
      dbBackups = dbBackups.filter(b => b.name !== name)
    } catch (e) {
      errorToast(t('settings.storage.deleteFailedToast'), e)
    } finally { deletingBk = null }
  }

  async function exportMihon() {
    if (exportingMihon) return
    exportingMihon = true
    try {
      await tsunagu.exportMihonBackup()
      await loadDbBackups()
      addToast({ kind: 'success', title: t('settings.storage.exportedToast'), body: t('settings.storage.exportedToastBody') })
    } catch (e) {
      errorToast(t('settings.storage.exportFailedToast'), e)
    } finally { exportingMihon = false }
  }

  async function importMihon(name: string) {
    if (importingMihon) return
    importingMihon = name
    try {
      const res = await tsunagu.importMihonBackup(name)
      const parts = [t('settings.storage.importedCount', { count: res.mangaImported })]
      if (res.mangaSkipped) parts.push(t('settings.storage.skippedCount', { count: res.mangaSkipped }))
      if (res.trackingImported) parts.push(t('settings.storage.trackingLinksCount', { count: res.trackingImported }))
      addToast({ kind: res.mangaSkipped ? 'error' : 'success', title: t('settings.storage.importedToast'), body: parts.join(' · ') })
      if (res.warnings.length) {
        for (const w of res.warnings.slice(0, 5)) addToast({ kind: 'error', title: t('settings.storage.importWarningToast'), body: w })
      }
      const { loadLibrary } = await import('#lib/state/library.svelte.ts')
      await loadLibrary(true)
    } catch (e) {
      errorToast(t('settings.storage.importFailedToast'), e)
    } finally { importingMihon = null }
  }


  async function importBackupFile() {
    if (importingFile) return
    try {
      const bytes = await platformService.importMihonBackupFile()
      if (!bytes) return
      importingFile = true
      const form = new FormData()
      form.append('file', new Blob([bytes as Uint8Array<ArrayBuffer>]), 'backup.tachibk')
      const res = await serverFetch('/api/backups/import-file', {
        method:  'POST',
        body:    form,
      })
      if (!res.ok) throw new Error(await res.text())
      const result = await res.json()
      const parts = [t('settings.storage.importedCount', { count: result.mangaImported })]
      if (result.mangaSkipped) parts.push(t('settings.storage.skippedCount', { count: result.mangaSkipped }))
      if (result.trackingImported) parts.push(t('settings.storage.trackingLinksCount', { count: result.trackingImported }))
      addToast({ kind: result.mangaSkipped ? 'error' : 'success', title: t('settings.storage.importedToast'), body: parts.join(' · ') })
      if (result.warnings?.length) {
        for (const w of result.warnings.slice(0, 5)) addToast({ kind: 'error', title: t('settings.storage.importWarningToast'), body: w })
      }
      await loadDbBackups()
      const { loadLibrary } = await import('#lib/state/library.svelte.ts')
      await loadLibrary(true)
    } catch (e) {
      errorToast(t('settings.storage.importFailedToast'), e)
    } finally { importingFile = false }
  }

  let appDataExporting = $state(false)
  let appDataImporting = $state(false)
  let appDataError     = $state<string | null>(null)
  let appDataMsg       = $state<string | null>(null)
  let appDataBackupDir = $state<string | null>(null)

  $effect(() => {
    if (!supportsFilesystem) return
    platformService.getAutoBackupDir().then(d => { appDataBackupDir = d }).catch(() => {})
  })

  async function handleExportAppData() {
    appDataExporting = true; appDataError = null; appDataMsg = null
    try {
      if (!await exportAppData()) return
      appDataMsg = t('settings.storage.backupSaved')
      setTimeout(() => appDataMsg = null, 3000)
    } catch (e) {
      appDataError = errorMessage(e)
    } finally { appDataExporting = false }
  }

  async function handleImportAppData() {
    appDataImporting = true; appDataError = null; appDataMsg = null
    try {
      // On success Moku restarts, so the button stays busy until it does.
      if (!await importAppData()) appDataImporting = false
    } catch (e) {
      appDataError = errorMessage(e)
      appDataImporting = false
    }
  }

  $effect(() => { untrack(() => { loadDbBackups(); loadAutoBackupSettings() }) })
</script>

  <div class="s-section">
    <button class="s-collapsible-trigger" onclick={() => backupSectionOpen = !backupSectionOpen}>
      <span class="s-label">{t('settings.storage.backupTitle')}</span>
      <svg class="s-collapsible-caret" class:open={backupSectionOpen} width="10" height="6" viewBox="0 0 10 6"><path d="M0 0l5 6 5-6" fill="currentColor"/></svg>
    </button>
    {#if backupSectionOpen}
      <div class="s-collapsible-body">

        <p class="s-subsection-title">{t('settings.storage.dbBackupTitle')}</p>

        <div class="s-row">
          <div class="s-row-info">
            <span class="s-label">{t('settings.storage.serverDb')}</span>
            <span class="s-desc">{t('settings.storage.serverDbDesc')}</span>
          </div>
          <button class="s-btn s-btn-accent" onclick={makeDbBackup} disabled={backingUp}>{backingUp ? t('settings.storage.backingUp') : t('settings.storage.backUpNow')}</button>
        </div>

        {#if autoBackupIntervalHours !== null}
          <div class="s-row">
            <div class="s-row-info">
              <span class="s-label">{t('settings.storage.autoBackups')}</span>
              <span class="s-desc">{autoBackupIntervalHours === 0 ? t('settings.storage.autoBackupsDisabled') : t('settings.storage.autoBackupsEvery', { hours: autoBackupIntervalHours, count: autoBackupRetention ?? 0 })}</span>
            </div>
            <div class="s-stepper">
              <button class="s-step-btn" disabled={autoBackupBusy || autoBackupIntervalHours <= 0}
                onclick={() => setAutoBackupSetting('backup_interval_hours', Math.max(0, autoBackupIntervalHours! - 1))}>−</button>
              <input type="number" min="0" step="1" class="s-slider-val" style="width:52px"
                value={autoBackupIntervalHours}
                oninput={(e) => { const n = parseInt(e.currentTarget.value, 10); if (!isNaN(n) && n >= 0) setAutoBackupSetting('backup_interval_hours', n) }} />
              <span class="s-slider-unit">h</span>
              <button class="s-step-btn" disabled={autoBackupBusy}
                onclick={() => setAutoBackupSetting('backup_interval_hours', autoBackupIntervalHours! + 1)}>+</button>
            </div>
          </div>

          {#if autoBackupIntervalHours > 0}
            <div class="s-row">
              <div class="s-row-info">
                <span class="s-label">{t('settings.storage.keepLast')}</span>
                <span class="s-desc">{t('settings.storage.keepLastDesc')}</span>
              </div>
              <div class="s-stepper">
                <button class="s-step-btn" disabled={autoBackupBusy || (autoBackupRetention ?? 1) <= 1}
                  onclick={() => setAutoBackupSetting('backup_retention_count', Math.max(1, autoBackupRetention! - 1))}>−</button>
                <input type="number" min="1" step="1" class="s-slider-val" style="width:52px"
                  value={autoBackupRetention}
                  oninput={(e) => { const n = parseInt(e.currentTarget.value, 10); if (!isNaN(n) && n >= 1) setAutoBackupSetting('backup_retention_count', n) }} />
                <button class="s-step-btn" disabled={autoBackupBusy}
                  onclick={() => setAutoBackupSetting('backup_retention_count', (autoBackupRetention ?? 1) + 1)}>+</button>
              </div>
            </div>
          {/if}

          {#if autoBackupRestartNote}
            <div class="s-banner s-banner-info">{t('settings.storage.restartNote')}</div>
          {/if}
        {/if}

        {#if dbBackupsErr}<div class="s-banner s-banner-error">{dbBackupsErr}</div>{/if}

        {#each dbBackups.filter(b => b.kind === 'sqlite') as b (b.name)}
          <div class="s-row">
            <div class="s-row-info">
              <span class="s-label mono" style="font-family:monospace;font-size:var(--text-xs)">{b.name}</span>
              <span class="s-desc">{formatBytes(b.bytes)} · {dateTime(b.createdAt)}</span>
            </div>
            <div class="s-btn-row">
              {#if supportsFilesystem}<button class="s-btn" onclick={() => revealFile(b.path)}>{t('settings.storage.reveal')}</button>{/if}
              <button class="s-btn" class:s-btn-danger={confirmRestore === b.name} disabled={!!restoringBk}
                title={t('settings.storage.restoreHint')}
                onclick={() => restoreDbBackup(b.name)} onblur={() => { if (confirmRestore === b.name) confirmRestore = null }}>
                {restoringBk === b.name ? '…' : confirmRestore === b.name ? t('settings.storage.restoreConfirm') : t('settings.storage.restore')}
              </button>
              <button class="s-btn s-btn-danger" disabled={deletingBk === b.name} onclick={() => deleteDbBackup(b.name)}>
                {deletingBk === b.name ? '…' : t('common.delete')}
              </button>
            </div>
          </div>
        {/each}

        {#if restoreStaged}
          <div class="s-banner s-banner-info">{t('settings.storage.restoreStagedNote')}</div>
        {/if}

        <p class="s-subsection-title">{t('settings.storage.libraryBackupTitle')}</p>

        <div class="s-row">
          <div class="s-row-info">
            <span class="s-label">{t('settings.storage.exportLibrary')}</span>
            <span class="s-desc">{t('settings.storage.exportLibraryDesc')}</span>
          </div>
          <button class="s-btn s-btn-accent" onclick={exportMihon} disabled={exportingMihon}>{exportingMihon ? t('settings.storage.exporting') : t('settings.storage.export')}</button>
        </div>

        <div class="s-row">
          <div class="s-row-info">
            <span class="s-label">{t('settings.storage.importBackup')}</span>
            <span class="s-desc">{importPick[0]}<span style="font-family:monospace">.tachibk</span>{importPick[1]}</span>
          </div>
          <button class="s-btn s-btn-accent" disabled={importingFile} onclick={importBackupFile}>
            {importingFile ? t('settings.storage.importing') : t('settings.storage.importFile')}
          </button>
        </div>

        {#each dbBackups.filter(b => b.kind === 'mihon') as b (b.name)}
          <div class="s-row">
            <div class="s-row-info">
              <span class="s-label mono" style="font-family:monospace;font-size:var(--text-xs)">{b.name}</span>
              <span class="s-desc">{formatBytes(b.bytes)} · {dateTime(b.createdAt)}</span>
            </div>
            <div class="s-btn-row">
              {#if supportsFilesystem}<button class="s-btn" onclick={() => revealFile(b.path)}>{t('settings.storage.reveal')}</button>{/if}
              <button class="s-btn s-btn-accent" disabled={importingMihon === b.name} onclick={() => importMihon(b.name)}>
                {importingMihon === b.name ? t('settings.storage.importing') : t('settings.storage.import')}
              </button>
              <button class="s-btn s-btn-danger" disabled={deletingBk === b.name} onclick={() => deleteDbBackup(b.name)}>
                {deletingBk === b.name ? '…' : t('common.delete')}
              </button>
            </div>
          </div>
        {/each}

        <p class="s-subsection-title">{t('settings.storage.appDataTitle')}</p>

        <div class="s-row">
          <div class="s-row-info">
            <span class="s-label">{t('settings.storage.exportSettings')}</span>
            <span class="s-desc">{t('settings.storage.exportSettingsDesc')}</span>
          </div>
          <button class="s-btn s-btn-accent" onclick={handleExportAppData} disabled={appDataExporting}>
            {appDataExporting ? t('settings.storage.saving') : t('settings.storage.export')}
          </button>
        </div>

        <div class="s-row">
          <div class="s-row-info">
            <span class="s-label">{t('settings.storage.importSettings')}</span>
            <span class="s-desc">{t('settings.storage.importSettingsDesc')}</span>
          </div>
          <button class="s-btn" onclick={handleImportAppData} disabled={appDataImporting}>
            {appDataImporting ? t('settings.storage.importing') : t('settings.storage.import')}
          </button>
        </div>

        {#if appDataError}
          <div class="s-banner s-banner-error">{appDataError}</div>
        {/if}

        {#if appDataMsg}
          <div class="s-row">
            <span class="s-desc" style="color:var(--color-success,#4caf50)">{appDataMsg}</span>
          </div>
        {/if}

        {#if appDataBackupDir}
          <div class="s-row">
            <div class="s-row-info">
              <span class="s-label">{t('settings.storage.autoBackupLocation')}</span>
              <span class="s-desc">{t('settings.storage.autoBackupLocationDesc')}</span>
            </div>
            <button class="s-btn" onclick={() => openCustomFolder(appDataBackupDir!)}>{t('settings.storage.openFolder')}</button>
          </div>
        {/if}

      </div>
    {/if}
  </div>
