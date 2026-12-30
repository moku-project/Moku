<script lang="ts">
  import { onMount } from 'svelte'
  import { ArrowsClockwise } from 'phosphor-svelte'
  import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
  import { addToast, errorToast } from '#lib/state/notifications.svelte.ts'
  import { serverSettingsState } from '#lib/state/serverSettings.svelte.ts'
  import type { ServerSetting, CloudflareSolver, WebUIStatus, MetadataSource, MetadataDownload } from '#lib/server-adapters/types.ts'
  import { serverBase } from '#lib/core/net/serverFetch.ts'
  import { t, type MessageKey } from '#lib/i18n/index.svelte.ts'
  import { kindList } from '#lib/components/settings/lib/metadataSources.ts'
  import SettingSelect, { translatedOptions } from '#lib/components/settings/SettingSelect.svelte'
  import { errorMessage, dateOrTime, timeAgo, formatBytes } from '#lib/core/util.ts'
  import { trackerState, clientIdSetting, clientSecretSetting } from '#lib/state/trackers.svelte.ts'

  // The developer tab shows the sandbox, diagnostics and everything read-only; the server tab the rest.
  let { developer = false }: { developer?: boolean } = $props()

  const LABELS: Record<string, MessageKey> = {
    cloudflare_solver_mode:  'settings.server.labels.cloudflareSolverMode',
    cloudflare_solver_url:   'settings.server.labels.cloudflareSolverUrl',
    novel_enabled:           'settings.server.labels.novelEnabled',
    metadata_backfill:       'settings.server.labels.metadataBackfill',
    source_details_fetch:    'settings.server.labels.sourceDetailsFetch',
    metadata_import_metered: 'settings.server.labels.metadataImportMetered',
    prune_browsed:           'settings.server.labels.pruneBrowsed',
    idle_timeout_minutes:    'settings.server.labels.idleTimeoutMinutes',
    tracker_poll_hours:      'settings.server.labels.trackerPollHours',
    public_url:              'settings.server.labels.publicUrl',
    media_dir:               'settings.server.labels.mediaDir',
    jar_cache_dir:           'settings.server.labels.jarCacheDir',
    sandbox_heap_mb:         'settings.server.labels.sandboxHeapMb',
    sandbox_addr:            'settings.server.labels.sandboxAddr',
    sandbox_port:            'settings.server.labels.sandboxPort',
    sandbox_extensions_dir:  'settings.server.labels.sandboxExtensionsDir',
    sandbox_storage_dir:     'settings.server.labels.sandboxStorageDir',
    pprof_addr:              'settings.server.labels.pprofAddr',
    data_dir:                'settings.server.labels.dataDir',
    db_path:                 'settings.server.labels.dbPath',
    http_addr:               'settings.server.labels.httpAddr',
    api_token:               'settings.server.labels.apiToken',
    sandbox_jar_path:        'settings.server.labels.sandboxJarPath',
    sync_addr:               'settings.server.labels.syncAddr',
    allowed_origins:         'settings.server.labels.allowedOrigins',
    server_name:             'settings.server.labels.serverName',
    downloads_dir:           'settings.server.labels.downloadsDir',
    local_source_dir:        'settings.server.labels.localSourceDir',
    backup_interval_hours:   'settings.server.labels.backupIntervalHours',
    backup_retention_count:  'settings.server.labels.backupRetentionCount',
    content_filter_level:    'settings.server.labels.contentFilterLevel',
    manga_download_format:   'settings.server.labels.mangaDownloadFormat',
    webui_enabled:           'settings.server.labels.webuiEnabled',
    webui_auto_update:       'settings.server.labels.webuiAutoUpdate',
    webui_dir:               'settings.server.labels.webuiDir',
    webui_release_repo:      'settings.server.labels.webuiReleaseRepo',
  }

  const credentialLabels = $derived(new Map(trackerState.list.flatMap(tr => [
    [clientIdSetting(tr.key), t('settings.server.labels.trackerClientId', { tracker: tr.name })],
    [clientSecretSetting(tr.key), t('settings.server.labels.trackerClientSecret', { tracker: tr.name })],
  ])))

  const GROUPS: { title: MessageKey; keys: string[] }[] = $derived([
    { title: 'settings.server.groups.webui',        keys: ['webui_enabled', 'webui_auto_update'] },
    { title: 'settings.server.groups.cloudflare',   keys: ['cloudflare_solver_mode', 'cloudflare_solver_url'] },
    { title: 'settings.server.groups.features',     keys: ['novel_enabled', 'prune_browsed', 'idle_timeout_minutes', 'tracker_poll_hours'] },
    { title: 'settings.server.groups.metadata',     keys: ['metadata_backfill', 'source_details_fetch', 'metadata_import_metered'] },
    { title: 'settings.server.groups.integrations', keys: ['public_url', ...credentialLabels.keys()] },
    { title: 'settings.server.groups.directories',  keys: ['media_dir', 'jar_cache_dir', 'sandbox_extensions_dir', 'sandbox_storage_dir'] },
  ])

  const DEV_GROUPS: { title: MessageKey; keys: string[] }[] = [
    { title: 'settings.server.groups.sandbox',      keys: ['sandbox_heap_mb', 'sandbox_addr', 'sandbox_port'] },
    { title: 'settings.server.groups.diagnostics',  keys: ['pprof_addr'] },
  ]

  // A switch that only means something while another is on; it stays hidden until then.
  const PARENT: Record<string, string> = {
    webui_auto_update: 'webui_enabled',
  }

  const SOLVER_MODES: [string, MessageKey][] = [['disabled', 'settings.server.solverModes.disabled'], ['external', 'settings.server.solverModes.external'], ['managed', 'settings.server.solverModes.managed']]
  const STEP_LABEL: Record<string, MessageKey> = { DOWNLOAD: 'settings.server.sources.downloading', MATCH: 'settings.server.sources.matching', KEEP: 'settings.server.sources.saving' }

  function modeLabel(value: string): string {
    const key = SOLVER_MODES.find(([v]) => v === value)?.[1]
    return key ? t(key) : value
  }

  const labelFor = (k: string) => credentialLabels.get(k) ?? (LABELS[k] ? t(LABELS[k]) : k.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()))

  function tip(s: ServerSetting): string {
    const parts = [s.description]
    if (s.source === 'FILE') parts.push(t('settings.server.pinnedInToml'))
    if (s.scope === 'SANDBOX_RESTART') parts.push(t('settings.server.restartToApply'))
    if (s.scope === 'FULL_RESTART') parts.push(t('settings.server.fullRestartToApply'))
    return parts.filter(Boolean).join(' · ')
  }

  const settings = $derived(serverSettingsState.list)
  let loading   = $state(true)
  let error     = $state<string | null>(null)
  let busy      = $state<string | null>(null)
  let drafts    = $state<Record<string, string>>({})
  let rowErrors = $state<Record<string, string>>({})

  const byKey    = $derived(new Map(settings.map(s => [s.key, s])))
  const known    = $derived(new Set([...GROUPS, ...DEV_GROUPS].flatMap(g => g.keys)))
  const advanced = $derived(settings.filter(s => s.editable && !known.has(s.key)))
  const readOnly = $derived(settings.filter(s => !s.editable))
  // A package's WebUI is served while the setting still reads false, so go by what's served.
  const isOn = (key: string) => key === 'webui_enabled' && webui ? webui.enabled : byKey.get(key)?.value === 'true'
  // Tsunagu never updates a custom WebUI build, so its update switch would do nothing.
  const hidden = (s: ServerSetting) =>
    (PARENT[s.key] !== undefined && !isOn(PARENT[s.key])) ||
    (s.key === 'webui_auto_update' && !!webui?.custom) ||
    (s.key === 'cloudflare_solver_url' && byKey.get('cloudflare_solver_mode')?.value !== 'external') ||
    (s.key === 'metadata_import_metered' && !sources.some(src => src.enabled && src.download))
  const sections = $derived(
    (developer ? DEV_GROUPS : GROUPS)
      .map(g => ({ title: g.title, rows: g.keys.map(k => byKey.get(k)).filter((s): s is ServerSetting => !!s && s.editable && !hidden(s)) }))
      .filter(g => g.rows.length > 0),
  )

  let cf     = $state<CloudflareSolver | null>(null)
  let cfBusy = $state(false)

  const modeOptions = $derived(
    cf && !cf.supportedOnPlatform ? SOLVER_MODES.filter(([v]) => v !== 'managed') : SOLVER_MODES,
  )

  async function loadCf() {
    try { cf = await tsunagu.cloudflareSolver() } catch { cf = null }
  }

  $effect(() => {
    if (cf?.state !== 'DOWNLOADING') return
    const timer = setTimeout(loadCf, 1500)
    return () => clearTimeout(timer)
  })

  async function cfAction(fn: () => Promise<CloudflareSolver>) {
    if (cfBusy) return
    cfBusy = true
    try {
      cf = await fn()
    } catch (e) {
      errorToast(t('settings.server.solverToastTitle'), e)
    } finally {
      cfBusy = false
    }
  }

  let webui     = $state<WebUIStatus | null>(null)
  let webuiBusy = $state(false)

  async function loadWebUI() {
    webui = await tsunagu.webUI()
  }

  // While it's downloading, or switched on but not set up yet, watch for it to finish.
  $effect(() => {
    if (!webui || !(webui.updating || (webui.enabled && !webui.version && !webui.custom && !webui.error))) return
    const timer = setTimeout(loadWebUI, 1500)
    return () => clearTimeout(timer)
  })

  async function checkWebUI() {
    if (webuiBusy || !webui) return
    webuiBusy = true
    const before = webui.version
    try {
      webui = await tsunagu.updateWebUI()
      if (webui.error) addToast({ kind: 'error', title: t('settings.server.webui.failedTitle'), body: webui.error })
      else if (webui.version && webui.version !== before) addToast({ kind: 'success', title: t('settings.server.webui.updated', { version: webui.version }) })
      else addToast({ kind: 'info', title: t('settings.server.webui.upToDate') })
    } catch (e) {
      errorToast(t('settings.server.webui.failedTitle'), e)
    } finally {
      webuiBusy = false
    }
  }

  let sources    = $state<MetadataSource[]>([])
  let sourceBusy = $state<string | null>(null)

  async function loadSources() {
    try {
      sources = await tsunagu.metadataSources()
    } catch (e) {
      errorToast(t('settings.server.sources.loadFailed'), e)
    }
  }

  // Bumped by every switch or update, so a poll that started before one doesn't undo it.
  let actions = 0
  const downloading = $derived(sources.some(s => s.download?.running))

  async function poll() {
    const started = actions
    try {
      const next = await tsunagu.metadataSources()
      if (started === actions) sources = next
    } catch {}
  }

  $effect(() => {
    if (!downloading) return
    const timer = setInterval(poll, 2000)
    return () => clearInterval(timer)
  })

  function replace(next: MetadataSource) {
    sources = sources.map(s => s.key === next.key ? next : s)
  }

  async function sourceAction(src: MetadataSource, action: () => Promise<MetadataSource>, failed: MessageKey) {
    if (sourceBusy) return
    sourceBusy = src.key
    actions++
    try {
      replace(await action())
    } catch (e) {
      errorToast(t(failed, { name: src.label }), e)
    } finally {
      sourceBusy = null
    }
  }

  async function load() {
    loading = true
    error = null
    try {
      const list = await serverSettingsState.load()
      drafts = Object.fromEntries(list.map(s => [s.key, s.value]))
      if (developer) return
      if (list.some(s => s.key === 'cloudflare_solver_mode')) loadCf()
      if (list.some(s => s.key === 'webui_enabled')) loadWebUI()
      loadSources()
    } catch (e) {
      error = errorMessage(e)
    } finally {
      loading = false
    }
  }

  onMount(() => { load(); if (!developer) void trackerState.load() })

  // force: send even an unchanged value, which the server records as an explicit choice.
  async function commit(s: ServerSetting, value: string, force = false) {
    if ((value === s.value && !force) || busy) return
    busy = s.key
    rowErrors = { ...rowErrors, [s.key]: '' }
    try {
      const res = await serverSettingsState.update(s.key, value)
      drafts = { ...drafts, [s.key]: res.setting.value }
      addToast({ kind: 'success', title: t('settings.server.savedToast'), body: labelFor(s.key) })
      if (s.key === 'cloudflare_solver_mode') loadCf()
      if (s.key.startsWith('webui_')) loadWebUI()
    } catch (e) {
      const msg = errorMessage(e)
      rowErrors = { ...rowErrors, [s.key]: msg }
      drafts = { ...drafts, [s.key]: s.value }
    } finally {
      busy = null
    }
  }
