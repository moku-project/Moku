<script lang="ts">
	import { onMount } from 'svelte'
	import { onAppKey } from '#lib/core/keybinds/appKeys.ts'
	import { swallowImeKeys } from '#lib/core/ui/ime.ts'
	import { errorMessage } from '#lib/core/util.ts'
	import { page } from '$app/state'
	import { appState, app, type AppStatus, checkForChangelog } from '#lib/state/app.svelte.ts'
	import { boot, registerPlatformAdapter, initApp, startProbe, retryBoot, bypassBoot, subscribeBackend, openBackendDataDir, maybeStartBackend, setServerUrl, submitLogin } from '#lib/state/boot.svelte.ts'
	import { notifications } from '#lib/state/notifications.svelte.ts'
	import { settingsState, loadStoredSettings, updateSettings } from '#lib/state/settings.svelte.ts'
	import { UI_ZOOM_MIN, UI_ZOOM_MAX } from '#lib/types/settings.ts'
	import { applyTheme, mountSystemThemeSync } from '#lib/core/theme.ts'
	import { setLocale, t } from '#lib/i18n/index.svelte.ts'
	import { platformService } from '#lib/platform-service/index.ts'
	import * as discord from '#lib/core/discord.ts'
	import SplashScreen from '#lib/components/chrome/SplashScreen.svelte'
	import Onboarding from '#lib/components/onboarding/Onboarding.svelte'
	import TourOverlay from '#lib/components/onboarding/TourOverlay.svelte'
	import TourFinish from '#lib/components/onboarding/TourFinish.svelte'
	import ChangelogModal from '#lib/components/chrome/ChangelogModal.svelte'
	import AskDialog from '#lib/components/shared/ui/AskDialog.svelte'
	import { maybeStartOnboarding } from '#lib/state/onboarding.svelte.ts'
	import { importFlow } from '#lib/state/imports.svelte.ts'
	import Sidebar from '#lib/components/chrome/Sidebar.svelte'
	import TitleBar from '#lib/components/chrome/TitleBar.svelte'
	import CloseDialog from '#lib/components/chrome/CloseDialog.svelte'
	import ExitCountdown from '#lib/components/chrome/ExitCountdown.svelte'
	import { closePrompt, exitCountdown, listenForQuit } from '#lib/state/quit.svelte.ts'
	import { chromeState } from '#lib/state/chrome.svelte.ts'
	import Toaster from '#lib/components/chrome/Toaster.svelte'
	import { downloadStore } from '#lib/state/downloads.svelte.ts'
	import { seriesState } from '#lib/state/series.svelte.ts'
	import '../app.css'

	let { children } = $props()

	// Fast while downloads move, slow when idle, slower still when the window is hidden.
	const POLL_ACTIVE_MS = 1500
	const POLL_IDLE_MS = 10_000
	const POLL_HIDDEN_MS = 30_000
	let pollTimer: ReturnType<typeof setTimeout> | null = null
	let polling = false

	async function pollLoop() {
		if (!polling) return
		pollTimer = null
		const busy = await downloadStore.tickStatus()
		if (!polling) return
		const wait = document.hidden ? POLL_HIDDEN_MS : busy ? POLL_ACTIVE_MS : POLL_IDLE_MS
		pollTimer = setTimeout(pollLoop, wait)
	}

	// Check at once when the window returns or the drawer opens.
	function pollNow() {
		if (!polling || pollTimer === null) return
		clearTimeout(pollTimer)
		pollLoop()
	}
	$effect(() => {
		document.addEventListener('visibilitychange', pollNow)
		return () => document.removeEventListener('visibilitychange', pollNow)
	})
	// Derived booleans only notify on change; reading the queue directly would rerun on every poll.
	const pollUrgent = $derived(downloadStore.drawerOpen || downloadStore.queue.length > 0)
	$effect(() => {
		if (pollUrgent) pollNow()
	})

	registerPlatformAdapter()
	const isTauri = platformService.platform === 'tauri'

	appState.status = 'booting' as AppStatus

	let splashDismissed = $state(false)
	let settingsLoaded = $state(false)
	let themeEditorOpen = $state(false)
	let themeEditorId = $state<string | null>(null)
	let backendLogOpen = $state(false)

	$effect(() => {
		let unlisten: (() => void) | undefined, gone = false
		platformService.onFullscreenChange(v => { chromeState.fullscreen = v }).then(u => { if (gone) u(); else unlisten = u })
		return () => { gone = true; unlisten?.() }
	})

	$effect(() => { if (isTauri) return listenForQuit() })

	$effect(() => {
		if (!isTauri) return
		function onDevKey(e: KeyboardEvent) {
			if (e.shiftKey && (e.ctrlKey || e.metaKey) && e.code === 'KeyI') {
				e.preventDefault()
				backendLogOpen = !backendLogOpen
			}
		}
		window.addEventListener('keydown', onDevKey, true)
		return () => window.removeEventListener('keydown', onDevKey, true)
	})

	const splashVisible = $derived(
		appState.status === 'booting' ||
			appState.status === 'locked' ||
			appState.status === 'auth-required' ||
			appState.status === 'error' ||
			(appState.status === 'ready' && !splashDismissed)
	)

	const splashMode = $derived(
		appState.status === 'locked' && settingsLoaded ? 'locked' :
		appState.status === 'auth-required' ? 'auth' :
		'loading'
	)
	const ringFull = $derived(appState.status === 'ready')
	const showApp = $derived(!splashVisible)

	let authBusy = $state(false)
	let authError = $state('')

	async function onSplashLogin(password: string) {
		authBusy = true
		authError = ''
		try {
			await submitLogin(password)
		} catch (e) {
			authError = errorMessage(e)
		} finally {
			authBusy = false
		}
	}

	function onSplashReady() {
		splashDismissed = true
	}
	function onSplashUnlock() {
		appState.status = 'ready'
		splashDismissed = true
	}
	function onSplashBypass() {
		bypassBoot()
		splashDismissed = true
	}
	function onSplashRetry() {
		retryBoot()
	}

	const loadSettingsPanel = () => import('#lib/components/settings/Settings.svelte')
	const loadMediaPreview = () => import('#lib/components/shared/manga/MediaPreview.svelte')
	const whenIdle = (fn: () => void) =>
		'requestIdleCallback' in window ? requestIdleCallback(fn, { timeout: 5000 }) : setTimeout(fn, 2000)

	const isMediaRoute = $derived(page.url.pathname.startsWith('/media'))

	onMount(() => {
		async function init() {
			try {
				await initApp()

				void subscribeBackend()

				await loadStoredSettings()
				await setLocale(settingsState.settings.uiLocale)
				void seriesState.loadBookmarks()

				settingsLoaded = true
				checkForChangelog()

				applyTheme(settingsState.settings.theme ?? 'dark', settingsState.settings.customThemes ?? [])

				await maybeStartBackend()
				await startProbe(100)

				polling = true
				pollLoop()
				whenIdle(() => { void loadMediaPreview(); void loadSettingsPanel() })
			} catch (e) {
				appState.error = errorMessage(e)
				appState.status = 'error'
			}
		}

		init()

		return () => {
			polling = false
			if (pollTimer !== null) {
				clearTimeout(pollTimer)
				pollTimer = null
			}
			discord.destroyRpc()
			platformService.destroy()
		}
	})

	const uiZoomFactor = $derived(
		Math.max(UI_ZOOM_MIN / 100, Math.min(UI_ZOOM_MAX / 100, settingsState.settings.uiZoom ?? 1.0)),
	)
	$effect(() => {
		document.documentElement.style.zoom = String(uiZoomFactor)
		document.documentElement.style.setProperty('--ui-zoom-factor', String(uiZoomFactor))
	})

	$effect(() => {
		applyTheme(settingsState.settings.theme ?? 'dark', settingsState.settings.customThemes ?? [])
	})

	$effect(() => {
		document.body.classList.toggle('frost-off', !!settingsState.settings.readerSolidChrome)
	})

	$effect(() => {
		mountSystemThemeSync(
			settingsState.settings.systemThemeSync ?? false,
			settingsState.settings.systemThemeDark ?? 'dark',
			settingsState.settings.systemThemeLight ?? 'light',
			(id) => updateSettings({ theme: id })
		)
	})

	$effect(() => {
		if (appState.status === 'ready' && settingsLoaded) maybeStartOnboarding()
	})

	$effect(() => {
		if (appState.status === 'ready') void importFlow.watchRunning()
	})

	$effect(() => {
		if (appState.status === 'booting') splashDismissed = false
	})

	$effect(() => {
		if (settingsState.settings.discordRpc) {
			discord
				.initRpc()
				.then(() => discord.setIdle())
				.catch(() => {})
		} else {
			discord.destroyRpc().catch(() => {})
		}
	})

	$effect(() => {
		if (!isMediaRoute) discord.setIdle().catch(() => {})
	})

	function openThemeEditor(id?: string | null) {
		themeEditorId = id ?? null
		themeEditorOpen = true
	}

	// A webview ignores target=_blank, so links off the app go to the system browser.
	function onLinkClick(e: MouseEvent) {
		if (e.defaultPrevented || e.button !== 0) return
		const link = (e.target as Element).closest?.('a[href]')
		if (!(link instanceof HTMLAnchorElement) || !/^https?:$/.test(link.protocol) || link.origin === location.origin) return
		e.preventDefault()
		void platformService.openExternal(link.href)
	}
