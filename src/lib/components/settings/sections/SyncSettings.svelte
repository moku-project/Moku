<script lang="ts">
  import { ArrowsClockwise, QrCode, ShieldWarning, Copy } from 'phosphor-svelte'
  import { renderSVG } from 'uqr'
  import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
  import type { SyncStatus, SyncNearbyDevice, SyncPairPreview } from '#lib/server-adapters/tsunagu/sync.ts'
  import { addToast, errorToast } from '#lib/state/notifications.svelte.ts'
  import { timeAgo, errorMessage } from '#lib/core/util.ts'
  import { t } from '#lib/i18n/index.svelte.ts'
  import { cache } from '#lib/core/cache/queryCache.ts'
  import { loadLibrary } from '#lib/state/library.svelte.ts'
  import { seriesState } from '#lib/state/series.svelte.ts'
  import Modal from '#lib/components/shared/ui/Modal.svelte'
  import CloseButton from '#lib/components/shared/ui/CloseButton.svelte'

  const NAME_MAX = 40
  const NIXOS_FIREWALL = 'programs.moku.openFirewall = true;'

  let status      = $state<SyncStatus | null>(null)
  let loadError   = $state('')
  let nameDraft   = $state('')
  let renaming    = $state(false)
  let nameBusy    = $state(false)
  let nameError   = $state('')

  let nearby      = $state<SyncNearbyDevice[]>([])
  let scanning    = $state(false)
  let scanError   = $state('')

  let code        = $state<{ code: string; expiresAt: number } | null>(null)
  let codeOpen    = $state(false)
  let codeBusy    = $state(false)
  let now         = $state(Date.now())

  let target      = $state<{ address: string; name?: string; addresses?: string[] } | null>(null)
  let manualOpen  = $state(false)
  let manualAddr  = $state('')
  let codeInput   = $state('')
  let preview     = $state<SyncPairPreview | null>(null)
  let pairBusy    = $state(false)
  let pairError   = $state('')

  let confirmRemove = $state<string | null>(null)
  let installing    = $state<Record<string, boolean>>({})
  let syncing       = $state(false)

  const named = $derived(!!status?.name)
  const unpairedNearby = $derived(nearby.filter(d => !d.paired))
  const codeLeft = $derived(code ? Math.max(0, Math.round((code.expiresAt - now) / 1000)) : 0)
  const expired  = $derived(!!code && codeLeft === 0)

  // Carries everything a scanning phone needs to pair without discovery.
  const pairLink = $derived.by(() => {
    if (!code || !status?.name || !status.addresses.length) return ''
    const q = new URLSearchParams({ v: '1', node: status.node, name: status.name, code: code.code })
    for (const a of status.addresses) q.append('addr', a)
    return `moku://pair?${q}`
  })
  const qrSvg = $derived(pairLink ? renderSVG(pairLink, { ecc: 'M', border: 2, whiteColor: '#fff', blackColor: '#000' }) : '')

  async function load() {
    try {
      status = await tsunagu.syncStatus()
      loadError = ''
    } catch (e) {
      loadError = errorMessage(e)
    }
  }

  // Online dots and last-seen times only stay true while they're refreshed.
  $effect(() => {
    load()
    const timer = setInterval(load, 4000)
    return () => clearInterval(timer)
  })

  $effect(() => {
    if (!code) return
    const timer = setInterval(() => { now = Date.now() }, 1000)
    return () => clearInterval(timer)
  })

  let scannedOnce = false
  $effect(() => {
    if (named && !scannedOnce) { scannedOnce = true; scan() }
  })

  async function saveName() {
    const name = nameDraft.trim()
    if (!name || nameBusy) return
    nameBusy = true
    nameError = ''
    try {
      status = await tsunagu.setSyncDeviceName(name)
      renaming = false
    } catch (e) {
      nameError = errorMessage(e)
    } finally {
      nameBusy = false
    }
  }

  let allowing = $state(false)
  async function copyNixosLine() {
    try {
      await navigator.clipboard.writeText(NIXOS_FIREWALL)
      addToast({ kind: 'success', title: t('common.copied') })
    } catch (e) {
      errorToast(t('common.copyFailed'), e)
    }
  }

  async function allowFirewall() {
    if (allowing) return
    allowing = true
    try {
      status = await tsunagu.allowSyncFirewall()
    } catch (e) {
      errorToast(t('settings.sync.firewallErrorToast'), e)
    } finally {
      allowing = false
    }
  }

  function startRename() {
    nameDraft = status?.name ?? ''
    nameError = ''
    renaming = true
  }

  async function scan() {
    if (scanning) return
    scanning = true
    scanError = ''
    try {
      nearby = await tsunagu.syncNearby()
    } catch (e) {
      scanError = errorMessage(e)
    } finally {
      scanning = false
    }
  }

  async function showCode() {
    if (codeBusy) return
    codeBusy = true
    try {
      const c = await tsunagu.createSyncPairingCode()
      now = Date.now()
      code = { code: c.code, expiresAt: new Date(c.expiresAt).getTime() }
      codeOpen = true
    } catch (e) {
      errorToast(t('settings.sync.codeErrorToast'), e)
    } finally {
      codeBusy = false
    }
  }

  function closeCode() {
    codeOpen = false
    code = null
  }

  // addresses: every address a nearby device advertised; the server tries them together.
  function pairWith(address: string, name?: string, addresses?: string[]) {
    target = { address, name, addresses }
    codeInput = ''
    preview = null
    pairError = ''
  }

  function cancelPairing() {
    target = null
    preview = null
    pairError = ''
  }

  const cleanCode = (s: string) => s.replace(/[\s-]/g, '').toUpperCase()

  async function runPreview() {
    if (!target || pairBusy) return
    pairBusy = true
    pairError = ''
    try {
      preview = await tsunagu.previewSyncPeer(target.address, cleanCode(codeInput), target.addresses)
    } catch (e) {
      pairError = errorMessage(e)
    } finally {
      pairBusy = false
    }
  }

  async function confirmPair() {
    if (!target || !preview || pairBusy) return
    pairBusy = true
    pairError = ''
    try {
      const peer = await tsunagu.connectSyncPeer(preview.address || target.address, cleanCode(codeInput), preview.node, target.addresses)
      addToast({ kind: 'success', title: t('settings.sync.pairedToast', { name: peer.name }), body: t('settings.sync.pairedToastBody') })
      target = null
      preview = null
      manualAddr = ''
      manualOpen = false
      await load()
      nearby = nearby.map(d => (d.node === peer.node ? { ...d, paired: true } : d))
      refetchSynced()
    } catch (e) {
      pairError = errorMessage(e)
    } finally {
      pairBusy = false
    }
  }

  async function remove(node: string) {
    try {
      status = await tsunagu.removeSyncPeer(node)
      nearby = nearby.map(d => (d.node === node ? { ...d, paired: false } : d))
    } catch (e) {
      errorToast(t('settings.sync.removeErrorToast'), e)
    } finally {
      confirmRemove = null
    }
  }

  function refetchSynced() {
    cache.clearAll()
    seriesState.invalidateAllChapters()
    void loadLibrary(true)
  }

  async function syncNow() {
    if (syncing) return
    syncing = true
    try {
      status = await tsunagu.syncNow()
      refetchSynced()
    } catch (e) {
      errorToast(t('settings.sync.syncErrorToast'), e)
      await load()
    } finally {
      syncing = false
    }
  }

  async function install(pkg: string, name: string) {
    installing = { ...installing, [pkg]: true }
    try {
      await tsunagu.installSyncExtension(pkg)
      addToast({ kind: 'success', title: t('settings.sync.installedToast', { name }), body: t('settings.sync.installedToastBody') })
      await load()
    } catch (e) {
      errorToast(t('settings.sync.installErrorToast', { name }), e)
    } finally {
      installing = { ...installing, [pkg]: false }
    }
  }

  function lastSeen(at: string | null): string {
    return at ? t('settings.sync.lastSeen', { time: timeAgo(new Date(at).getTime()) }) : t('settings.sync.neverConnected')
  }

  const groupCode = (c: string) => c.length === 8 ? `${c.slice(0, 4)} ${c.slice(4)}` : c
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
</script>