</script>

<div class="s-panel">
  {#if loading}
    <div class="s-section"><div class="s-section-body"><div class="s-row"><span class="s-desc">{t('common.loading')}</span></div></div></div>
  {:else if error}
    <div class="s-section"><div class="s-section-body">
      <div class="s-row"><span class="s-desc ss-err">{error}</span><button class="s-btn" onclick={load}>{t('common.retry')}</button></div>
    </div></div>
  {:else if settings.length === 0}
    <div class="s-section"><div class="s-section-body"><div class="s-row"><span class="s-desc">{t('settings.server.noSettings')}</span></div></div></div>
  {:else}
    {#snippet control(s: ServerSetting)}
      {#if s.type === 'BOOL'}
        {@const on = isOn(s.key)}
        <button role="switch" aria-checked={on} aria-label={labelFor(s.key)}
          class="s-toggle" class:on={on} disabled={busy === s.key}
          onclick={() => commit(s, on ? 'false' : 'true', true)}>
          <span class="s-toggle-thumb"></span>
        </button>
      {:else if s.key === 'cloudflare_solver_mode'}
        <SettingSelect value={s.value} options={translatedOptions(modeOptions)} label={modeLabel(s.value)} onchange={(v) => commit(s, v)} />
      {:else}
        <input class="s-input" type={s.type === 'INT' ? 'number' : 'text'} min={s.type === 'INT' ? 0 : undefined}
          value={drafts[s.key] ?? ''} placeholder={s.default || '—'} disabled={busy === s.key}
          oninput={(e) => drafts = { ...drafts, [s.key]: (e.currentTarget as HTMLInputElement).value }}
          onkeydown={(e) => { if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur() }}
          onblur={() => commit(s, drafts[s.key] ?? '')} />
      {/if}
    {/snippet}

    {#snippet cfStatus()}
      {#if cf && cf.state !== 'NOT_INSTALLED'}
        <div class="s-row ss-cf">
          {#if cf.state === 'DOWNLOADING'}
            <div class="ss-bar"><span style="transform:scaleX({cf.downloadProgress ?? 0})"></span></div>
            <span class="s-step-val">{Math.round((cf.downloadProgress ?? 0) * 100)}%</span>
          {:else if cf.state === 'ERROR'}
            <span class="s-desc ss-err">{cf.error ?? t('settings.server.solverInstallFailed')}</span>
            <button class="s-btn" disabled={cfBusy} onclick={() => cfAction(tsunagu.installCloudflareSolver)}>{t('common.retry')}</button>
          {:else}
            <span class="s-desc">{cf.state === 'RUNNING' ? t('settings.server.solverRunning') : t('settings.server.solverInstalled')}</span>
            <button class="s-btn s-btn-danger" disabled={cfBusy} onclick={() => cfAction(tsunagu.uninstallCloudflareSolver)}>{t('common.remove')}</button>
          {/if}
        </div>
      {/if}
    {/snippet}

    {#snippet webuiStatus()}
      {#if webui?.enabled}
        <div class="s-row ss-cf">
          {#if webui.updating}
            <span class="s-desc">{t('settings.server.webui.downloading')}</span>
          {:else if webui.error}
            <span class="s-desc ss-err">{webui.error}</span>
            {#if !webui.custom}<button class="s-btn" disabled={webuiBusy} onclick={checkWebUI}>{t('common.retry')}</button>{/if}
          {:else if webui.custom || webui.version}
            <span class="s-desc">
              {webui.custom ? t('settings.server.webui.servingCustom') : t('settings.server.webui.serving', { version: webui.version ?? '' })}
              {#if !webui.custom && webui.latestVersion && webui.latestVersion !== webui.version} · {t('settings.server.webui.updateAvailable', { version: webui.latestVersion })}{/if}
            </span>
            <a class="s-btn" href={`${serverBase()}/`} target="_blank" rel="noreferrer">{t('settings.server.webui.open')}</a>
            {#if !webui.custom}<button class="s-btn" disabled={webuiBusy} onclick={checkWebUI}>{t('settings.server.webui.checkForUpdates')}</button>{/if}
          {:else}
            <span class="s-desc">{t('settings.server.webui.waiting')}</span>
          {/if}
        </div>
      {/if}
    {/snippet}

    {#snippet downloadState(d: MetadataDownload)}
      {#if d.running}
        {t(STEP_LABEL[d.step ?? ''] ?? 'settings.server.sources.running')}
      {:else if d.error}
        <span class="ss-err" title={t('settings.server.sources.retry', { when: dateOrTime(d.nextRunAt) })}>{t(d.skipped ? 'settings.server.sources.skipped' : 'settings.server.sources.failedReason', { reason: d.error })}</span>
      {:else if d.lastImportedAt}
        <span title={t('settings.server.sources.detail', { count: d.matched, when: dateOrTime(d.nextRunAt) })}>{t('settings.server.sources.updated', { when: timeAgo(Date.parse(d.lastImportedAt)) })}</span>
      {:else}
        {t('settings.server.sources.never')}
      {/if}
    {/snippet}

    {#snippet sourceRows()}
      {#each sources as src (src.key)}
        {@const d = src.enabled ? src.download : null}
        <div class="s-row">
          <div class="s-row-info">
            <span class="s-label">{src.label}</span>
            <span class="s-desc">{t('settings.server.sources.covers', { kinds: kindList(src.covers) })}{#if d} · {@render downloadState(d)}{/if}</span>
          </div>
          {#if d}
            <button class="s-btn-icon" disabled={sourceBusy !== null || d.running}
              title={t(d.error ? 'settings.server.sources.updateAnyway' : 'settings.server.sources.updateNow')}
              aria-label={t(d.error ? 'settings.server.sources.updateAnyway' : 'settings.server.sources.updateNow')}
              onclick={() => sourceAction(src, () => tsunagu.runMetadataDownload(src.key), 'settings.server.sources.failed')}>
              <ArrowsClockwise size={13} />
            </button>
          {/if}
          {#if src.optional}
            <button role="switch" aria-checked={src.enabled} aria-label={src.label}
              class="s-toggle" class:on={src.enabled} disabled={sourceBusy === src.key}
              onclick={() => sourceAction(src, () => tsunagu.setMetadataSourceEnabled(src.key, !src.enabled), 'settings.server.sources.toggleFailed')}>
              <span class="s-toggle-thumb"></span>
            </button>
          {/if}
        </div>
        {#if d?.running && d.progress != null}
          <div class="s-row s-sub-row ss-cf">
            <div class="ss-bar"><span style="transform:scaleX({d.progress})"></span></div>
            <span class="s-step-val">{Math.round(d.progress * 100)}%</span>
          </div>
        {/if}
        {#if d}{@render keepRow(src, d)}{/if}
      {/each}
    {/snippet}

    {#snippet keepRow(src: MetadataSource, d: MetadataDownload)}
      <div class="s-row s-sub-row">
        <div class="s-row-info">
          <span class="s-label">{t('settings.server.sources.keep')}</span>
          {#if d.kept}
            <span class="s-desc ss-disk"><span class="ss-dot on"></span>{t('settings.server.sources.onDisk', { size: formatBytes(d.size ?? 0) })}</span>
          {:else if d.keep}
            <span class="s-desc ss-disk"><span class="ss-dot"></span>{t('settings.server.sources.notOnDisk')}</span>
          {:else if d.size}
            <span class="s-desc">{t('settings.server.sources.estimate', { size: formatBytes(d.size) })}</span>
          {/if}
        </div>
        <button role="switch" aria-checked={d.keep} aria-label={t('settings.server.sources.keepFor', { name: src.label })}
          class="s-toggle" class:on={d.keep} disabled={sourceBusy !== null}
          onclick={() => sourceAction(src, () => tsunagu.setMetadataSourceKeep(src.key, !d.keep), 'settings.server.sources.toggleFailed')}>
          <span class="s-toggle-thumb"></span>
        </button>
      </div>
    {/snippet}

    {#snippet rows(list: ServerSetting[])}
      {#each list as s (s.key)}
        <div class="s-row" class:s-sub-row={PARENT[s.key] !== undefined}>
          <div class="s-row-info">
            <span class="s-label" title={tip(s)}>
              {labelFor(s.key)}{#if s.scope !== 'LIVE'}<span class="ss-r" title={s.scope === 'FULL_RESTART' ? t('settings.server.fullRestartToApply') : t('settings.server.restartToApply')}>⟳</span>{/if}
            </span>
            {#if rowErrors[s.key]}<span class="s-desc ss-err">{rowErrors[s.key]}</span>{/if}
          </div>
          {@render control(s)}
        </div>
        {#if s.key === 'cloudflare_solver_mode' && s.value === 'managed'}{@render cfStatus()}{/if}
      {/each}
    {/snippet}

    {#each sections as g (g.title)}
      <div class="s-section">
        <p class="s-section-title">{t(g.title)}</p>
        <div class="s-section-body">
          {@render rows(g.rows)}
          {#if g.title === 'settings.server.groups.webui'}{@render webuiStatus()}{/if}
        </div>
      </div>
      {#if g.title === 'settings.server.groups.metadata' && sources.length > 0}
        <div class="s-section">
          <p class="s-section-title">{t('settings.server.groups.sources')}</p>
          <div class="s-section-body">{@render sourceRows()}</div>
        </div>
      {/if}
    {/each}

    {#if developer && advanced.length > 0}
      <div class="s-section">
        <p class="s-section-title">{t('settings.server.advancedTitle')}</p>
        <div class="s-section-body">{@render rows(advanced)}</div>
      </div>
    {/if}

    {#if developer}
    <div class="s-section">
      <p class="s-section-title">{t('settings.server.readOnlyTitle')}</p>
      <div class="s-section-body">
        {#each readOnly as s (s.key)}
          <div class="s-row">
            <div class="s-row-info"><span class="s-label" title={s.description}>{labelFor(s.key)}</span></div>
            <span class="s-step-val" title={s.value}>{s.value || '—'}</span>
          </div>
        {/each}
      </div>
    </div>
    {/if}
  {/if}
</div>

<style>
  .ss-err { color: var(--color-error); }
  .ss-r { margin-left: 6px; color: var(--text-faint); cursor: help; }
  .ss-cf { gap: var(--sp-3); }
  .ss-cf .s-desc { flex: 1; }
  .ss-disk { display: inline-flex; align-items: center; gap: var(--sp-2); }
  .ss-dot { width: 6px; height: 6px; border-radius: var(--radius-full); border: 1px solid var(--text-faint); flex-shrink: 0; }
  .ss-dot.on { background: var(--accent); border-color: var(--accent); }
  .ss-bar { flex: 1; height: 4px; border-radius: var(--radius-full); background: var(--bg-overlay); overflow: hidden; }
  .ss-bar span { display: block; height: 100%; background: var(--accent); transform-origin: left center; transition: transform var(--t-base); }
</style>
