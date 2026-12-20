<script lang="ts">
  import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
  import { eventToKeybind, keybindLabel } from '#lib/core/keybinds/keybindEngine.ts'
  import { DEFAULT_KEYBINDS, KEYBIND_GROUPS, KEYBIND_LABELS } from '#lib/core/keybinds/defaultBinds.ts'
  import type { Keybinds } from '#lib/core/keybinds/defaultBinds.ts'
  import { t } from '#lib/i18n/index.svelte.ts'

  function resetKeybinds() {
    updateSettings({ keybinds: { ...DEFAULT_KEYBINDS } })
  }

  let { listeningKey = $bindable(null) }: { listeningKey: keyof Keybinds | null } = $props()
  const keybinds = $derived({ ...DEFAULT_KEYBINDS, ...settingsState.settings.keybinds })

  function startListen(key: keyof Keybinds) {
    listeningKey = listeningKey === key ? null : key
  }

  function onKeyCapture(e: KeyboardEvent) {
    if (!listeningKey) return
    e.preventDefault(); e.stopPropagation()
    const bind = eventToKeybind(e)
    if (!bind) return
    updateSettings({ keybinds: { ...keybinds, [listeningKey]: bind } })
    listeningKey = null
  }

  $effect(() => {
    if (listeningKey) {
      window.addEventListener('keydown', onKeyCapture, true)
      return () => window.removeEventListener('keydown', onKeyCapture, true)
    }
  })
</script>

<div class="s-panel">
  <div class="s-section">
    <p class="s-section-title">
      {t('settings.keybinds.title')}
      <button class="s-btn" onclick={resetKeybinds}>{t('settings.keybinds.resetAll')}</button>
    </p>
    <p class="s-kb-hint">{t('settings.keybinds.hint')}</p>
  </div>
  {#each KEYBIND_GROUPS as group}
  <div class="s-section">
    <p class="s-section-title">{t(group.label)}</p>
    {#if group.label === 'settings.keybinds.groupLibrary'}<p class="s-kb-hint">{t('settings.keybinds.libraryHint')}</p>{/if}
    <div class="s-section-body">
      {#each group.keys as k}
        {@const isListening = listeningKey === k}
        {@const isDefault   = keybinds[k] === DEFAULT_KEYBINDS[k]}
        <div class="s-kb-row">
          <span class="s-kb-label">{t(KEYBIND_LABELS[k])}</span>
          <div class="s-kb-right">
            <button class="s-kb-bind" class:listening={isListening} onclick={() => startListen(k)}>
              {isListening ? t('settings.keybinds.listening') : keybindLabel(keybinds[k])}
            </button>
            <button class="s-btn-icon"
              onclick={() => updateSettings({ keybinds: { ...keybinds, [k]: DEFAULT_KEYBINDS[k] } })}
              disabled={isDefault} title={t('common.reset')}>↺</button>
          </div>
        </div>
      {/each}
    </div>
  </div>
  {/each}
</div>