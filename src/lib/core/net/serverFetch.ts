import { appState } from '#lib/state/app.svelte.ts'
import { authHeaders, currentToken, handleUnauthorized } from '#lib/state/auth.svelte.ts'

function serverBase(): string {
	return appState.serverUrl.replace(/\/+$/, '')
}

/** Whether `url` points at the server Moku is connected to. */
export function isServerUrl(url: string): boolean {
	const base = serverBase()
	return !!base && (url === base || url.startsWith(`${base}/`) || url.startsWith(`${base}?`))
}

/** A server path ("/content/…") made absolute; absolute URLs pass through. */
export function serverUrl(pathOrUrl: string): string {
	return /^[a-z][a-z0-9+.-]*:/i.test(pathOrUrl) ? pathOrUrl : `${serverBase()}${pathOrUrl}`
}

/** For elements that can't send headers (<img>, <video>, <track>). */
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

/** Other hosts are fetched without the token so it never leaves the server. */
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
