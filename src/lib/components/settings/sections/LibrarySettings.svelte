<script lang="ts">
  import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
  import { historyState } from '#lib/state/history.svelte.ts'
  import { homeState } from '#lib/state/home.svelte.ts'
  import type { Settings, LibraryCardSize } from '#lib/types/settings.ts'
  import { t, type MessageKey } from '#lib/i18n/index.svelte.ts'
  import SettingSelect, { translatedOptions } from '#lib/components/settings/SettingSelect.svelte'
  import SettingToggle from '#lib/components/settings/SettingToggle.svelte'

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
      <SettingToggle label={t('settings.library.statsAlways')} desc={t('settings.library.statsAlwaysDesc')} checked={settingsState.settings.libraryStatsAlways ?? false} onchange={(v) => updateSettings({ libraryStatsAlways: v })} />
      <SettingToggle label={t('settings.library.cropCovers')} desc={t('settings.library.cropCoversDesc')} checked={settingsState.settings.libraryCropCovers} onchange={(v) => updateSettings({ libraryCropCovers: v })} />
      <SettingToggle label={t('settings.library.showAllSaved')} desc={t('settings.library.showAllSavedDesc')} checked={settingsState.settings.libraryShowAllInSaved ?? true} aria={t('settings.library.showAllSavedAria')} onchange={(v) => updateSettings({ libraryShowAllInSaved: v })} />
      {#if settingsState.settings.libraryShowAllInSaved ?? true}
        <SettingToggle label={t('settings.library.hideCompleted')} desc={t('settings.library.hideCompletedDesc')} checked={settingsState.settings.libraryHideCompletedInSaved ?? false} aria={t('settings.library.hideCompletedAria')} onchange={(v) => updateSettings({ libraryHideCompletedInSaved: v })} />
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
      <SettingToggle label={t('settings.library.autoLink')} desc={t('settings.library.autoLinkDesc')} checked={settingsState.settings.autoLinkOnOpen ?? false} onchange={(v) => updateSettings({ autoLinkOnOpen: v })} />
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