<script lang="ts">
  import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
  import { historyState } from '#lib/state/history.svelte.ts'
  import { homeState } from '#lib/state/home.svelte.ts'
  import type { Settings, LibraryCardSize } from '#lib/types/settings.ts'
  import { t, type MessageKey } from '#lib/i18n/index.svelte.ts'
  import SettingSelect, { translatedOptions } from '#lib/components/settings/SettingSelect.svelte'

  const CARD_SIZE_OPTIONS: [LibraryCardSize, MessageKey][] = [
    ['small', 'settings.library.cardSmall'], ['medium', 'settings.library.cardMedium'],
    ['large', 'settings.library.cardLarge'], ['huge', 'settings.library.cardHuge'],
  ]
  const cardSize = $derived(settingsState.settings.libraryCardSize ?? 'medium')

  const SORT_DIR_OPTIONS: [Settings['chapterSortDir'], MessageKey][] = [['desc','settings.library.sortNewest'],['asc','settings.library.sortOldest']]

  function clearHistory() {
    historyState.clearHistory()
  }
</script>

<div class="s-panel">

  <div class="s-section">
    <p class="s-section-title">{t('settings.library.displayTitle')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.library.cardSize')}</span><span class="s-desc">{t('settings.library.cardSizeDesc')}</span></div>
        <SettingSelect value={cardSize} options={translatedOptions(CARD_SIZE_OPTIONS)} onchange={(v) => updateSettings({ libraryCardSize: v })} />
      </div>
      <label class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.library.statsAlways')}</span><span class="s-desc">{t('settings.library.statsAlwaysDesc')}</span></div>
        <button role="switch" aria-checked={settingsState.settings.libraryStatsAlways ?? false} aria-label={t('settings.library.statsAlways')} class="s-toggle" class:on={settingsState.settings.libraryStatsAlways ?? false} onclick={() => updateSettings({ libraryStatsAlways: !(settingsState.settings.libraryStatsAlways ?? false) })}><span class="s-toggle-thumb"></span></button>
      </label>
      <label class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.library.cropCovers')}</span><span class="s-desc">{t('settings.library.cropCoversDesc')}</span></div>
        <button role="switch" aria-checked={settingsState.settings.libraryCropCovers} aria-label={t('settings.library.cropCovers')} class="s-toggle" class:on={settingsState.settings.libraryCropCovers} onclick={() => updateSettings({ libraryCropCovers: !settingsState.settings.libraryCropCovers })}><span class="s-toggle-thumb"></span></button>
      </label>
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
        <SettingSelect value={settingsState.settings.chapterSortDir} options={translatedOptions(SORT_DIR_OPTIONS)} onchange={(v) => updateSettings({ chapterSortDir: v })} />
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