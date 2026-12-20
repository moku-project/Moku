<script lang="ts">
  import { onDestroy, untrack } from 'svelte'
  import { getCurrentWindow } from '@tauri-apps/api/window'
  import { platform } from '@tauri-apps/plugin-os'
  import { chromeState } from '#lib/state/chrome.svelte.ts'
  import { readerState } from '#lib/state/mangaReader.svelte.ts'
  import { mediaViewState } from '#lib/state/mediaView.svelte.ts'
  import { closePrompt, requestClose } from '#lib/state/quit.svelte.ts'
  import { t } from '#lib/i18n/index.svelte.ts'

  interface Props {
    forceOverlay?: boolean
  }

  let { forceOverlay = false }: Props = $props()

  const win   = getCurrentWindow()
  const os    = platform()
  const isMac = os === 'macos'

  let revealed = $state(false)
  let hideTimer: ReturnType<typeof setTimeout> | null = null

  const isFullscreen = $derived(chromeState.fullscreen)
  const overlay = $derived(forceOverlay || isFullscreen)

  onDestroy(() => {
    if (hideTimer) clearTimeout(hideTimer)
    chromeState.titlebarRevealed = false
    document.documentElement.style.setProperty('--titlebar-slide', '0px')
  })

  function reveal() {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null }
    revealed = true
    chromeState.titlebarRevealed = true
    readerState.uiVisible = true
    mediaViewState.uiVisible = true
  }

  function scheduleHide() {
    if (closePrompt.open) return
    if (hideTimer) clearTimeout(hideTimer)
    hideTimer = setTimeout(() => {
      revealed = false
      chromeState.titlebarRevealed = false
      hideTimer = null
    }, 280)
  }

  $effect(() => {
    const slide = overlay && revealed ? 'var(--titlebar-height)' : '0px'
    document.documentElement.style.setProperty('--titlebar-slide', slide)
  })

  $effect(() => {
    if (!overlay) {
      revealed = false
      chromeState.titlebarRevealed = false
    }
  })

  $effect(() => { if (closePrompt.open) untrack(reveal) })
</script>

<div class="wrap" class:overlay>
  {#if overlay}
    <div class="hit" aria-hidden="true" onmouseenter={reveal} onmouseleave={scheduleHide}></div>
  {/if}
  <div
    class="bar"
    class:overlay-bar={overlay}
    role="banner"
    class:revealed={overlay && revealed}
    data-tauri-drag-region
    onmouseenter={overlay ? reveal : undefined}
    onmouseleave={overlay ? scheduleHide : undefined}
  >
    {#if isMac}<div class="mac-spacer"></div>{/if}
    <span class="title" data-tauri-drag-region>Moku</span>
    {#if !isMac}
      <div class="controls">
        <button onclick={() => win.minimize()} title={t('chrome.titleBar.minimize')} aria-label={t('chrome.titleBar.minimize')}>
          <svg width="10" height="1" viewBox="0 0 10 1"><line x1="0" y1="0.5" x2="10" y2="0.5" stroke="currentColor" stroke-width="1.5" /></svg>
        </button>
        <button onclick={() => overlay && isFullscreen ? win.setFullscreen(false) : win.toggleMaximize()}
          title={overlay && isFullscreen ? t('chrome.titleBar.exitFullscreen') : t('chrome.titleBar.maximize')}
          aria-label={overlay && isFullscreen ? t('chrome.titleBar.exitFullscreen') : t('chrome.titleBar.maximize')}>
          {#if overlay && isFullscreen}
            <svg width="10" height="10" viewBox="0 0 10 10">
              <polyline points="1,4 1,1 4,1" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
              <polyline points="6,1 9,1 9,4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
              <polyline points="9,6 9,9 6,9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
              <polyline points="4,9 1,9 1,6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          {:else}
            <svg width="9" height="9" viewBox="0 0 9 9"><rect x="0.75" y="0.75" width="7.5" height="7.5" rx="1" fill="none" stroke="currentColor" stroke-width="1.5" /></svg>
          {/if}
        </button>
        <button class="close" onclick={requestClose} title={t('common.close')} aria-label={t('common.close')}>
          <svg width="10" height="10" viewBox="0 0 10 10">
            <line x1="1" y1="1" x2="9" y2="9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
            <line x1="9" y1="1" x2="1" y2="9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
          </svg>
        </button>
      </div>
    {/if}
  </div>
</div>

<style>
  .wrap { flex-shrink: 0; }
  .wrap.overlay {
    position: fixed;
    top: 0; left: 0; right: 0;
    z-index: var(--z-chrome);
    height: var(--titlebar-height);
    pointer-events: none;
  }

  .hit {
    position: absolute;
    top: 0; right: 0;
    width: 150px;
    height: 14px;
    pointer-events: auto;
  }

  .bar {
    display: flex; align-items: center; justify-content: space-between;
    height: var(--titlebar-height);
    padding: 0 6px 0 var(--sp-4);
    background: transparent;
    flex-shrink: 0;
    user-select: none;
    -webkit-app-region: drag;
  }
  .bar.overlay-bar {
    pointer-events: none;
    background: var(--frost-bg);
    border-bottom: 1px solid var(--frost-border);
    backdrop-filter: var(--frost-blur);
    -webkit-backdrop-filter: var(--frost-blur);
    transform: translateY(-100%);
    transition: transform 0.2s ease;
  }
  .bar.overlay-bar.revealed {
    pointer-events: auto;
    transform: translateY(0);
  }

  .mac-spacer { width: 70px; flex-shrink: 0; -webkit-app-region: drag; }
  .title { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wider); text-transform: uppercase; opacity: 0.5; -webkit-app-region: drag; }
  .controls { display: flex; align-items: center; gap: 2px; -webkit-app-region: no-drag; }

  .controls button {
    display: flex; align-items: center; justify-content: center;
    width: 28px; height: 28px; border-radius: var(--radius-sm);
    color: var(--text-faint);
    transition: color var(--t-base), background var(--t-base);
    -webkit-app-region: no-drag;
  }
  .controls button:hover { color: var(--text-muted); background: rgba(255,255,255,0.06); }
  .controls .close:hover { color: #fff; background: #c0392b; }
</style>
