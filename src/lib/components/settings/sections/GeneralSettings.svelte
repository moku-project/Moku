<script lang="ts">
  import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
  import { UI_ZOOM_MIN, UI_ZOOM_MAX, type Settings } from '#lib/types/settings.ts'
  import { appState } from '#lib/state/app.svelte.ts'
  import SettingSelect, { translatedOptions } from '#lib/components/settings/SettingSelect.svelte'
  import { canonicalLang, displayLang, langBadge, closestLang, KNOWN_LANGS, LANG_ALL } from '#lib/core/lang.ts'
  import { t, setLocale, resolveLocale, localeName, LOCALES, SYSTEM_LOCALE, type MessageKey } from '#lib/i18n/index.svelte.ts'
  import SettingToggle from '#lib/components/settings/SettingToggle.svelte'

  const ZOOM_PRESETS = [50, 75, 90, 100, 110, 125, 150, 175, 200]
  const zoom = $derived(Math.round((settingsState.settings.uiZoom ?? 1) * 100))
  // Applied on release; zooming mid-drag moves the slider under the cursor.
  let zoomDraft = $state<number | null>(null)
  const zoomShown = $derived(zoomDraft ?? zoom)

  function setZoom(pct: number): number {
    const v = Math.max(UI_ZOOM_MIN, Math.min(UI_ZOOM_MAX, Math.round(pct)))
    zoomDraft = null
    updateSettings({ uiZoom: v / 100 })
    return v
  }

  const DEFAULT_VIEW_OPTIONS: [NonNullable<Settings['defaultView']>, MessageKey][] = [
    ['home',       'nav.home'],
    ['library',    'nav.library'],
    ['browse',     'nav.browse'],
    ['downloads',  'nav.downloads'],
    ['recent',     'nav.recent'],
    ['extensions', 'nav.extensions'],
  ]

  const CLOSE_OPTIONS: ['ask' | 'tray' | 'quit', MessageKey][] = [
    ['ask',  'settings.general.closeAsk'],
    ['tray', 'settings.general.closeTray'],
    ['quit', 'settings.general.closeQuit'],
  ]

  const uiLocalePref = $derived(settingsState.settings.uiLocale ?? SYSTEM_LOCALE)

  function uiLocaleLabel(pref: string): string {
    return pref === SYSTEM_LOCALE
      ? t('settings.general.appLanguageSystem', { language: localeName(resolveLocale(SYSTEM_LOCALE)) })
      : localeName(pref)
  }

  function pickUiLocale(pref: string) {
    updateSettings({ uiLocale: pref })
    void setLocale(pref)
  }

  const currentLang = $derived(canonicalLang(settingsState.settings.preferredExtensionLang ?? LANG_ALL))

  let langDraft = $derived(langBadge(currentLang))
  let langHint  = $state<string | null>(null)

  function commitLangDraft() {
    const canon = canonicalLang(langDraft)
    langHint = null

    if (canon === currentLang) { langDraft = langBadge(canon); return }

    updateSettings({ preferredExtensionLang: canon })
    langDraft = langBadge(canon)

    if (canon !== LANG_ALL && !KNOWN_LANGS.includes(canon)) {
      const suggestion = closestLang(canon)
      langHint = suggestion
        ? t('settings.general.langHintSuggest', { code: langBadge(suggestion) })
        : t('settings.general.langHintKept')
    }
  }

</script>

