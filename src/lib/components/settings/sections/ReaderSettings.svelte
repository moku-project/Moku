<script lang="ts">
  import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
  import type { Settings, FitMode } from '#lib/types/settings.ts'
  import { t, type MessageKey } from '#lib/i18n/index.svelte.ts'
  import { TAP_ZONE_LAYOUT_OPTIONS } from '#lib/components/media/manga/lib/tapZones.ts'
  import SettingSelect, { translatedOptions } from '#lib/components/settings/SettingSelect.svelte'

  const PAGE_STYLE_OPTIONS: [Settings['pageStyle'], MessageKey][] = [['auto','settings.reader.pageAuto'],['paged','settings.reader.pagePaged'],['strip','settings.reader.pageStrip']]
  const TRANSITION_OPTIONS: [Settings['transition'], MessageKey][] = [['none','common.none'],['fade','settings.reader.transitionFade'],['slide','settings.reader.transitionSlide'],['flip','settings.reader.transitionTurn']]
  const READING_DIR_OPTIONS: [Settings['readingDirection'], MessageKey][] = [['ltr','settings.reader.dirLtr'],['rtl','settings.reader.dirRtl']]
  const BAR_POS_OPTIONS: [NonNullable<Settings['barPosition']>, MessageKey][] = [['top','settings.reader.barTop'],['left','settings.reader.barLeft'],['right','settings.reader.barRight']]
  const FIT_MODE_OPTIONS: [FitMode, MessageKey][] = [['width','settings.reader.fitWidth'],['height','settings.reader.fitHeight'],['screen','settings.reader.fitScreen'],['original','settings.reader.fitOriginal']]
</script>

