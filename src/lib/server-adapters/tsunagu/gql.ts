import { gql } from '#lib/graphql/client.ts'
import { appState } from '#lib/state/app.svelte.ts'

/** The server Moku is connected to (resolved at boot, so it follows the bundled backend's real port
 *  and, in the WebUI, the server that served the page), without a trailing slash. */
export function baseUrl(): string {
	return appState.serverUrl.replace(/\/+$/, '')
}

export { gql }
