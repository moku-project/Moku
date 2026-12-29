<script lang="ts">
  import { platformService } from '#lib/platform-service/index.ts'
  import { autoBackupAppData } from '#lib/core/backup.ts'
  import { historyState } from '#lib/state/history.svelte.ts'
  import { flushSettings } from '#lib/state/settings.svelte.ts'
  import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
  import type { ReleaseInfo } from '#lib/platform-adapters/types.ts'
  import type { MetadataSource } from '#lib/server-adapters/types.ts'
  import { kindList } from '#lib/components/settings/lib/metadataSources.ts'
  import { t } from '#lib/i18n/index.svelte.ts'
  import { formatBytes, shortDate, dateTime, errorMessage } from '#lib/core/util.ts'

  type UpdatePhase = 'idle' | 'downloading' | 'launching' | 'ready' | 'error'

  const supportsUpdates = platformService.isSupported('app-updates')
  const IS_WINDOWS      = navigator.userAgent.includes('Windows')

  interface AboutServer { name: string; version: string; buildTime: string }

  let appVersion      = $state('…')
  let releases        = $state<ReleaseInfo[]>([])
  let releasesLoading = $state(false)
  let releasesError   = $state<string | null>(null)
  let expandedTag     = $state<string | null>(null)
  let updatePhase     = $state<UpdatePhase>('idle')
  let updateError     = $state<string | null>(null)
  let dlBytes         = $state(0)
  let dlTotal         = $state<number | null>(null)
  let targetTag       = $state<string | null>(null)
  let releasesLoaded  = false

  let serverInfo = $state<AboutServer | null>(null)
  let sources    = $state<MetadataSource[]>([])

  $effect(() => {
    platformService.getVersion().then(v => appVersion = v).catch(() => appVersion = 'unknown')
    if (!releasesLoaded) { releasesLoaded = true; loadReleases() }
    loadServerInfo()
  })

  $effect(() => {
    if (!supportsUpdates) return
    let unlisten: (() => void) | undefined
    platformService.onUpdateProgress(p => {
      dlBytes = p.downloaded; dlTotal = p.total ?? null
    }).then(fn => { unlisten = fn })
    return () => unlisten?.()
  })

  $effect(() => {
    if (!supportsUpdates) return
    let unlisten: (() => void) | undefined
    platformService.onUpdateLaunching(() => { updatePhase = 'launching' }).then(fn => { unlisten = fn })
    return () => unlisten?.()
  })

  async function loadReleases() {
    if (!supportsUpdates) return
    releasesLoading = true; releasesError = null
    try {
      const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error(t('settings.about.requestTimedOut'))), 10_000))
      releases = await Promise.race([platformService.listReleases(), timeout])
    } catch (e) {
      releasesError = errorMessage(e)
    } finally { releasesLoading = false }
  }

  async function loadServerInfo() {
    try {
      serverInfo = await tsunagu.about()
    } catch {}
    try {
      sources = await tsunagu.metadataSources()
    } catch {}
  }

  function stripV(v: string) { return v.replace(/^v/, '') }
  function isCurrentVersion(tag: string) { return stripV(tag) === appVersion }
  function parseSemver(v: string) { return stripV(v).split('.').map(Number) }
  function compareSemver(a: string, b: string) {
    const pa = parseSemver(a), pb = parseSemver(b)
    for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pb[i] ?? 0) - (pa[i] ?? 0)
    return 0
  }

  const onLatestVersion = $derived((() => {
    if (!supportsUpdates || releasesLoading || releases.length === 0 || !appVersion || appVersion === '…') return false
    const sorted = releases.slice().sort((a, b) => compareSemver(a.tag_name, b.tag_name))
    return compareSemver(appVersion, sorted[0].tag_name) <= 0
  })())

  function fmtBuildTime(iso: string) {
    if (!iso || iso.toLowerCase() === 'unknown') return ''
    const ts = Date.parse(iso)
    if (Number.isNaN(ts)) return iso
    return dateTime(ts)
  }

  function fmtProgress() {
    return dlTotal
      ? `${formatBytes(dlBytes)} / ${formatBytes(dlTotal)} (${Math.round((dlBytes / dlTotal) * 100)}%)`
      : formatBytes(dlBytes)
  }

  async function installUpdate(release: ReleaseInfo) {
    if (updatePhase === 'downloading') return
    targetTag = release.tag_name; updatePhase = 'downloading'; updateError = null; dlBytes = 0; dlTotal = null
    try {
      if (IS_WINDOWS) {
        await autoBackupAppData()
        await platformService.installAppUpdate(release.tag_name)
        updatePhase = 'ready'
      } else {
        await platformService.openExternal(release.html_url)
        updatePhase = 'idle'; targetTag = null
      }
    } catch (e) {
      updateError = errorMessage(e)
      updatePhase = 'error'
    }
  }

  async function restartNow() {
    await historyState.flush().catch(console.error)
    await flushSettings().catch(console.error)
    await platformService.restartApp()
  }
  function cancelUpdate() { updatePhase = 'idle'; updateError = null; targetTag = null; dlBytes = 0; dlTotal = null }
