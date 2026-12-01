import { gql } from '#lib/graphql/client.ts'
import { appState } from '#lib/state/app.svelte.ts'

export function baseUrl(): string {
	return appState.serverUrl
}

export { gql }