<div class="s-panel">
  <!-- e.g. the sync port was taken and it moved to another, so other devices and firewall rules miss it -->
  {#if status?.listenProblem}
    <div class="s-banner s-banner-error">{status.listenProblem}</div>
  {/if}
  {#if status?.firewall?.blocked}
    {@const fw = status.firewall}
    <div class="s-section">
      <p class="s-section-title">{t('settings.sync.firewallTitle')}</p>
      <div class="s-section-body">
        <div class="s-row">
          <span class="sy-fw-icon"><ShieldWarning size={16} weight="duotone" /></span>
          <div class="s-row-info">
            <span class="s-label">{t('settings.sync.firewallBlocked')}</span>
            <span class="s-desc">
              {fw.canAllow ? t('settings.sync.firewallAllowDesc')
                : fw.nixos ? t('settings.sync.firewallNixos')
                : t('settings.sync.firewallManual', { port: status.syncPort ?? 6008 })}
            </span>
          </div>
          {#if fw.canAllow}
            <button class="s-btn s-btn-accent" onclick={allowFirewall} disabled={allowing}>
              {allowing ? t('settings.sync.firewallAllowing') : t('settings.sync.firewallAllow')}
            </button>
          {/if}
        </div>
        {#if !fw.canAllow && fw.nixos}
          <div class="s-row sy-snippet-row">
            <code class="sy-snippet">{NIXOS_FIREWALL}</code>
            <button class="s-btn" onclick={copyNixosLine}><Copy size={11} /> {t('common.copy')}</button>
          </div>
        {/if}
      </div>
    </div>
  {/if}
  {#if !status}
    <div class="s-section">
      <div class="s-section-body">
        <div class="s-row"><span class="s-desc" class:sy-err={!!loadError}>{loadError ? t('settings.sync.unreachable', { error: loadError }) : t('common.loading')}</span></div>
      </div>
    </div>

  {:else if !named}
    <div class="s-section">
      <p class="s-section-title">{t('settings.sync.nameTitle')}</p>
      <div class="s-section-body">
        <div class="s-row sy-stack">
          <span class="s-desc">{t('settings.sync.nameDesc')}</span>
          <form class="sy-inline" onsubmit={(e) => { e.preventDefault(); saveName() }}>
            <input id="sync-name" class="s-input full" maxlength={NAME_MAX} placeholder={t('settings.sync.namePlaceholder')} autocomplete="off"
              bind:value={nameDraft} disabled={nameBusy} />
            <button class="s-btn s-btn-accent" type="submit" disabled={nameBusy || !nameDraft.trim()}>
              {nameBusy ? t('settings.sync.saving') : t('common.continue')}
            </button>
          </form>
          {#if nameError}<span class="s-desc sy-err">{nameError}</span>{/if}
        </div>
      </div>
    </div>

  {:else}
    <div class="s-section">
      <p class="s-section-title">{t('settings.sync.thisDeviceTitle')}</p>
      <div class="s-section-body">
        {#if renaming}
          <div class="s-row sy-stack">
            <form class="sy-inline" onsubmit={(e) => { e.preventDefault(); saveName() }}>
              <input id="sync-rename" class="s-input full" maxlength={NAME_MAX} autocomplete="off" bind:value={nameDraft} disabled={nameBusy} />
              <button class="s-btn s-btn-accent" type="submit" disabled={nameBusy || !nameDraft.trim()}>{nameBusy ? t('settings.sync.saving') : t('common.save')}</button>
              <button class="s-btn" type="button" onclick={() => (renaming = false)}>{t('common.cancel')}</button>
            </form>
            {#if nameError}<span class="s-desc sy-err">{nameError}</span>{/if}
          </div>
        {:else}
          <div class="s-row">
            <div class="s-row-info">
              <span class="s-label">{status.name}</span>
              <span class="s-desc">{t('settings.sync.nameShown')}</span>
            </div>
            <button class="s-btn" onclick={startRename}>{t('common.rename')}</button>
          </div>
        {/if}
        <div class="s-row">
          <div class="s-row-info">
            <span class="s-label">{t('settings.sync.syncLabel')}</span>
            <span class="s-desc">
              {#if status.pendingTitles > 0}
                {t('settings.sync.pendingTitles', { count: status.pendingTitles })}
              {:else if status.peers.some(p => p.online)}
                {t('settings.sync.upToDate')}
              {:else if status.peers.length}
                {t('settings.sync.noneConnected')}
              {:else}
                {t('settings.sync.nonePaired')}
              {/if}
            </span>
          </div>
          <button class="s-btn" disabled={syncing || !status.peers.length} onclick={syncNow}>
            {syncing ? t('settings.sync.syncing') : t('settings.sync.syncNow')}
          </button>
        </div>
      </div>
    </div>

    <div class="s-section">
      <p class="s-section-title">{t('settings.sync.pairedTitle')}</p>
      <div class="s-section-body">
        {#each status.peers as p (p.node)}
          <div class="s-row">
            <div class="sy-device">
              <span class="sy-dot" class:on={p.online} aria-hidden="true"></span>
              <div class="s-row-info">
                <span class="s-label">{p.name}</span>
                <span class="s-desc">{p.online ? t('settings.sync.connected') : lastSeen(p.lastSeenAt)}</span>
              </div>
            </div>
            {#if confirmRemove === p.node}
              <div class="s-btn-row">
                <span class="s-desc">{t('settings.sync.removeConfirm', { name: p.name })}</span>
                <button class="s-btn s-btn-danger" onclick={() => remove(p.node)}>{t('common.remove')}</button>
                <button class="s-btn" onclick={() => (confirmRemove = null)}>{t('common.cancel')}</button>
              </div>
            {:else}
              <button class="s-btn" onclick={() => (confirmRemove = p.node)}>{t('common.remove')}</button>
            {/if}
          </div>
        {:else}
          <div class="s-row"><span class="s-desc">{t('settings.sync.noneYet')}</span></div>
        {/each}
      </div>
    </div>

    <div class="s-section">
      <p class="s-section-title">{t('settings.sync.pairTitle')}</p>
      <div class="s-section-body">
        {#if target}
          <div class="s-row sy-stack">
            <span class="s-label">{t('settings.sync.pairWith', { name: preview?.name ?? target.name ?? target.address })}</span>
            {#if !preview}
              <span class="s-desc">{target.name ? t('settings.sync.enterCodeNamed', { name: target.name }) : t('settings.sync.enterCodeUnnamed')}</span>
              <form class="sy-inline" onsubmit={(e) => { e.preventDefault(); runPreview() }}>
                <input id="sync-code" class="s-input mono sy-code-input" placeholder="XXXX XXXX" maxlength={11} autocomplete="off"
                  spellcheck="false" bind:value={codeInput} disabled={pairBusy} />
                <button class="s-btn s-btn-accent" type="submit" disabled={pairBusy || cleanCode(codeInput).length !== 8}>
                  {pairBusy ? t('settings.sync.checking') : t('common.continue')}
                </button>
                <button class="s-btn" type="button" onclick={cancelPairing}>{t('common.cancel')}</button>
              </form>
            {:else}
              <span class="s-desc">{t('settings.sync.mergeNote')}</span>
              <ul class="sy-preview">
                <li><b>{t('settings.sync.titleCount', { count: preview.newTitles })}</b> {t('settings.sync.addedHere')}</li>
                <li><b>{t('settings.sync.titleCount', { count: preview.sentTitles })}</b> {t('settings.sync.sentThere')}</li>
                <li><b>{t('settings.sync.readChapterCount', { count: preview.readChapters })}</b></li>
                {#if preview.mergingFolders.length}
                  <li>{t('settings.sync.mergingFolders', { folders: preview.mergingFolders.join(', ') })}</li>
                {/if}
              </ul>
              <div class="s-btn-row">
                <button class="s-btn s-btn-accent" disabled={pairBusy} onclick={confirmPair}>{pairBusy ? t('settings.sync.pairing') : t('settings.sync.pairWith', { name: preview.name })}</button>
                <button class="s-btn" onclick={cancelPairing}>{t('common.cancel')}</button>
              </div>
            {/if}
            {#if pairError}<span class="s-desc sy-err">{pairError}</span>{/if}
          </div>
        {:else}
          <div class="s-row">
            <div class="s-row-info">
              <span class="s-label">{t('settings.sync.nearby')}</span>
              <span class="s-desc">{t('settings.sync.nearbyDesc')}</span>
            </div>
            <button class="s-btn-icon" aria-label={t('settings.sync.lookAgain')} title={t('settings.sync.lookAgain')} disabled={scanning} onclick={scan}>
              <span class:sy-spin={scanning}><ArrowsClockwise size={14} weight="light" /></span>
            </button>
          </div>
          {#each unpairedNearby as d (d.node)}
            <div class="s-row">
              <div class="s-row-info">
                <span class="s-label">{d.name}</span>
                {#if unpairedNearby.filter(x => x.name === d.name).length > 1}
                  <span class="s-desc">{d.address.replace(/^https?:\/\//, '')}</span>
                {/if}
              </div>
              <button class="s-btn s-btn-accent" onclick={() => pairWith(d.address, d.name, d.addresses)}>{t('settings.sync.pair')}</button>
            </div>
          {:else}
            <div class="s-row">
              <span class="s-desc" class:sy-err={!!scanError}>
                {#if scanning}{t('settings.sync.looking')}{:else if scanError}{scanError}{:else}{t('settings.sync.nothingFound')}{/if}
              </span>
            </div>
          {/each}

          <div class="s-row">
            <div class="s-row-info">
              <span class="s-label">{t('settings.sync.showCodeLabel')}</span>
              <span class="s-desc">{t('settings.sync.showCodeDesc')}</span>
            </div>
            <button class="s-btn" disabled={codeBusy} onclick={showCode}>
              <QrCode size={13} weight="light" /> {t('settings.sync.showCode')}
            </button>
          </div>

          <div class="s-row">
            <div class="s-row-info">
              <span class="s-label">{t('settings.sync.pairByAddress')}</span>
              <span class="s-desc">{t('settings.sync.pairByAddressDesc')}</span>
            </div>
            {#if manualOpen}
              <form class="sy-inline" onsubmit={(e) => { e.preventDefault(); if (manualAddr.trim()) pairWith(manualAddr.trim()) }}>
                <input id="sync-address" class="s-input mono" placeholder="http://192.168.1.20:6008" spellcheck="false" bind:value={manualAddr} />
                <button class="s-btn" type="submit" disabled={!manualAddr.trim()}>{t('common.next')}</button>
              </form>
            {:else}
              <button class="s-btn" onclick={() => (manualOpen = true)}>{t('settings.sync.enterAddress')}</button>
            {/if}
          </div>
        {/if}
      </div>
    </div>

    {#if status.missingExtensions.length}
      <div class="s-section">
        <p class="s-section-title">{t('settings.sync.missingExtTitle')}</p>
        <div class="s-section-body">
                    {#each status.missingExtensions as m (m.packageName)}
            <div class="s-row">
              <div class="s-row-info">
                <span class="s-label">{m.name} <span class="sy-meta">{m.lang.toUpperCase()} · {m.contentType}</span></span>
                <span class="s-desc">
                  {m.examples.length ? t('settings.sync.titleCountExamples', { count: m.titles, examples: `${m.examples.join(', ')}${m.titles > m.examples.length ? '…' : ''}` }) : t('settings.sync.titleCount', { count: m.titles })}
                  {#if !m.available && !m.repository}<br />{t('settings.sync.addRepoFirst')}{/if}
                </span>
              </div>
              <button class="s-btn s-btn-accent" disabled={installing[m.packageName] || (!m.available && !m.repository)}
                onclick={() => install(m.packageName, m.name)}>
                {installing[m.packageName] ? t('settings.sync.installing') : t('common.install')}
              </button>
            </div>
          {/each}
        </div>
      </div>
    {/if}
  {/if}
</div>

{#if codeOpen && code && status?.name}
  <Modal onClose={closeCode}>
    <div class="sy-dialog" role="dialog" aria-modal="true" aria-label={t('settings.sync.pairingCode')}>
      <header class="sy-dialog-head">
        <span class="sy-dialog-title">{t('settings.sync.pairWith', { name: status.name })}</span>
        <CloseButton onclick={closeCode} />
      </header>
      <div class="sy-dialog-body" class:dim={expired}>
        {#if qrSvg}
          <div class="sy-qr" aria-label={t('settings.sync.qrLabel')}>{@html qrSvg}</div>
        {/if}
        <span class="sy-code" aria-label={t('settings.sync.pairingCode')}>{groupCode(code.code)}</span>
        <span class="s-desc sy-center">
          {#if expired}
            {t('settings.sync.codeExpired')}
          {:else if qrSvg}
            {t('settings.sync.codeHintQr', { time: clock(codeLeft) })}
          {:else}
            {t('settings.sync.codeHint', { time: clock(codeLeft) })}
          {/if}
        </span>
      </div>
      {#if expired}
        <div class="sy-dialog-foot"><button class="s-btn s-btn-accent" disabled={codeBusy} onclick={showCode}>{t('settings.sync.newCode')}</button></div>
      {/if}
    </div>
  </Modal>
{/if}

<style>
  .sy-err { color: var(--color-error); }
  .sy-fw-icon { display: flex; flex-shrink: 0; color: var(--color-error); }
  .sy-snippet-row:hover { background: none; }
  .sy-snippet {
    flex: 1; min-width: 0; overflow-x: auto; white-space: nowrap; user-select: all;
    font-family: monospace; font-size: var(--text-xs); color: var(--text-secondary);
    background: var(--bg-surface); border: 2px solid var(--edge-dim); border-radius: var(--radius-md); padding: 6px 10px;
  }
  .sy-stack { flex-direction: column; align-items: stretch; gap: var(--sp-3); }
  .sy-stack:hover { background: none; }
  .sy-inline { display: flex; align-items: center; gap: var(--sp-2); flex-wrap: wrap; }
  .sy-inline .s-input.full { flex: 1; min-width: 180px; width: auto; }
  .sy-device { display: flex; align-items: center; gap: var(--sp-3); min-width: 0; flex: 1; }
  .sy-dot { width: 8px; height: 8px; border-radius: 50%; flex-shrink: 0; background: var(--text-faint); opacity: 0.5; }
  .sy-dot.on { background: var(--color-success); opacity: 1; }
  .sy-code {
    font-family: monospace; font-size: var(--text-lg); letter-spacing: 0.18em;
    color: var(--accent-fg); background: var(--accent-muted); border: 2px solid var(--edge-accent-dim);
    border-radius: var(--radius-md); padding: 6px 14px; user-select: all;
  }
  .sy-dialog {
    width: min(340px, calc(100vw - 32px));
    background: var(--bg-surface); border: 2px solid var(--edge-base); border-radius: var(--radius-2xl);
    box-shadow: 0 0 0 1px var(--border-dim), 0 32px 80px rgba(0, 0, 0, 0.7);
    overflow: hidden; animation: sy-pop 0.2s var(--ease-out) backwards;
  }
  .sy-dialog-head {
    display: flex; align-items: center; justify-content: space-between;
    padding: 12px var(--sp-4); border-bottom: 1px solid var(--border-dim);
  }
  .sy-dialog-title { font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--text-primary); }
  .sy-dialog-body { display: flex; flex-direction: column; align-items: center; gap: var(--sp-4); padding: var(--sp-5); }
  .sy-dialog-body.dim .sy-qr, .sy-dialog-body.dim .sy-code { opacity: 0.25; }
  .sy-dialog-foot { display: flex; justify-content: center; padding: 0 var(--sp-5) var(--sp-5); }
  .sy-qr { width: 200px; height: 200px; padding: 6px; background: #fff; border-radius: var(--radius-lg); }
  .sy-qr :global(svg) { display: block; width: 100%; height: 100%; }
  .sy-center { text-align: center; }
  @keyframes sy-pop { from { transform: scale(0.96); opacity: 0 } to { transform: scale(1); opacity: 1 } }
  @media (prefers-reduced-motion: reduce) { .sy-dialog { animation: none; } }
  .sy-code-input { width: 130px; letter-spacing: 0.12em; text-transform: uppercase; }
  .sy-preview {
    margin: 0; padding: var(--sp-3) var(--sp-4) var(--sp-3) calc(var(--sp-4) + 1em);
    display: grid; gap: 4px; font-size: var(--text-sm); color: var(--text-secondary);
    background: var(--bg-surface); border: 2px solid var(--edge-dim); border-radius: var(--radius-md);
  }
  .sy-preview b { color: var(--text-primary); font-weight: 600; }
  .sy-meta { font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); margin-left: 6px; }
  .sy-spin { display: inline-flex; animation: sy-spin 0.9s linear infinite; }
  @keyframes sy-spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .sy-spin { animation: none; } }
</style>
