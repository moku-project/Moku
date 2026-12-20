<script lang="ts">
  import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
  import { formatRequestStats, requestStats, requestStatsSince, resetRequestStats, type RequestStat } from '#lib/core/requestMetrics.ts'
  import { t } from '#lib/i18n/index.svelte.ts'

  let clearing     = $state(false)
  let cleared      = $state(false)

  function handleClearCache() {
    clearing = true
    caches.keys()
      .then(names => Promise.all(names.map(n => caches.delete(n))))
      .catch(() => {})
      .finally(() => {
        clearing = false
        cleared = true
        setTimeout(() => cleared = false, 2500)
      })
  }

  let stats      = $state<RequestStat[]>(requestStats())
  let statsSince = $state(requestStatsSince())
  let copied     = $state(false)

  $effect(() => {
    const iv = setInterval(() => { stats = requestStats(); statsSince = requestStatsSince() }, 2000)
    return () => clearInterval(iv)
  })

  function fmtMs(ms: number): string {
    return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`
  }

  function copyStats() {
    void navigator.clipboard.writeText(formatRequestStats(stats)).then(() => {
      copied = true
      setTimeout(() => copied = false, 1500)
    })
  }

  function resetStats() {
    resetRequestStats()
    stats = []
    statsSince = requestStatsSince()
  }
</script>

<div class="s-panel">

  <div class="s-section">
    <p class="s-section-title">{t('settings.performance.renderLimitTitle')}</p>
    <div class="s-section-body">
      <div class="s-slider-row">
        <div class="s-row-info">
          <span class="s-label">{t('settings.performance.itemsPerPage')}</span>
          <span class="s-desc">{t('settings.performance.itemsPerPageDesc')}</span>
        </div>
        <div class="s-stepper">
          <button class="s-step-btn"
            onclick={() => updateSettings({ renderLimit: Math.max(12, (settingsState.settings.renderLimit ?? 48) - 12) })}
            disabled={(settingsState.settings.renderLimit ?? 48) <= 12}>−</button>
          <span class="s-step-val">{settingsState.settings.renderLimit ?? 48}</span>
          <button class="s-step-btn"
            onclick={() => updateSettings({ renderLimit: Math.min(200, (settingsState.settings.renderLimit ?? 48) + 12) })}
            disabled={(settingsState.settings.renderLimit ?? 48) >= 200}>+</button>
        </div>
      </div>
      <div class="s-presets">
        {#each [12, 24, 48, 96, 200] as v}
          <button class="s-preset" class:active={(settingsState.settings.renderLimit ?? 48) === v} onclick={() => updateSettings({ renderLimit: v })}>{v}</button>
        {/each}
      </div>
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.performance.renderingTitle')}</p>
    <div class="s-section-body">
      <label class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.performance.gpu')}</span><span class="s-desc">{t('settings.performance.gpuDesc')}</span></div>
        <button role="switch" aria-checked={settingsState.settings.gpuAcceleration} aria-label={t('settings.performance.gpu')}
          class="s-toggle" class:on={settingsState.settings.gpuAcceleration}
          onclick={() => updateSettings({ gpuAcceleration: !settingsState.settings.gpuAcceleration })}>
          <span class="s-toggle-thumb"></span>
        </button>
      </label>
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.performance.idleTitle')}</p>
    <div class="s-section-body">
      <label class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.performance.splashCards')}</span><span class="s-desc">{t('settings.performance.splashCardsDesc')}</span></div>
        <button role="switch" aria-checked={settingsState.settings.splashCards ?? true} aria-label={t('settings.performance.splashCards')}
          class="s-toggle" class:on={settingsState.settings.splashCards ?? true}
          onclick={() => updateSettings({ splashCards: !(settingsState.settings.splashCards ?? true) })}>
          <span class="s-toggle-thumb"></span>
        </button>
      </label>
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.performance.requestsTitle')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info">
          <span class="s-label">{t('settings.performance.requests')}</span>
          <span class="s-desc">{t('settings.performance.requestsDesc', { time: new Date(statsSince).toLocaleTimeString() })}</span>
        </div>
        <div class="s-btn-row">
          <button class="s-btn" onclick={copyStats} disabled={!stats.length}>{copied ? t('common.copied') : t('common.copy')}</button>
          <button class="s-btn" onclick={resetStats} disabled={!stats.length}>{t('common.reset')}</button>
        </div>
      </div>
      {#if stats.length}
        <div class="req-table" role="table">
          <div class="req-row req-head" role="row">
            <span role="columnheader">{t('settings.performance.colRequest')}</span>
            <span role="columnheader">{t('settings.performance.colCalls')}</span>
            <span role="columnheader">{t('settings.performance.colTypical')}</span>
            <span role="columnheader">{t('settings.performance.colSlowest')}</span>
            <span role="columnheader">{t('settings.performance.colFailed')}</span>
          </div>
          {#each stats.slice(0, 15) as s (s.name)}
            <div class="req-row" role="row">
              <span class="req-name" role="cell" title={s.name}>{s.name}</span>
              <span role="cell">{s.calls}</span>
              <span role="cell">{fmtMs(s.medianMs)}</span>
              <span role="cell" class:req-slow={s.maxMs >= 3000}>{fmtMs(s.maxMs)}</span>
              <span role="cell" class:req-failed={s.failures > 0}>{s.failures || ''}</span>
            </div>
          {/each}
        </div>
      {/if}
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.performance.cacheTitle')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.performance.imageCache')}</span><span class="s-desc">{t('settings.performance.imageCacheDesc')}</span></div>
        <button class="s-btn s-btn-danger" onclick={handleClearCache} disabled={clearing}>
          {cleared ? t('settings.performance.cleared') : clearing ? t('settings.performance.clearing') : t('common.clear')}
        </button>
      </div>
    </div>
  </div>

</div>
<style>
  .req-table { display: flex; flex-direction: column; padding: 0 var(--sp-4) var(--sp-3); }
  .req-row { display: grid; grid-template-columns: minmax(0, 1fr) 56px 72px 72px 48px; gap: var(--sp-3); align-items: baseline; padding: 5px 0; border-top: 1px solid var(--border-dim); font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .req-row > span:not(.req-name) { text-align: right; }
  .req-head { border-top: none; color: var(--text-faint); }
  .req-name { color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .req-slow { color: var(--text-primary); }
  .req-failed { color: var(--color-error); }
</style>