</script>

<svelte:window onkeydowncapture={swallowImeKeys} onkeydown={onAppKey} onclick={onLinkClick} />

{#if splashVisible}
	<SplashScreen
		mode={splashMode}
		{ringFull}
		failed={appState.status === 'error'}
		pinLen={settingsState.settings.appLockPin?.length ?? 0}
		pinCorrect={settingsState.settings.appLockPin ?? ''}
		biometricEnabled={settingsState.settings.appLockBiometric ?? false}
		errorMessage={boot.errorMessage}
		errorLog={boot.errorLog}
		serverUrl={appState.serverUrl}
		autoStart={settingsState.settings.serverAutoStart ?? true}
		{authBusy}
		{authError}
		onLogin={onSplashLogin}
		onReady={onSplashReady}
		onUnlock={onSplashUnlock}
		onBypass={onSplashBypass}
		onSkip={onSplashBypass}
		onRetry={onSplashRetry}
		onCopyLog={() => navigator.clipboard.writeText(boot.errorLog).catch(() => {})}
		onOpenDataDir={openBackendDataDir}
		onSetServerUrl={setServerUrl}
	/>
{/if}

{#if showApp}
	<div class="app-root">
		{#if isTauri}
			<TitleBar forceOverlay={isMediaRoute} />
		{/if}
		{#if isMediaRoute}
			{@render children()}
		{:else}
			<div class="frame">
				<div class="padding" class:padding-web={!isTauri}>
					<div class="shell">
						<div class="body">
							<Sidebar />
							<main class="main">
								{#if boot.skipped}
									<div class="offline" role="status">
										<span>{t('chrome.offline.title')}</span>
										<button class="offline-btn" onclick={retryBoot}>{t('common.retry')}</button>
										<button class="offline-btn" onclick={() => app.setSettingsOpen(true, 'server')}>{t('chrome.offline.settings')}</button>
									</div>
								{/if}
								<div class="page">{@render children()}</div>
							</main>
						</div>
					</div>
				</div>
			</div>
		{/if}
	</div>
{/if}

{#if importFlow.open}
	{#await import('#lib/components/import/ImportModal.svelte') then { default: ImportModal }}
		<ImportModal />
	{/await}
{/if}

{#if app.settingsOpen}
	{#await loadSettingsPanel() then { default: Settings }}
		<Settings onclose={() => app.setSettingsOpen(false)} onOpenThemeEditor={openThemeEditor} />
	{/await}
{/if}

{#if themeEditorOpen}
	{#await import('#lib/components/settings/ThemeEditor.svelte') then { default: ThemeEditor }}
		<ThemeEditor editingId={themeEditorId} onClose={() => (themeEditorOpen = false)} />
	{/await}
{/if}

{#if backendLogOpen}
	{#await import('#lib/components/chrome/BackendLog.svelte') then { default: BackendLog }}
		<BackendLog onClose={() => (backendLogOpen = false)} />
	{/await}
{/if}

<Onboarding />
<TourOverlay />
<TourFinish />
<ChangelogModal />
<Toaster toasts={notifications.toasts} />
{#if seriesState.previewManga}
	{#await loadMediaPreview() then { default: MediaPreview }}
		<MediaPreview />
	{/await}
{/if}
<AskDialog />
{#if closePrompt.open}
	<CloseDialog />
{/if}
{#if exitCountdown.current}
	{@const notice = exitCountdown.current}
	<ExitCountdown title={notice.title} body={notice.body} onDone={notice.done} />
{/if}

<style>
	.app-root {
		display: flex;
		flex-direction: column;
		width: 100%;
		height: 100%;
		overflow: hidden;
	}

	.frame {
		display: flex;
		flex-direction: column;
		flex: 1;
		width: 100%;
		min-height: 0;
		box-sizing: border-box;
		overflow: hidden;
	}

	.padding {
		display: flex;
		flex: 1;
		padding: 0 15px 15px;
		min-height: 0;
		min-width: 0;
	}

	.padding-web {
		padding-top: 15px;
	}

	.shell {
		display: flex;
		flex-direction: column;
		flex: 1;
		border-radius: var(--radius-2xl);
		overflow: hidden;
		border: 1px solid var(--edge-dim);
		background: var(--bg-base);
		min-height: 0;
		min-width: 0;
	}

	.body {
		display: flex;
		flex: 1;
		min-height: 0;
		min-width: 0;
	}

	.offline {
		display: flex; align-items: center; gap: var(--sp-2);
		padding: var(--sp-2) var(--sp-4);
		font-size: var(--text-xs); color: var(--color-warning);
		background: var(--bg-raised); border-bottom: 1px solid var(--edge-dim);
	}
	.offline span { margin-right: auto; }
	.offline-btn {
		font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-muted);
		background: none; border: 1px solid var(--edge-dim); border-radius: var(--radius-md);
		padding: 2px 10px; cursor: pointer;
	}
	.offline-btn:hover { color: var(--text-primary); border-color: var(--edge-strong); }
	.page { flex: 1; min-height: 0; position: relative; }
	.main {
		flex: 1;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		background: var(--bg-surface);
		transform: translateZ(0);
		contain: layout style;
		min-height: 0;
		min-width: 0;
	}
</style>
