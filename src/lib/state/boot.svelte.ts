import { detectAdapter } from '#lib/platform-adapters/index.ts'
import { initPlatformService, platformService } from '#lib/platform-service/index.ts'
import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
import { appState } from '#lib/state/app.svelte.ts'
import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
import { DEFAULT_SETTINGS } from '#lib/types/settings.ts'
import { AuthRequiredError } from '#lib/graphql/client.ts'
import { loadPersistedToken, loadTokenFor, resetUnauthorized, setAuthToken } from '#lib/state/auth.svelte.ts'
import { t } from '#lib/i18n/index.svelte.ts'


const MAX_ATTEMPTS = 40
const WEB_MAX_ATTEMPTS = 1
const BG_MAX_ATTEMPTS = 120

export const boot = $state({
	failed: false,
	serverProbeOk: false,
	skipped: false,
	errorMessage: '',
	errorLog: '',
})

function isRemoteServer(): boolean {
	const u = (settingsState.settings.serverUrl ?? '').trim()
	if (!u) return false
	return !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/?$/i.test(u)
}

/** Moku runs this server itself (the desktop app's bundled one), so it can restart it. */
export function managesBackend(): boolean {
	return appState.platform === 'tauri' && !isRemoteServer() && settingsState.settings.serverAutoStart !== false
}

export async function maybeStartBackend(): Promise<void> {
	if (!managesBackend()) return
	try {
		const { invoke } = await import('@tauri-apps/api/core')
		await invoke('start_backend')
		// After a reload (such as recovering from a webview crash) the server is already up and won't announce
		// its address again, and it listens wherever tsunagu.toml says, so ask for it.
		const url = await invoke<string | null>('backend_url')
		if (url) {
			liveServerUrl = url
			appState.serverUrl = url
		}
	} catch {
		return
	}
}

export function setServerUrl(url: string): void {
	const next = url.trim()
	if (!next) return
	liveServerUrl = null
	updateSettings({ serverUrl: next })
	appState.serverUrl = next
	startProbe(0)
}

let backendUnlisten: (() => void) | null = null

export async function subscribeBackend(): Promise<void> {
	if (appState.platform !== 'tauri' || backendUnlisten || isRemoteServer()) return
	try {
		const { listen } = await import('@tauri-apps/api/event')
		backendUnlisten = await listen<{ kind: string; url?: string; version?: string; message?: string; log?: string }>(
			'backend',
			({ payload }) => {
				if (payload.kind === 'ready' && payload.url) {
					boot.failed = false
					boot.errorMessage = ''
					boot.errorLog = ''
					liveServerUrl = payload.url
					appState.serverUrl = payload.url
					startProbe(0)
				} else if (payload.kind === 'failed' || payload.kind === 'crashed') {
					boot.failed = true
					boot.errorMessage = payload.message ?? (payload.kind === 'crashed' ? t('notices.boot.serverStopped') : t('notices.boot.serverFailedToStart'))
					boot.errorLog = payload.log ?? ''
					appState.status = 'error'
				}
			},
		)
	} catch {
	}
}

let probeGeneration = 0

function pinLockEnabled(): boolean {
	const pin = settingsState.settings.appLockPin
	return typeof pin === 'string' && pin.length >= 4
}

async function pingServer(): Promise<boolean> {
	try {
		await tsunagu.about()
		return true
	} catch (e) {
		if (e instanceof AuthRequiredError) throw e
		return false
	}
}

let platformAdapter: ReturnType<typeof detectAdapter> | null = null

let liveServerUrl: string | null = null

// The WebUI is normally served by Tsunagu itself, so its API lives on the page's own origin. The
// saved default can't tell "never chosen" from "chose localhost", so on the web it counts as unset.
function servedByTsunagu(): boolean {
	return appState.platform === 'web' && !import.meta.env.DEV && /^https?:$/.test(location.protocol)
}

function resolvedServerUrl(): string {
	if (liveServerUrl) return liveServerUrl
	const saved = settingsState.settings.serverUrl?.trim()
	if (servedByTsunagu() && (!saved || saved === DEFAULT_SETTINGS.serverUrl)) return location.origin
	return saved || 'http://127.0.0.1:6007'
}

export function registerPlatformAdapter(): void {
	platformAdapter = detectAdapter()
	initPlatformService(platformAdapter)
}

export async function initApp(): Promise<void> {
	if (!platformAdapter) {
		platformAdapter = detectAdapter()
		initPlatformService(platformAdapter)
	}

	await platformAdapter.init()
	appState.platform = platformAdapter.platform
	appState.version = await platformService.getVersion().catch(() => '')
	appState.appDir = await platformService.getAppDir().catch(() => '')

	appState.serverUrl = resolvedServerUrl()
	await loadPersistedToken()
}

