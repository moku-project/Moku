<script lang="ts">
  import { onMount } from 'svelte'
  import { ArrowCounterClockwise, Warning } from 'phosphor-svelte'
  import { automationState, loadAutomation, saveAutomation, resetMediaAutomation, hasOverrides } from '#lib/state/automation.svelte.ts'
  import type { AutomationSettingsInput, RefreshInterval } from '#lib/server-adapters/types.ts'
  import { t, type MessageKey } from '#lib/i18n/index.svelte.ts'
  import { dateTime } from '#lib/core/util.ts'
  import SettingToggle from '#lib/components/settings/SettingToggle.svelte'

  const DOWNLOAD_AHEAD_OPTIONS: { value: number; label?: MessageKey }[] = [{ value: 0, label: 'common.off' },{ value: 2 },{ value: 5 },{ value: 10 }]
  const MAX_KEEP_OPTIONS:       { value: number; label?: MessageKey }[] = [{ value: 0, label: 'common.off' },{ value: 5 },{ value: 10 },{ value: 25 }]
  const DELETE_DELAY_OPTIONS:   { value: number; label: MessageKey }[] = [{ value: 0, label: 'settings.automation.delayNow' },{ value: 24, label: 'settings.automation.delayDay' },{ value: 168, label: 'settings.automation.delayWeek' }]
  const REFRESH_INTERVAL_OPTIONS: { value: RefreshInterval; label: MessageKey }[] = [{ value: 'DAILY', label: 'settings.automation.intervalDaily' },{ value: 'WEEKLY', label: 'settings.automation.intervalWeekly' },{ value: 'MANUAL', label: 'settings.automation.intervalManual' }]

  const s = $derived(automationState.settings)

  function set(patch: AutomationSettingsInput) { void saveAutomation(patch) }

  const customCount = $derived(Object.keys(automationState.overrides).filter(hasOverrides).length)

  const lastUpdated = $derived(
    s?.lastLibraryUpdateAt ? dateTime(s.lastLibraryUpdateAt) : t('common.never'),
  )

  let confirmReset = $state(false)

  async function resetAllCustoms() {
    if (!confirmReset) { confirmReset = true; return }
    confirmReset = false
    await resetMediaAutomation()
  }

  onMount(() => { void loadAutomation() })
</script>

<div class="s-panel">
  {#if automationState.error && !s}
    <div class="s-banner s-banner-error">{t('settings.automation.loadError', { error: automationState.error })}</div>
  {:else if !s}
    <p class="s-empty">{t('common.loading')}</p>
  {:else}

  <div class="s-section">
    <p class="s-section-title">{t('settings.automation.libraryUpdatesTitle')}</p>
    <div class="s-section-body">
      <SettingToggle label={t('settings.automation.updateOnOpen')} desc={t('settings.automation.lastUpdate', { date: lastUpdated })} checked={s.updateOnOpen} onchange={(v) => set({ updateOnOpen: v })} />
      <div class="s-row chip-row">
        <span class="s-label">{t('settings.automation.refreshInterval')}</span>
        <div class="chip-group">
          {#each REFRESH_INTERVAL_OPTIONS as opt}
            <button class="s-preset" class:active={s.refreshInterval === opt.value} onclick={() => set({ refreshInterval: opt.value })}>{t(opt.label)}</button>
          {/each}
        </div>
      </div>
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.automation.behaviourTitle')}</p>
    <div class="s-section-body">
      <SettingToggle label={t('settings.automation.enable')} checked={s.enabled} onchange={(v) => set({ enabled: v })} />
      <SettingToggle label={t('settings.automation.enforceGlobal')} checked={s.enforceGlobal} onchange={(v) => set({ enforceGlobal: v })} />
    </div>
  </div>

  <div class="s-section" class:disabled={!s.enabled}>
    <p class="s-section-title">{t('settings.automation.globalTitle')}</p>
    <div class="s-section-body">
      <p class="sub-head">{t('settings.automation.downloadsHead')}</p>
      <SettingToggle label={t('settings.automation.autoDownload')} checked={s.autoDownload} onchange={(v) => set({ autoDownload: v })} />
      <div class="s-row chip-row">
        <span class="s-label">{t('settings.automation.downloadAhead')}</span>
        <div class="chip-group">
          {#each DOWNLOAD_AHEAD_OPTIONS as opt}
            <button class="s-preset" class:active={s.downloadAhead === opt.value} onclick={() => set({ downloadAhead: opt.value })}>{opt.label ? t(opt.label) : String(opt.value)}</button>
          {/each}
        </div>
      </div>
      <div class="s-row chip-row">
        <span class="s-label">{t('settings.automation.maxKeep')}</span>
        <div class="chip-group">
          {#each MAX_KEEP_OPTIONS as opt}
            <button class="s-preset" class:active={s.maxKeepChapters === opt.value} onclick={() => set({ maxKeepChapters: opt.value })}>{opt.label ? t(opt.label) : String(opt.value)}</button>
          {/each}
        </div>
      </div>
      <p class="sub-head sub-head-rule">{t('settings.automation.onReadHead')}</p>
      <SettingToggle label={t('settings.automation.deleteOnRead')} checked={s.deleteOnRead} onchange={(v) => set({ deleteOnRead: v })} />
      {#if s.deleteOnRead}
        <div class="s-row chip-row s-sub-row">
          <span class="s-label">{t('settings.automation.deleteDelay')}</span>
          <div class="chip-group">
            {#each DELETE_DELAY_OPTIONS as opt}
              <button class="s-preset" class:active={s.deleteDelayHours === opt.value} onclick={() => set({ deleteDelayHours: opt.value })}>{t(opt.label)}</button>
            {/each}
          </div>
        </div>
      {/if}
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.automation.overridesTitle')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.automation.customSeries')} <span class="s-pill" class:on={customCount > 0}>{customCount}</span></span></div>
        {#if confirmReset}
          <div class="s-btn-row">
            <button class="s-btn s-btn-danger" onclick={resetAllCustoms}><Warning size={11} weight="fill" /> {t('settings.automation.confirmReset')}</button>
            <button class="s-btn" onclick={() => confirmReset = false}>{t('common.cancel')}</button>
          </div>
        {:else}
          <button class="s-btn" disabled={customCount === 0} onclick={resetAllCustoms}><ArrowCounterClockwise size={11} /> {t('common.reset')}</button>
        {/if}
      </div>
    </div>
  </div>

  {/if}
</div>

<style>
  .sub-head { font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-widest); text-transform: uppercase; color: var(--text-faint); margin: 0; padding: var(--sp-2) var(--sp-4) 0; }
  .sub-head-rule { border-top: 1px solid var(--border-dim); padding-top: var(--sp-3); margin-top: var(--sp-1); }
  .chip-row { padding-top: 8px; padding-bottom: 8px; }
  .chip-group { display: flex; flex-direction: row; gap: 4px; flex-shrink: 0; flex-wrap: wrap; justify-content: flex-end; }
  .s-section.disabled .s-section-body { opacity: 0.55; }
</style>