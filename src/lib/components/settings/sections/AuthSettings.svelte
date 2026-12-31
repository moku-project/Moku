<script lang="ts">
  import { onMount } from 'svelte'
  import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
  import { addToast } from '#lib/state/notifications.svelte.ts'
  import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
  import { platformService } from '#lib/platform-service/index.ts'
  import { setAuthToken, clearAuthToken } from '#lib/state/auth.svelte.ts'
  import { t } from '#lib/i18n/index.svelte.ts'
  import SettingToggle from '#lib/components/settings/SettingToggle.svelte'
  import { errorMessage } from '#lib/core/util.ts'

  const isTauri = platformService.platform === 'tauri'

  let passwordSet   = $state(false)
  let authLoading   = $state(true)
  let statusError   = $state('')
  let password      = $state('')
  let authBusy      = $state(false)
  let authError     = $state('')

  async function loadAuth() {
    authLoading = true
    statusError = ''
    try {
      passwordSet = (await tsunagu.authStatus()).passwordSet
    } catch (e) {
      statusError = errorMessage(e)
    } finally {
      authLoading = false
    }
  }

  onMount(() => { loadAuth() })

  async function enable() {
    if (authBusy || !password) return
    authBusy = true
    authError = ''
    try {
      await tsunagu.setPassword(password)
      const { token } = await tsunagu.login(password)
      await setAuthToken(token)
      addToast({ kind: 'success', title: t('settings.auth.passwordSetTitle'), body: t('settings.auth.passwordSetBody') })
      passwordSet = true
      password = ''
    } catch (e) {
      authError = errorMessage(e)
    } finally {
      authBusy = false
    }
  }

  async function disable() {
    if (authBusy) return
    authBusy = true
    authError = ''
    try {
      await tsunagu.disableServerAuth()
      await clearAuthToken()
      addToast({ kind: 'success', title: t('settings.auth.passwordDisabledTitle'), body: t('settings.auth.passwordDisabledBody') })
      passwordSet = false
    } catch (e) {
      authError = errorMessage(e)
    } finally {
      authBusy = false
    }
  }

  function toggleServerAuth() {
    if (passwordSet) disable()
  }

  let pin = $state(settingsState.settings.appLockPin ?? '')

  function savePin(value: string) {
    const next = value.replace(/\D/g, '').slice(0, 8)
    pin = next
    updateSettings({ appLockPin: next })
  }

  let biometric = $state<string | null>(null)

  $effect(() => {
    if (!isTauri) return
    let cancelled = false
    platformService.biometricMethod().then(v => { if (!cancelled) biometric = v })
    return () => { cancelled = true }
  })
</script>

<div class="s-panel">
  <div class="s-section">
    <p class="s-section-title">{t('settings.auth.serverPasswordTitle')}</p>
    <div class="s-section-body">
      {#if authLoading}
        <div class="s-row"><span class="s-desc">{t('common.loading')}</span></div>
      {:else if statusError}
        <div class="s-row">
          <span class="s-desc ss-err">{t('settings.auth.statusFailed')}</span>
          <button class="s-btn" onclick={loadAuth}>{t('common.retry')}</button>
        </div>
      {:else}
        <SettingToggle label={t('settings.auth.requirePassword')} desc={t('settings.auth.requirePasswordDesc')} checked={passwordSet} disabled={authBusy} onchange={toggleServerAuth} />
        {#if !passwordSet}
          <div class="s-row">
            <div class="s-row-info"><span class="s-label">{t('settings.auth.password')}</span></div>
            <input class="s-input" type="password" autocomplete="new-password" disabled={authBusy}
              bind:value={password}
              onkeydown={(e) => { if (e.key === 'Enter') enable() }} />
          </div>
          <div class="s-row">
            <span class="s-desc">{t('settings.auth.apiTokenNote')}</span>
            <button class="s-btn" disabled={authBusy || !password} onclick={enable}>
              {authBusy ? t('settings.auth.saving') : t('common.enable')}
            </button>
          </div>
        {/if}
        {#if authError}
          <div class="s-row"><span class="s-desc ss-err">{authError}</span></div>
        {/if}
      {/if}
    </div>
  </div>

  <div class="s-section">
    <p class="s-section-title">{t('settings.auth.appLockTitle')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <div class="s-row-info">
          <span class="s-label">{t('settings.auth.pin')}</span>
          <span class="s-desc">{t('settings.auth.pinDesc')}</span>
        </div>
        <input class="s-input" type="password" inputmode="numeric" autocomplete="off" placeholder={t('settings.auth.pinPlaceholder')}
          value={pin} oninput={(e) => savePin((e.currentTarget as HTMLInputElement).value)} />
      </div>
      {#if isTauri && biometric}
        <SettingToggle label={biometric} desc={t('settings.auth.biometricDesc', { method: biometric })} checked={settingsState.settings.appLockBiometric ?? false} disabled={!pin} onchange={(v) => updateSettings({ appLockBiometric: v })} />
      {/if}
    </div>
  </div>
</div>

<style>
  .ss-err { color: var(--color-error); }
</style>
