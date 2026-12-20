import { platformService } from '#lib/platform-service/index.ts'
import { appState } from '#lib/state/app.svelte.ts'

// Tokens are kept per server origin, so switching servers never sends one server's token to another.
const LEGACY_TOKEN_KEY = 'serverAuthToken'
const tokenKey = (origin: string) => `serverAuthToken:${origin}`

const authState = $state({
	tokens: {} as Record<string, string>,
})

export function serverOrigin(url: string): string {
	try {
		return new URL(url).origin
	} catch {
		return url.replace(/\/+$/, '')
	}
}

function currentOrigin(): string {
	return appState.serverUrl ? serverOrigin(appState.serverUrl) : ''
}

export function currentToken(): string | null {
	const origin = currentOrigin()
	return (origin && authState.tokens[origin]) || null
}

async function readToken(origin: string): Promise<string | null> {
	const token = await platformService.getCredential(tokenKey(origin))
	if (token) return token
	const legacy = await platformService.getCredential(LEGACY_TOKEN_KEY)
	if (legacy) {
		await platformService.storeCredential(tokenKey(origin), legacy)
		await platformService.storeCredential(LEGACY_TOKEN_KEY, '')
	}
	return legacy
}

// Shared per origin, so a request made while the token is still being read waits for it.
const loads = new Map<string, Promise<void>>()

export function loadTokenFor(url: string): Promise<void> {
	const origin = serverOrigin(url)
	if (!origin) return Promise.resolve()
	let load = loads.get(origin)
	if (!load) {
		load = readToken(origin).then(token => {
			// A token set or cleared meanwhile is newer than the stored one.
			if (token && loads.get(origin) === load) authState.tokens[origin] = token
		}, () => {})
		loads.set(origin, load)
	}
	return load
}

export async function loadPersistedToken(): Promise<void> {
	if (appState.serverUrl) await loadTokenFor(appState.serverUrl)
}

export async function setAuthToken(token: string): Promise<void> {
	const origin = currentOrigin()
	if (!origin) return
	authState.tokens[origin] = token
	loads.set(origin, Promise.resolve())
	unauthorizedHandled = false
	try {
		await platformService.storeCredential(tokenKey(origin), token)
	} catch {}
}

export async function clearAuthToken(origin = currentOrigin()): Promise<void> {
	if (!origin) return
	delete authState.tokens[origin]
	loads.set(origin, Promise.resolve())
	try {
		await platformService.storeCredential(tokenKey(origin), '')
	} catch {}
}

export function authHeaders(): Record<string, string> {
	const token = currentToken()
	return token ? { Authorization: `Bearer ${token}` } : {}
}

let unauthorizedHandled = false

export function handleUnauthorized(baseUrl: string): void {
	const origin = serverOrigin(baseUrl)
	if (!origin || origin !== currentOrigin()) return
	if (unauthorizedHandled || appState.status === 'auth-required') return
	if (appState.status !== 'ready' && appState.status !== 'locked') return
	unauthorizedHandled = true
	void clearAuthToken(origin)
	appState.status = 'auth-required'
}

export function resetUnauthorized(): void {
	unauthorizedHandled = false
}
