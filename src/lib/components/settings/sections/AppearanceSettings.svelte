<script lang="ts">
  import { Pencil, Trash, Plus } from 'phosphor-svelte'
  import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
  import { t, type MessageKey } from '#lib/i18n/index.svelte.ts'
  import { deleteCustomTheme } from '#lib/components/settings/lib/deleteTheme.ts';

  import SettingSelect from '#lib/components/settings/SettingSelect.svelte'

  interface Props {
    onOpenThemeEditor?: (id?: string | null) => void
  }
  let { onOpenThemeEditor }: Props = $props()

  const THEMES: { id: string; label: MessageKey; description: MessageKey; swatches: string[] }[] = [
    { id: 'original', label: 'settings.appearance.themeOriginal', description: 'settings.appearance.themeOriginalDesc',         swatches: ['#101010','#151515','#a8c4a8','#f0efec'] },
    { id: 'dark',     label: 'settings.appearance.themeDark',     description: 'settings.appearance.themeDarkDesc',  swatches: ['#080808','#111111','#bcd8bc','#ffffff'] },
    { id: 'light',    label: 'settings.appearance.themeLight',    description: 'settings.appearance.themeLightDesc',              swatches: ['#f4f2ee','#faf8f4','#2a5a2a','#1a1916'] },
    { id: 'midnight', label: 'settings.appearance.themeMidnight', description: 'settings.appearance.themeMidnightDesc',        swatches: ['#0c1020','#101428','#a8b4e8','#eeeef8'] },
    { id: 'warm',     label: 'settings.appearance.themeWarm',     description: 'settings.appearance.themeWarmDesc',       swatches: ['#16130c','#1c1810','#e0b860','#f5f0e0'] },
  ]

  const themeOptions = $derived([
    ...THEMES.map(th => ({ value: th.id, label: t(th.label) })),
    ...(settingsState.settings.customThemes ?? []).map(th => ({ value: th.id, label: th.name })),
  ])

  const themeLabel = (id: string, fallback: MessageKey) => themeOptions.find(o => o.value === id)?.label ?? t(fallback)
</script>

