<script lang="ts">
  import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
  import { historyState } from '#lib/state/history.svelte.ts'
  import { homeState } from '#lib/state/home.svelte.ts'
  import type { Settings } from '#lib/types/settings.ts'
  import type { Action } from 'svelte/action'
  import { t, type MessageKey } from '#lib/i18n/index.svelte.ts'
  import { CARD_SIZE_DEFAULT, CARD_SIZE_MAX, CARD_SIZE_MIN, CARD_SIZE_PRESETS, clampCardSize } from '#lib/core/grid/cardSize.ts'

  interface Props {
    selectOpen:      string | null
    closingSelect?:  string | null
    toggleSelect:    (id: string) => void
    registerTrigger: (id: string, el: HTMLElement) => void
    getTrigger:      (id: string) => HTMLElement | undefined
    selectPortal:    Action<HTMLElement, HTMLElement | undefined>
    anims:           boolean
  }
  let { selectOpen, closingSelect, toggleSelect, registerTrigger, getTrigger, selectPortal, anims }: Props = $props()

  let triggerSortDir = $state<HTMLButtonElement>(null!)
  let triggerBadgeStyle = $state<HTMLButtonElement>(null!)
  let triggerPeekStyle = $state<HTMLButtonElement>(null!)

  // Badges and the preview panel offer the same two looks.
  const BADGE_STYLES: [Settings['mediaBadgeStyle'], MessageKey][] = [['glass', 'settings.library.badgeGlass'], ['themed', 'settings.library.badgeThemed']]
  const badgeStyle = $derived(settingsState.settings.mediaBadgeStyle ?? 'glass')
  const peekStyle  = $derived(settingsState.settings.mediaPeekStyle ?? 'themed')

  const PEEK_MIN = 500, PEEK_MAX = 5000, PEEK_STEP = 500
  const peekDelay = $derived(settingsState.settings.mediaPeekDelay ?? 1500)

  const SORT_DIR_OPTIONS: [string, MessageKey][] = [['desc','settings.library.sortNewest'],['asc','settings.library.sortOldest']]

  function sortDirLabel(value: string): string {
    const key = SORT_DIR_OPTIONS.find(([v]) => v === value)?.[1]
    return key ? t(key) : ''
  }

  $effect(() => { if (triggerSortDir) registerTrigger('sort-dir', triggerSortDir) })
  $effect(() => { if (triggerBadgeStyle) registerTrigger('badge-style', triggerBadgeStyle) })
  $effect(() => { if (triggerPeekStyle) registerTrigger('peek-style', triggerPeekStyle) })

  function clearHistory() {
    historyState.clearHistory()
  }
  const cardSize = $derived(clampCardSize(settingsState.settings.cardSize))
</script>

