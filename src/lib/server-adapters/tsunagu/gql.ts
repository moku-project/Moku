import { gql as request, GraphQLError } from '#lib/graphql/client.ts'
import { appState } from '#lib/state/app.svelte.ts'

export function baseUrl(): string {
	return appState.serverUrl.replace(/\/+$/, '')
}

export function gql<T>(query: string, variables?: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
	return request<T>(query, variables, baseUrl(), signal)
}

const LIBRARY_PAGE = 500

export async function allLibraryPages<T>(query: string, variables: Record<string, unknown> = {}): Promise<T[]> {
	const out: T[] = []
	for (let offset = 0; ; offset += LIBRARY_PAGE) {
		const data = await gql<{ library: { items: T[]; hasMore: boolean } }>(query, { ...variables, limit: LIBRARY_PAGE, offset })
		out.push(...data.library.items)
		if (!data.library.hasMore || data.library.items.length === 0) return out
	}
}

export function isValidationError(e: unknown): boolean {
	return e instanceof GraphQLError && e.code === 'GRAPHQL_VALIDATION_FAILED'
}

const rejected = new Set<string>()

// Older servers reject newer fields and arguments; once one does, ask it the older way from then on.
export async function withFallback<T>(feature: string, newer: () => Promise<T>, older: () => Promise<T>): Promise<T> {
	const key = `${baseUrl()} ${feature}`
	if (rejected.has(key)) return older()
	try {
		return await newer()
	} catch (e) {
		if (!isValidationError(e)) throw e
		rejected.add(key)
		return older()
	}
}

export function absoluteServerUrl(url: string): string {
	return url.startsWith('http') ? url : `${baseUrl()}${url}`
}