<div class="s-panel">

  <div class="s-section">
    <div class="s-row">
      <div class="s-row-info">
        <span class="s-label">{t('settings.appearance.systemSync')}</span>
        <span class="s-desc">{t('settings.appearance.systemSyncDesc')}</span>
      </div>
      <button class="s-toggle" class:on={settingsState.settings.systemThemeSync}
        onclick={() => updateSettings({ systemThemeSync: !settingsState.settings.systemThemeSync })}
        role="switch" aria-label={t('settings.appearance.systemSync')} aria-checked={settingsState.settings.systemThemeSync}>
        <span class="s-toggle-thumb"></span>
      </button>
    </div>

    {#if settingsState.settings.systemThemeSync}
      <div class="s-sync-pair">
        <div class="s-sync-item">
          <span class="s-sync-label">{t('settings.appearance.syncDark')}</span>
          <SettingSelect value={settingsState.settings.systemThemeDark ?? 'dark'} options={themeOptions} label={themeLabel(settingsState.settings.systemThemeDark ?? 'dark', 'settings.appearance.themeDark')} onchange={(v) => updateSettings({ systemThemeDark: v })} />
        </div>
        <div class="s-sync-item">
          <span class="s-sync-label">{t('settings.appearance.syncLight')}</span>
          <SettingSelect value={settingsState.settings.systemThemeLight ?? 'light'} options={themeOptions} label={themeLabel(settingsState.settings.systemThemeLight ?? 'light', 'settings.appearance.themeLight')} onchange={(v) => updateSettings({ systemThemeLight: v })} />
        </div>
      </div>
    {/if}
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.appearance.themeTitle')}</p>
    <div class="s-theme-grid">
      {#each THEMES as theme}
        {@const active = (settingsState.settings.theme ?? 'dark') === theme.id}
        <div class="s-theme-card" class:active>
          <button class="s-theme-card" style="border:none;padding:0;width:100%;display:block" onclick={() => updateSettings({ theme: theme.id })} title={t(theme.description)}>
            <div class="s-theme-preview">
              <div class="s-theme-preview-bg" style="background:{theme.swatches[0]}">
                <div class="s-theme-preview-sidebar" style="background:{theme.swatches[1]}"></div>
                <div class="s-theme-preview-content">
                  <div class="s-theme-preview-accent" style="background:{theme.swatches[2]}"></div>
                  <div class="s-theme-preview-text" style="background:{theme.swatches[3]}55"></div>
                  <div class="s-theme-preview-text" style="background:{theme.swatches[3]}33;width:60%"></div>
                </div>
              </div>
            </div>
            <div class="s-theme-info">
              <span class="s-theme-name">{t(theme.label)}</span>
              <span class="s-theme-desc">{t(theme.description)}</span>
            </div>
            {#if active}<span class="s-theme-check">✓</span>{/if}
          </button>
        </div>
      {/each}

      {#each settingsState.settings.customThemes ?? [] as custom}
        {@const active = settingsState.settings.theme === custom.id}
        <div class="s-theme-card" class:active>
          <div class="s-theme-actions">
            <button class="s-theme-action-btn edit" onclick={() => onOpenThemeEditor?.(custom.id)} title={t('settings.appearance.editTheme')}><Pencil size={10} /></button>
            <button class="s-theme-action-btn delete"
              onclick={() => deleteCustomTheme(custom.id, custom.name)}
              title={t('settings.appearance.deleteTheme')}><Trash size={10} /></button>
          </div>
          <button style="border:none;padding:0;width:100%;display:block;background:none;cursor:pointer"
            onclick={() => updateSettings({ theme: custom.id })} title={t('settings.appearance.applyTheme', { name: custom.name })}>
            <div class="s-theme-preview">
              <div class="s-theme-preview-bg" style="background:{custom.tokens['bg-base']}">
                <div class="s-theme-preview-sidebar" style="background:{custom.tokens['bg-surface']}"></div>
                <div class="s-theme-preview-content">
                  <div class="s-theme-preview-accent" style="background:{custom.tokens['accent']}"></div>
                  <div class="s-theme-preview-text" style="background:{custom.tokens['text-primary']}55"></div>
                  <div class="s-theme-preview-text" style="background:{custom.tokens['text-primary']}33;width:60%"></div>
                </div>
              </div>
            </div>
            <div class="s-theme-info">
              <span class="s-theme-name">{custom.name}</span>
              <span class="s-theme-desc" style="color:var(--accent-fg)">{t('settings.appearance.custom')}</span>
            </div>
          </button>
          {#if active}<span class="s-theme-check">✓</span>{/if}
        </div>
      {/each}

      <button class="s-theme-card s-theme-new" onclick={() => onOpenThemeEditor?.(null)} title={t('settings.appearance.createTheme')}>
        <Plus size={18} weight="light" />
        <div class="s-theme-info">
          <span class="s-theme-name">{t('settings.appearance.newTheme')}</span>
          <span class="s-theme-desc">{t('settings.appearance.createCustom')}</span>
        </div>
      </button>
    </div>
  </div>

  <div class="s-section">
    <div class="s-row">
      <div class="s-row-info">
        <span class="s-label">{t('settings.appearance.solidChrome')}</span>
        <span class="s-desc">{t('settings.appearance.solidChromeDesc')}</span>
      </div>
      <button class="s-toggle" class:on={settingsState.settings.readerSolidChrome}
        onclick={() => updateSettings({ readerSolidChrome: !settingsState.settings.readerSolidChrome })}
        role="switch" aria-label={t('settings.appearance.solidChromeAria')} aria-checked={settingsState.settings.readerSolidChrome}>
        <span class="s-toggle-thumb"></span>
      </button>
    </div>
  </div>

</div>