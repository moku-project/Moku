import { platformService } from '#lib/platform-service/index.ts'
import { appState } from '#lib/state/app.svelte.ts'

// Tokens are kept per server origin, so switching servers never sends one server's token to another.
const LEGACY_TOKEN_KEY = 'serverAuthToken'
const tokenKey = (origin: string) => `serverAuthToken:${origin}`

export const authState = $state({
	/** Origin → token for every server whose token has been loaded this session. */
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

/** The token for the server Moku is connected to, if it has one. */
export function currentToken(): string | null {
	const origin = currentOrigin()
	return (origin && authState.tokens[origin]) || null
}

const loaded = new Set<string>()

/** Loads the saved token for `url`'s server. The old single token moves to whichever server asks first. */
export async function loadTokenFor(url: string): Promise<void> {
	const origin = serverOrigin(url)
	if (!origin || loaded.has(origin)) return
	loaded.add(origin)
	try {
		let token = await platformService.getCredential(tokenKey(origin))
		if (!token) {
			const legacy = await platformService.getCredential(LEGACY_TOKEN_KEY)
			if (legacy) {
				token = legacy
				await platformService.storeCredential(tokenKey(origin), legacy)
				await platformService.storeCredential(LEGACY_TOKEN_KEY, '')
			}
		}
		if (token) authState.tokens[origin] = token
	} catch {}
}

export async function loadPersistedToken(): Promise<void> {
	if (appState.serverUrl) await loadTokenFor(appState.serverUrl)
}

export async function setAuthToken(token: string): Promise<void> {
	const origin = currentOrigin()
	if (!origin) return
	authState.tokens[origin] = token
	loaded.add(origin)
	unauthorizedHandled = false
	try {
		await platformService.storeCredential(tokenKey(origin), token)
	} catch {}
}

export async function clearAuthToken(origin = currentOrigin()): Promise<void> {
	if (!origin) return
	delete authState.tokens[origin]
	try {
		await platformService.storeCredential(tokenKey(origin), '')
	} catch {}
}

export function authHeaders(): Record<string, string> {
	const token = currentToken()
	return token ? { Authorization: `Bearer ${token}` } : {}
}

let unauthorizedHandled = false

/**
 * The server answered 401 to a request sent to `baseUrl`: the token expired or was revoked, or the server
 * got a password. Drops the token and shows the login screen, once, instead of every call failing quietly.
 */
export function handleUnauthorized(baseUrl: string): void {
	const origin = serverOrigin(baseUrl)
	if (!origin || origin !== currentOrigin()) return
	if (unauthorizedHandled || appState.status === 'auth-required') return
	if (appState.status !== 'ready' && appState.status !== 'locked') return
	unauthorizedHandled = true
	void clearAuthToken(origin)
	appState.status = 'auth-required'
}

/** Called when a server accepts the app again, so a later 401 is reported anew. */
export function resetUnauthorized(): void {
	unauthorizedHandled = false
}
