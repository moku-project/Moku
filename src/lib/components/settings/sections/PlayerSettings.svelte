<script lang="ts">
  import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
  import { t } from '#lib/i18n/index.svelte.ts'
  import SettingToggle from '#lib/components/settings/SettingToggle.svelte'
</script>

<div class="s-panel">

  <div class="s-section">
    <p class="s-section-title">{t('settings.player.playbackTitle')}</p>
    <div class="s-section-body">
      <SettingToggle label={t('settings.player.autoplayNext')} desc={t('settings.player.autoplayNextDesc')} checked={settingsState.settings.autoplayNextEpisode ?? true} onchange={(v) => updateSettings({ autoplayNextEpisode: v })} />
      <SettingToggle label={t('settings.player.nethermind')} desc={t('settings.player.nethermindDesc')} checked={settingsState.settings.nethermindMode ?? false} onchange={(v) => updateSettings({ nethermindMode: v })} />
      <SettingToggle label={t('settings.player.tapToggle')} desc={t('settings.player.tapToggleDesc')} checked={settingsState.settings.playerManualChrome ?? false} onchange={(v) => updateSettings({ playerManualChrome: v })} />
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.player.subtitlesTitle')}</p>
    <div class="s-section-body">
      <SettingToggle label={t('settings.player.subsDefault')} desc={t('settings.player.subsDefaultDesc')} checked={settingsState.settings.autoEnableSubtitles ?? true} aria={t('settings.player.subsDefaultAria')} onchange={(v) => updateSettings({ autoEnableSubtitles: v })} />
      <div class="s-row">
        <div class="s-row-info"><span class="s-label">{t('settings.player.subLang')}</span><span class="s-desc">{t('settings.player.subLangDesc')}</span></div>
        <input class="s-input" value={settingsState.settings.preferredSubtitleLang ?? ''}
          oninput={(e) => updateSettings({ preferredSubtitleLang: e.currentTarget.value })}
          placeholder={t('settings.player.subLangAuto')} spellcheck="false" />
      </div>
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.player.experimentalTitle')}</p>
    <div class="s-section-body">
      <SettingToggle label={t('settings.player.upscale')} desc={t('settings.player.upscaleDesc')} checked={settingsState.settings.videoUpscaleExperimental ?? false} onchange={(v) => updateSettings({ videoUpscaleExperimental: v, videoUpscale: 'off' })} />
    </div>
  </div>

  <p class="s-hint">{t('settings.player.hint')}</p>

</div>

<style>
  .s-hint {
    margin: var(--sp-2) 0 0;
    font-size: var(--text-xs);
    line-height: 1.5;
    color: var(--text-faint);
  }
</style>