</script>

<div class="s-panel">

  <div class="s-section">
    <p class="s-section-title">Moku</p>
    <div class="s-section-body">
      <div class="s-row" style="flex-direction:column;align-items:flex-start;gap:var(--sp-1)">
        <span class="s-label">{t('settings.about.tagline')}</span>
        <span class="s-desc">{t('settings.about.builtWith')}</span>
      </div>
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.about.versionTitle')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.about.installed')}</span><span class="s-desc">v{appVersion}</span></div>
        {#if supportsUpdates}
          <button class="s-btn" onclick={() => { releasesError = null; loadReleases() }} disabled={releasesLoading}>
            {releasesLoading ? t('common.loading') : t('common.refresh')}
          </button>
        {/if}
      </div>
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.about.platform')}</span><span class="s-desc">{platformService.platform}</span></div>
      </div>
      {#if onLatestVersion}
        <div class="s-row">
          <span class="s-desc" style="color:var(--accent-fg)">✓ {t('settings.about.onLatest')}</span>
        </div>
      {/if}
      {#if updatePhase === 'downloading' && IS_WINDOWS}
        <div class="s-update-progress">
          <div class="s-update-bar">
            <div class="s-update-fill" style="transform:scaleX({(dlTotal ? Math.round((dlBytes / dlTotal) * 100) : 0) / 100})"></div>
          </div>
          <div class="s-update-labels">
            <span>{targetTag ? t('settings.about.downloadingTag', { tag: targetTag }) : t('settings.about.downloadingUpdate')}</span>
            <span>{fmtProgress()}</span>
          </div>
        </div>
      {/if}
      {#if updatePhase === 'launching'}
        <div class="s-update-ready">
          <span class="s-update-ready-label">{t('settings.about.launchingInstaller', { tag: targetTag ?? '' })}</span>
        </div>
      {/if}
      {#if updatePhase === 'ready'}
        <div class="s-update-ready">
          <span class="s-update-ready-label">{t('settings.about.downloadedRestart', { tag: targetTag ?? '' })}</span>
          <button class="s-btn s-btn-accent" onclick={restartNow}>{t('settings.about.restartNow')}</button>
          <button class="s-btn-icon" onclick={cancelUpdate} title={t('settings.about.dismiss')}>✕</button>
        </div>
      {/if}
      {#if updatePhase === 'error'}
        <div class="s-row">
          <span class="s-desc" style="color:var(--color-error)">{updateError}</span>
          <button class="s-btn" onclick={cancelUpdate}>{t('settings.about.dismiss')}</button>
        </div>
      {/if}
    </div>
  </div>

  {#if serverInfo}
    <div class="s-section">
      <p class="s-section-title">{t('settings.about.serverTitle')}</p>
      <div class="s-section-body">
        <div class="s-row">
          <div class="s-row-info">
            <span class="s-label">{t('settings.about.version')}</span>
            <span class="s-desc">{serverInfo.version}</span>
          </div>
        </div>
        {#if fmtBuildTime(serverInfo.buildTime)}
          <div class="s-row">
            <div class="s-row-info">
              <span class="s-label">{t('settings.about.built')}</span>
              <span class="s-desc">{fmtBuildTime(serverInfo.buildTime)}</span>
            </div>
          </div>
        {/if}
      </div>
    </div>
  {/if}

  {#if supportsUpdates}
    <div class="s-section">
      <p class="s-section-title">{t('settings.about.releasesTitle')}</p>
      <div class="s-section-body">
        {#if releasesError}
          <p class="s-empty" style="color:var(--color-error)">{releasesError}</p>
        {:else if releasesLoading}
          <p class="s-empty">{t('settings.about.fetchingReleases')}</p>
        {:else if releases.length === 0}
          <p class="s-empty">{t('settings.about.noReleases')}</p>
        {:else}
          <div class="s-release-scroll">
            {#each releases as release}
              {@const isCurrent    = isCurrentVersion(release.tag_name)}
              {@const isExpanded   = expandedTag === release.tag_name}
              {@const isTarget     = targetTag === release.tag_name}
              {@const isInstalling = isTarget && updatePhase === 'downloading'}
              <div class="s-release-row" class:current={isCurrent}>
                <div class="s-release-header">
                  <div class="s-release-meta">
                    <span class="s-release-tag">{release.tag_name}</span>
                    {#if isCurrent}<span class="s-release-badge">{t('settings.about.installedBadge')}</span>{/if}
                    {#if release.published_at}<span class="s-release-date">{shortDate(release.published_at)}</span>{/if}
                  </div>
                  <div class="s-btn-row">
                    {#if release.body.trim()}
                      <button class="s-btn" onclick={() => expandedTag = isExpanded ? null : release.tag_name}>
                        {isExpanded ? t('settings.about.hideChangelog') : t('settings.about.changelog')}
                      </button>
                    {/if}
                    {#if !isCurrent}
                      {#if IS_WINDOWS}
                        <button class="s-btn" class:s-btn-accent={!isInstalling}
                          disabled={updatePhase === 'downloading'} onclick={() => installUpdate(release)}>
                          {isInstalling ? t('settings.about.downloading') : t('common.install')}
                        </button>
                      {:else}
                        <button class="s-btn" onclick={() => installUpdate(release)}>{t('settings.about.openOnGitHub')}</button>
                      {/if}
                    {/if}
                  </div>
                </div>
                {#if isExpanded && release.body.trim()}
                  <div class="s-release-body">
                    <pre class="s-release-body pre">{release.body.trim()}</pre>
                  </div>
                {/if}
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  {/if}

  {#if sources.length > 0}
    <div class="s-section">
      <p class="s-section-title">{t('settings.about.dataSourcesTitle')}</p>
      <div class="s-section-body">
        {#each sources as src (src.key)}
          <div class="s-row">
            <div class="s-row-info">
              <span class="s-label">{src.label}</span>
              <span class="s-desc">
                {t('settings.about.sourceCovers', { kinds: kindList(src.covers) })}
                {#if src.credit}
                  {#if src.creditUrl}<a href={src.creditUrl} target="_blank" rel="noreferrer">{t('settings.about.sourceLicense', { license: src.credit })}</a>{:else}{t('settings.about.sourceLicense', { license: src.credit })}{/if}
                {/if}
              </span>
            </div>
            <a href={src.site} target="_blank" rel="noreferrer" class="s-label" style="color:var(--accent-fg);text-decoration:none">{new URL(src.site).host} →</a>
          </div>
        {/each}
      </div>
    </div>
  {/if}

  <div class="s-section">
    <p class="s-section-title">{t('settings.about.linksTitle')}</p>
    <div class="s-section-body">
      <div class="s-row" style="flex-direction:column;align-items:flex-start;gap:var(--sp-2)">
        <a href="https://github.com/moku-project/Moku" target="_blank" class="s-label" style="color:var(--accent-fg);text-decoration:none">GitHub →</a>
        <a href="https://discord.gg/Jq3pwuNqPp" target="_blank" class="s-label" style="color:var(--accent-fg);text-decoration:none">Discord →</a>
      </div>
    </div>
  </div>

</div>