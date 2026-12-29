import { appState } from '#lib/state/app.svelte.ts'
import { authHeaders, currentToken, handleUnauthorized } from '#lib/state/auth.svelte.ts'

export function serverBase(): string {
	return appState.serverUrl.replace(/\/+$/, '')
}

export function isServerUrl(url: string): boolean {
	const base = serverBase()
	return !!base && (url === base || url.startsWith(`${base}/`) || url.startsWith(`${base}?`))
}

export function serverUrl(pathOrUrl: string): string {
	return /^[a-z][a-z0-9+.-]*:/i.test(pathOrUrl) ? pathOrUrl : `${serverBase()}${pathOrUrl}`
}

export function withServerAuth(url: string): string
export function withServerAuth(url: string | null | undefined): string | null | undefined
export function withServerAuth(url: string | null | undefined): string | null | undefined {
	if (!url) return url
	const token = currentToken()
	if (!token || !isServerUrl(url) || /[?&]token=/.test(url)) return url
	const hash = url.indexOf('#')
	const [head, tail] = hash < 0 ? [url, ''] : [url.slice(0, hash), url.slice(hash)]
	return `${head}${head.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}${tail}`
}

// The token is only sent to the connected server, never other hosts
export async function serverFetch(pathOrUrl: string, init: RequestInit = {}): Promise<Response> {
	const url = serverUrl(pathOrUrl)
	if (!isServerUrl(url)) return fetch(url, init)
	const base = serverBase()
	const headers = new Headers(init.headers)
	for (const [k, v] of Object.entries(authHeaders())) if (!headers.has(k)) headers.set(k, v)
	const res = await fetch(url, { ...init, headers })
	if (res.status === 401) handleUnauthorized(base)
	return res
}

// For <img> and CSS backgrounds, which can't send the auth header.
export function serverImageUrl(pathOrUrl: string | null | undefined): string {
	return pathOrUrl ? withServerAuth(serverUrl(pathOrUrl)) : ''
}