<div class="s-panel">

  <div class="s-section">
    <p class="s-section-title">{t('settings.library.displayTitle')}</p>
    <div class="s-section-body">
      <div class="s-row-info" style="padding:var(--sp-3) var(--sp-4) 0">
        <span class="s-label">{t('settings.library.cardSize')}</span>
        <span class="s-desc">{t('settings.library.cardSizeDesc')}</span>
      </div>
      <div class="s-slider-row">
        <input type="range" min={CARD_SIZE_MIN} max={CARD_SIZE_MAX} step={5} value={cardSize} aria-label={t('settings.library.cardSize')}
          oninput={(e) => updateSettings({ cardSize: Number(e.currentTarget.value) })} class="s-slider" />
        <input type="number" min={CARD_SIZE_MIN} max={CARD_SIZE_MAX} step={1} class="s-slider-val" value={cardSize} aria-label={t('settings.library.cardSize')}
          oninput={(e) => { const n = parseInt(e.currentTarget.value, 10); if (n >= CARD_SIZE_MIN && n <= CARD_SIZE_MAX) updateSettings({ cardSize: n }) }}
          onblur={(e) => { const n = clampCardSize(parseInt(e.currentTarget.value, 10)); updateSettings({ cardSize: n }); e.currentTarget.value = String(n) }} />
        <span class="s-slider-unit">{t('settings.library.cardSizeUnit')}</span>
        <button class="s-btn-icon" onclick={() => updateSettings({ cardSize: CARD_SIZE_DEFAULT })} disabled={cardSize === CARD_SIZE_DEFAULT} title={t('settings.library.cardSizeReset')}>↺</button>
      </div>
      <div class="s-presets">
        {#each CARD_SIZE_PRESETS as p}
          <button class="s-preset" class:active={cardSize === p.size} onclick={() => updateSettings({ cardSize: p.size })}>{t(p.label)}</button>
        {/each}
      </div>
      <label class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.library.statsAlways')}</span><span class="s-desc">{t('settings.library.statsAlwaysDesc')}</span></div>
        <button role="switch" aria-checked={settingsState.settings.libraryStatsAlways ?? false} aria-label={t('settings.library.statsAlways')} class="s-toggle" class:on={settingsState.settings.libraryStatsAlways ?? false} onclick={() => updateSettings({ libraryStatsAlways: !(settingsState.settings.libraryStatsAlways ?? false) })}><span class="s-toggle-thumb"></span></button>
      </label>
      <label class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.library.cropCovers')}</span><span class="s-desc">{t('settings.library.cropCoversDesc')}</span></div>
        <button role="switch" aria-checked={settingsState.settings.libraryCropCovers} aria-label={t('settings.library.cropCovers')} class="s-toggle" class:on={settingsState.settings.libraryCropCovers} onclick={() => updateSettings({ libraryCropCovers: !settingsState.settings.libraryCropCovers })}><span class="s-toggle-thumb"></span></button>
      </label>
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.library.badgeStyle')}</span><span class="s-desc">{t('settings.library.badgeStyleDesc')}</span></div>
        <div class="s-select">
          <button bind:this={triggerBadgeStyle} class="s-select-btn" onclick={() => toggleSelect('badge-style')}>
            <span>{t(BADGE_STYLES.find(([v]) => v === badgeStyle)?.[1] ?? 'settings.library.badgeGlass')}</span>
            <svg class="s-select-caret" class:open={selectOpen === 'badge-style'} width="10" height="6" viewBox="0 0 10 6"><path d="M0 0l5 6 5-6" fill="currentColor"/></svg>
          </button>
          {#if selectOpen === 'badge-style' || closingSelect === 'badge-style'}
            <div use:selectPortal={getTrigger('badge-style')} class="s-select-menu" class:anims class:closing={closingSelect === 'badge-style'}>
              {#each BADGE_STYLES as [v, l]}
                <button class="s-select-option" class:active={badgeStyle === v} onclick={() => { updateSettings({ mediaBadgeStyle: v }); toggleSelect('badge-style') }}>{t(l)}</button>
              {/each}
            </div>
          {/if}
        </div>
      </div>
      <label class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.library.hoverActions')}</span><span class="s-desc">{t('settings.library.hoverActionsDesc')}</span></div>
        <button role="switch" aria-checked={settingsState.settings.mediaHoverActions ?? true} aria-label={t('settings.library.hoverActions')} class="s-toggle" class:on={settingsState.settings.mediaHoverActions ?? true} onclick={() => updateSettings({ mediaHoverActions: !(settingsState.settings.mediaHoverActions ?? true) })}><span class="s-toggle-thumb"></span></button>
      </label>
      <label class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.library.peekOnHover')}</span><span class="s-desc">{t('settings.library.peekOnHoverDesc')}</span></div>
        <button role="switch" aria-checked={settingsState.settings.mediaPeekOnHover ?? true} aria-label={t('settings.library.peekOnHover')} class="s-toggle" class:on={settingsState.settings.mediaPeekOnHover ?? true} onclick={() => updateSettings({ mediaPeekOnHover: !(settingsState.settings.mediaPeekOnHover ?? true) })}><span class="s-toggle-thumb"></span></button>
      </label>
      {#if settingsState.settings.mediaPeekOnHover ?? true}
        <div class="s-row">
          <div class="s-row-info"><span class="s-label">{t('settings.library.peekStyle')}</span><span class="s-desc">{t('settings.library.peekStyleDesc')}</span></div>
          <div class="s-select">
            <button bind:this={triggerPeekStyle} class="s-select-btn" onclick={() => toggleSelect('peek-style')}>
              <span>{t(BADGE_STYLES.find(([v]) => v === peekStyle)?.[1] ?? 'settings.library.badgeThemed')}</span>
              <svg class="s-select-caret" class:open={selectOpen === 'peek-style'} width="10" height="6" viewBox="0 0 10 6"><path d="M0 0l5 6 5-6" fill="currentColor"/></svg>
            </button>
            {#if selectOpen === 'peek-style' || closingSelect === 'peek-style'}
              <div use:selectPortal={getTrigger('peek-style')} class="s-select-menu" class:anims class:closing={closingSelect === 'peek-style'}>
                {#each BADGE_STYLES as [v, l]}
                  <button class="s-select-option" class:active={peekStyle === v} onclick={() => { updateSettings({ mediaPeekStyle: v }); toggleSelect('peek-style') }}>{t(l)}</button>
                {/each}
              </div>
            {/if}
          </div>
        </div>
        <div class="s-row">
          <div class="s-row-info"><span class="s-label">{t('settings.library.peekDelay')}</span><span class="s-desc">{t('settings.library.peekDelayDesc')}</span></div>
          <div class="s-stepper">
            <button class="s-step-btn" onclick={() => updateSettings({ mediaPeekDelay: Math.max(PEEK_MIN, peekDelay - PEEK_STEP) })} disabled={peekDelay <= PEEK_MIN}>−</button>
            <span class="s-step-val">{t('settings.library.peekDelayValue', { seconds: peekDelay / 1000 })}</span>
            <button class="s-step-btn" onclick={() => updateSettings({ mediaPeekDelay: Math.min(PEEK_MAX, peekDelay + PEEK_STEP) })} disabled={peekDelay >= PEEK_MAX}>+</button>
          </div>
        </div>
      {/if}
      <label class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.library.showAllSaved')}</span><span class="s-desc">{t('settings.library.showAllSavedDesc')}</span></div>
        <button role="switch" aria-checked={settingsState.settings.libraryShowAllInSaved ?? true} aria-label={t('settings.library.showAllSavedAria')} class="s-toggle" class:on={settingsState.settings.libraryShowAllInSaved ?? true} onclick={() => updateSettings({ libraryShowAllInSaved: !(settingsState.settings.libraryShowAllInSaved ?? true) })}><span class="s-toggle-thumb"></span></button>
      </label>
      {#if settingsState.settings.libraryShowAllInSaved ?? true}
        <label class="s-row">
          <div class="s-row-info"><span class="s-label">{t('settings.library.hideCompleted')}</span><span class="s-desc">{t('settings.library.hideCompletedDesc')}</span></div>
          <button role="switch" aria-checked={settingsState.settings.libraryHideCompletedInSaved ?? false} aria-label={t('settings.library.hideCompletedAria')} class="s-toggle" class:on={settingsState.settings.libraryHideCompletedInSaved ?? false} onclick={() => updateSettings({ libraryHideCompletedInSaved: !(settingsState.settings.libraryHideCompletedInSaved ?? false) })}><span class="s-toggle-thumb"></span></button>
        </label>
      {/if}
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.library.chaptersTitle')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.library.sortDir')}</span><span class="s-desc">{t('settings.library.sortDirDesc')}</span></div>
        <div class="s-select">
          <button bind:this={triggerSortDir} class="s-select-btn" onclick={() => toggleSelect('sort-dir')}>
            <span>{sortDirLabel(settingsState.settings.chapterSortDir)}</span>
            <svg class="s-select-caret" class:open={selectOpen === 'sort-dir'} width="10" height="6" viewBox="0 0 10 6"><path d="M0 0l5 6 5-6" fill="currentColor"/></svg>
          </button>
          {#if selectOpen === 'sort-dir' || closingSelect === 'sort-dir'}
            <div use:selectPortal={getTrigger('sort-dir')} class="s-select-menu" class:anims class:closing={closingSelect === 'sort-dir'}>
              {#each SORT_DIR_OPTIONS as [v, l]}
                <button class="s-select-option" class:active={settingsState.settings.chapterSortDir === v} onclick={() => { updateSettings({ chapterSortDir: v as Settings['chapterSortDir'] }); toggleSelect('sort-dir') }}>{t(l)}</button>
              {/each}
            </div>
          {/if}
        </div>
      </div>
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.library.seriesTitle')}</p>
    <div class="s-section-body">
      <label class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.library.autoLink')}</span><span class="s-desc">{t('settings.library.autoLinkDesc')}</span></div>
        <button role="switch" aria-checked={settingsState.settings.autoLinkOnOpen ?? false} aria-label={t('settings.library.autoLink')} class="s-toggle" class:on={settingsState.settings.autoLinkOnOpen ?? false} onclick={() => updateSettings({ autoLinkOnOpen: !(settingsState.settings.autoLinkOnOpen ?? false) })}><span class="s-toggle-thumb"></span></button>
      </label>
    </div>
  </div>

  <div class="s-section">
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.library.history')}</span><span class="s-desc">{t('settings.library.historyDesc', { count: historyState.sessions.length })}</span></div>
        <button class="s-btn s-btn-danger" onclick={clearHistory} disabled={!historyState.sessions.length}>{t('common.clear')}</button>
      </div>
    </div>
  </div>

</div>