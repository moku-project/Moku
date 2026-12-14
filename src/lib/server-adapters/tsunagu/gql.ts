import { gql } from '#lib/graphql/client.ts'
import { appState } from '#lib/state/app.svelte.ts'

export function baseUrl(): string {
	return appState.serverUrl.replace(/\/+$/, '')
}

export { gql }

const LIBRARY_PAGE = 500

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
