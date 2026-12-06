import { gql } from '#lib/graphql/client.ts'
import { appState } from '#lib/state/app.svelte.ts'

/** The server Moku is connected to (resolved at boot, so it follows the bundled backend's real port
 *  and, in the WebUI, the server that served the page), without a trailing slash. */
export function baseUrl(): string {
	return appState.serverUrl.replace(/\/+$/, '')
}

export { gql }

const LIBRARY_PAGE = 500

/**
 * Every title a `library` query matches, fetched a page at a time. `query` takes `$limit` and `$offset`
 * and asks for `hasMore`. One request with a fixed limit used to cut libraries off at 1,000 titles.
 */
export async function allLibraryPages<T>(query: string, variables: Record<string, unknown> = {}): Promise<T[]> {
	const out: T[] = []
	for (let offset = 0; ; offset += LIBRARY_PAGE) {
		const data = await gql<{ library: { items: T[]; hasMore: boolean } }>(
			query, { ...variables, limit: LIBRARY_PAGE, offset }, baseUrl(),
		)
		out.push(...data.library.items)
		if (!data.library.hasMore || data.library.items.length === 0) return out
	}
}