<div class="s-panel">

  <div class="s-section">
    <p class="s-section-title">{t('settings.reader.pageLayoutTitle')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.reader.defaultLayout')}</span><span class="s-desc">{t('settings.reader.defaultLayoutDesc')}</span></div>
        <SettingSelect value={settingsState.settings.pageStyle} options={translatedOptions(PAGE_STYLE_OPTIONS)} onchange={(v) => updateSettings({ pageStyle: v })} />
      </div>
      {#if settingsState.settings.pageStyle === 'paged'}
        <label class="s-row">
          <div class="s-row-info"><span class="s-label">{t('settings.reader.doublePage')}</span><span class="s-desc">{t('settings.reader.doublePageDesc')}</span></div>
          <button role="switch" aria-checked={settingsState.settings.doublePage} aria-label={t('settings.reader.doublePage')} class="s-toggle" class:on={settingsState.settings.doublePage} onclick={() => updateSettings({ doublePage: !settingsState.settings.doublePage })}><span class="s-toggle-thumb"></span></button>
        </label>
      {/if}
      {#if settingsState.settings.pageStyle === 'auto' || (settingsState.settings.pageStyle === 'paged' && settingsState.settings.doublePage)}
        <label class="s-row">
          <div class="s-row-info"><span class="s-label">{t('settings.reader.singleCoverPage')}</span><span class="s-desc">{t('settings.reader.singleCoverPageDesc')}</span></div>
          <button role="switch" aria-checked={settingsState.settings.offsetDoubleSpreads} aria-label={t('settings.reader.singleCoverPage')} class="s-toggle" class:on={settingsState.settings.offsetDoubleSpreads} onclick={() => updateSettings({ offsetDoubleSpreads: !settingsState.settings.offsetDoubleSpreads })}><span class="s-toggle-thumb"></span></button>
        </label>
      {/if}
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.reader.transition')}</span><span class="s-desc">{t('settings.reader.transitionDesc')}</span></div>
        <SettingSelect value={settingsState.settings.transition ?? 'none'} options={translatedOptions(TRANSITION_OPTIONS)} onchange={(v) => updateSettings({ transition: v })} />
      </div>
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.reader.readingDir')}</span><span class="s-desc">{t('settings.reader.readingDirDesc')}</span></div>
        <SettingSelect value={settingsState.settings.readingDirection} options={translatedOptions(READING_DIR_OPTIONS)} onchange={(v) => updateSettings({ readingDirection: v })} />
      </div>
      <label class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.reader.pageGap')}</span><span class="s-desc">{t('settings.reader.pageGapDesc')}</span></div>
        <button role="switch" aria-checked={settingsState.settings.pageGap} aria-label={t('settings.reader.pageGap')} class="s-toggle" class:on={settingsState.settings.pageGap} onclick={() => updateSettings({ pageGap: !settingsState.settings.pageGap })}><span class="s-toggle-thumb"></span></button>
      </label>
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.reader.barsTitle')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.reader.barPos')}</span><span class="s-desc">{t('settings.reader.barPosDesc')}</span></div>
        <SettingSelect value={settingsState.settings.barPosition ?? 'top'} options={translatedOptions(BAR_POS_OPTIONS)} onchange={(v) => updateSettings({ barPosition: v })} />
      </div>
      <label class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.reader.tapToggle')}</span><span class="s-desc">{t('settings.reader.tapToggleDesc')}</span></div>
        <button role="switch" aria-checked={settingsState.settings.tapToToggleBar ?? false} aria-label={t('settings.reader.tapToggle')} class="s-toggle" class:on={settingsState.settings.tapToToggleBar ?? false} onclick={() => updateSettings({ tapToToggleBar: !(settingsState.settings.tapToToggleBar ?? false) })}><span class="s-toggle-thumb"></span></button>
      </label>
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.reader.tapZones')}</span><span class="s-desc">{t('settings.reader.tapZonesDesc')}</span></div>
        <SettingSelect value={settingsState.settings.tapZoneLayout ?? 'default'} options={translatedOptions(TAP_ZONE_LAYOUT_OPTIONS)} onchange={(v) => updateSettings({ tapZoneLayout: v })} />
      </div>
      <label class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.reader.containerized')}</span><span class="s-desc">{t('settings.reader.containerizedDesc')}</span></div>
        <button role="switch" aria-checked={settingsState.settings.readerContainerized ?? false} aria-label={t('settings.reader.containerizedAria')} class="s-toggle" class:on={settingsState.settings.readerContainerized ?? false} onclick={() => updateSettings({ readerContainerized: !(settingsState.settings.readerContainerized ?? false) })}><span class="s-toggle-thumb"></span></button>
      </label>
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.reader.fitTitle')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.reader.fitMode')}</span><span class="s-desc">{t('settings.reader.fitModeDesc')}</span></div>
        <SettingSelect value={settingsState.settings.fitMode ?? 'width'} options={translatedOptions(FIT_MODE_OPTIONS)} onchange={(v) => updateSettings({ fitMode: v })} />
      </div>
      <label class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.reader.contrast')}</span><span class="s-desc">{t('settings.reader.contrastDesc')}</span></div>
        <button role="switch" aria-checked={settingsState.settings.optimizeContrast} aria-label={t('settings.reader.contrast')} class="s-toggle" class:on={settingsState.settings.optimizeContrast} onclick={() => updateSettings({ optimizeContrast: !settingsState.settings.optimizeContrast })}><span class="s-toggle-thumb"></span></button>
      </label>
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.reader.behaviourTitle')}</p>
    <div class="s-section-body">
      <label class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.reader.autoMarkRead')}</span><span class="s-desc">{t('settings.reader.autoMarkReadDesc')}</span></div>
        <button role="switch" aria-checked={settingsState.settings.autoMarkRead} aria-label={t('settings.reader.autoMarkReadAria')} class="s-toggle" class:on={settingsState.settings.autoMarkRead} onclick={() => updateSettings({ autoMarkRead: !settingsState.settings.autoMarkRead })}><span class="s-toggle-thumb"></span></button>
      </label>
      <label class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.reader.autoNext')}</span><span class="s-desc">{t('settings.reader.autoNextDesc')}</span></div>
        <button role="switch" aria-checked={settingsState.settings.autoNextChapter ?? false} aria-label={t('settings.reader.autoNext')} class="s-toggle" class:on={settingsState.settings.autoNextChapter} onclick={() => updateSettings({ autoNextChapter: !(settingsState.settings.autoNextChapter ?? false) })}><span class="s-toggle-thumb"></span></button>
      </label>
      {#if !(settingsState.settings.autoNextChapter ?? false)}
        <label class="s-row">
          <div class="s-row-info"><span class="s-label">{t('settings.reader.markOnSkip')}</span><span class="s-desc">{t('settings.reader.markOnSkipDesc')}</span></div>
          <button role="switch" aria-checked={settingsState.settings.markReadOnNext ?? true} aria-label={t('settings.reader.markOnSkip')} class="s-toggle" class:on={settingsState.settings.markReadOnNext ?? true} onclick={() => updateSettings({ markReadOnNext: !(settingsState.settings.markReadOnNext ?? true) })}><span class="s-toggle-thumb"></span></button>
        </label>
      {/if}
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.reader.preload')}</span><span class="s-desc">{t('settings.reader.preloadDesc')}</span></div>
        <div class="s-stepper">
          <button class="s-step-btn" onclick={() => updateSettings({ preloadPages: Math.max(0, settingsState.settings.preloadPages - 1) })} disabled={settingsState.settings.preloadPages <= 0}>−</button>
          <span class="s-step-val">{settingsState.settings.preloadPages}</span>
          <button class="s-step-btn" onclick={() => updateSettings({ preloadPages: Math.min(10, settingsState.settings.preloadPages + 1) })} disabled={settingsState.settings.preloadPages >= 10}>+</button>
        </div>
      </div>
    </div>
  </div>

</div>