export async function submitLogin(password: string): Promise<void> {
	const { token } = await tsunagu.login(password)
	await setAuthToken(token)
	startProbe(0)
}

let connectedTo: string | null = null

// Moku only shows what the connected server has, so switching servers drops everything from the last one.
async function onServerConnected() {
	const url = appState.serverUrl
	const switched = connectedTo !== null && connectedTo !== url
	connectedTo = url
	if (switched) await resetForServer()
	const { historyState } = await import('#lib/state/history.svelte.ts')
	await historyState.connect(switched)
}

/** Forgets everything Moku cached from the last server: queries, series, the library, pages and images. */
async function resetForServer() {
	const [{ cache }, { seriesState }, lib, pages] = await Promise.all([
		import('#lib/core/cache/queryCache.ts'),
		import('#lib/state/series.svelte.ts'),
		import('#lib/state/library.svelte.ts'),
		import('#lib/core/cache/pageCache.ts'),
	])
	cache.clearAll()
	seriesState.reset()
	pages.resetForServer()
	lib.resetLibrary()
	lib.loadLibrary(true).catch(() => {})
}

function handleProbeSuccess(gen: number) {
	if (gen !== probeGeneration) return
	boot.failed = false
	boot.skipped = false
	boot.serverProbeOk = true
	resetUnauthorized()
	appState.status = pinLockEnabled() ? 'locked' : 'ready'
	onServerConnected().catch(e => console.warn('[moku] connect:', e))
	import('#lib/state/automation.svelte.ts').then(m => m.onServerConnected()).catch(() => {})
	tsunagu.rescanLocalMedia()
		.then(found => { if (found.length) import('#lib/state/library.svelte.ts').then(m => m.loadLibrary(true)) })
		.catch(() => {})
	tsunagu.syncRepositories().catch(() => {})
}

export async function startProbe(initialDelay = 100): Promise<void> {
	const gen = ++probeGeneration
	boot.failed = false
	boot.serverProbeOk = false
	boot.skipped = false
	appState.status = 'booting'

	const baseUrl = resolvedServerUrl()
	appState.serverUrl = baseUrl

	let tries = 0

	async function probe() {
		if (gen !== probeGeneration) return
		tries++
		// The server may have changed since boot, so make sure its own token is loaded before asking it.
		await loadTokenFor(baseUrl)
		if (gen !== probeGeneration) return
		let ok: boolean
		try {
			ok = await pingServer()
		} catch {
			if (gen !== probeGeneration) return
			appState.status = 'auth-required'
			return
		}
		if (gen !== probeGeneration) return

		if (ok) {
			handleProbeSuccess(gen)
			return
		}

		const maxAttempts = appState.platform === 'tauri' ? MAX_ATTEMPTS : WEB_MAX_ATTEMPTS
		if (tries >= maxAttempts) {
			boot.failed = true
			appState.status = 'error'
			startBackgroundProbe(gen)
			return
		}

		setTimeout(probe, Math.min(500 + tries * 200, 2000))
	}

	setTimeout(probe, initialDelay)
}

function startBackgroundProbe(gen: number) {
	let bgTries = 0

	async function bgProbe() {
		if (gen !== probeGeneration) return
		bgTries++
		let ok: boolean
		try {
			ok = await pingServer()
		} catch {
			if (gen !== probeGeneration) return
			appState.status = 'auth-required'
			return
		}
		if (gen !== probeGeneration) return
		if (ok) {
			handleProbeSuccess(gen)
			return
		}
		if (bgTries >= BG_MAX_ATTEMPTS) return
		setTimeout(bgProbe, 2000)
	}

	setTimeout(bgProbe, 2000)
}

export function retryBoot(): void {
	boot.failed = false
	boot.skipped = false
	boot.errorMessage = ''
	boot.errorLog = ''
	if (managesBackend()) {
		import('@tauri-apps/api/core')
			.then(({ invoke }) => invoke('restart_backend'))
			.catch(() => {})
	}
	startProbe()
}

export async function openBackendDataDir(): Promise<void> {
	try {
		const { invoke } = await import('@tauri-apps/api/core')
		const dir = await invoke<string | null>('backend_data_dir')
		if (dir) await invoke('open_path', { path: dir })
	} catch {
	}
}

export function bypassBoot(): void {
	boot.skipped = true
	appState.status = 'ready'
	startBackgroundProbe(probeGeneration)
}