<div class="s-panel">

  <div class="s-section">
    <p class="s-section-title">{t('settings.general.scaleTitle')}</p>
    <div class="s-section-body">
      <p class="s-desc" style="padding:var(--sp-2) var(--sp-4) 0">{t('settings.general.scaleDesc')}</p>
      <div class="s-slider-row">
        <input type="range" min={UI_ZOOM_MIN} max={UI_ZOOM_MAX} step={1} value={zoomShown}
          style:--fill="{(zoomShown - UI_ZOOM_MIN) / (UI_ZOOM_MAX - UI_ZOOM_MIN) * 100}%"
          aria-label={t('settings.general.scaleTitle')}
          oninput={(e) => (zoomDraft = Number(e.currentTarget.value))}
          onchange={(e) => setZoom(Number(e.currentTarget.value))}
          class="s-slider" />
        <input type="number" min={UI_ZOOM_MIN} max={UI_ZOOM_MAX} step={1} class="s-slider-val" value={zoomShown}
          onchange={(e) => { const n = parseInt(e.currentTarget.value, 10); e.currentTarget.value = String(setZoom(isNaN(n) ? zoom : n)) }}
        />
        <span class="s-slider-unit">%</span>
        <button class="s-btn-icon" onclick={() => setZoom(100)} disabled={zoomShown === 100} title={t('settings.general.scaleReset')}>↺</button>
      </div>
      <div class="s-presets">
        {#each ZOOM_PRESETS as v}
          <button class="s-preset" class:active={zoomShown === v} onclick={() => setZoom(v)}>{v}%</button>
        {/each}
      </div>
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.general.serverTitle')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info">
          <span class="s-label">{t('settings.general.serverUrl')}</span>
          <span class="s-desc">{t('settings.general.serverUrlDesc')}</span>
        </div>
        <input class="s-input" value={appState.serverUrl}
          oninput={(e) => updateSettings({ serverUrl: e.currentTarget.value })}
          placeholder="http://localhost:6007" spellcheck="false" />
      </div>

      <SettingToggle label={t('settings.general.serverAutoStart')} desc={t('settings.general.serverAutoStartDesc')} checked={settingsState.settings.serverAutoStart ?? true} onchange={(v) => updateSettings({ serverAutoStart: v })} />

    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.general.startupTitle')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.general.defaultView')}</span><span class="s-desc">{t('settings.general.defaultViewDesc')}</span></div>
        <SettingSelect value={settingsState.settings.defaultView ?? 'home'} options={translatedOptions(DEFAULT_VIEW_OPTIONS)} onchange={(v) => updateSettings({ defaultView: v })} />
      </div>
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.general.windowTitle')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.general.closeAction')}</span><span class="s-desc">{t('settings.general.closeActionDesc')}</span></div>
        <div class="s-seg">
          {#each CLOSE_OPTIONS as [v, l]}
            <button class="s-seg-btn" class:active={(settingsState.settings.closeAction ?? 'ask') === v} onclick={() => updateSettings({ closeAction: v })}>{t(l)}</button>
          {/each}
        </div>
      </div>

    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.general.integrationsTitle')}</p>
    <div class="s-section-body">
      <SettingToggle label={t('settings.general.discordRpc')} desc={t('settings.general.discordRpcDesc')} checked={settingsState.settings.discordRpc} onchange={(v) => updateSettings({ discordRpc: v })} />
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.general.languageTitle')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.general.appLanguage')}</span><span class="s-desc">{t('settings.general.appLanguageDesc')}</span></div>
        <SettingSelect value={uiLocalePref} options={[SYSTEM_LOCALE, ...LOCALES].map(code => ({ value: code, label: uiLocaleLabel(code) }))} onchange={pickUiLocale} />
      </div>

      <div class="s-row">
        <div class="s-row-info">
          <span class="s-label">{t('settings.general.sourceLanguage')}</span>
          <span class="s-desc">
            {t('settings.general.sourceLanguageDesc', { language: displayLang(currentLang) })}
            {#if langHint}<br><span style="color:var(--color-error)">{langHint}</span>{/if}
          </span>
        </div>
        <input class="s-input"
          style="width:88px;text-align:center;text-transform:uppercase"
          value={langDraft}
          oninput={(e) => { langDraft = e.currentTarget.value; langHint = null }}
          onblur={commitLangDraft}
          onkeydown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
          placeholder="ALL" spellcheck="false" />
      </div>
    </div>
  </div>

</div>

<style>
  .s-seg { display: flex; border: 1px solid var(--edge-strong); border-radius: var(--radius-md); overflow: hidden; }
  .s-seg-btn { flex: 1; padding: var(--sp-1) var(--sp-3); font-family: var(--font-ui); font-size: var(--text-sm); color: var(--text-faint); background: transparent; cursor: pointer; transition: background var(--t-base), color var(--t-base); border: none; }
  .s-seg-btn:not(:last-child) { border-right: 1px solid var(--border-strong); }
  .s-seg-btn.active { background: var(--sel-bg); color: var(--sel-fg); }
  .s-seg-btn:not(.active):hover { background: var(--bg-raised); color: var(--text-secondary); }
</style>
