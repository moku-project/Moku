import { gql, withFallback } from './gql'
import { EXTENSION_FIELDS } from './fields'
import type { ContentType, Extension } from '#lib/server-adapters/types.ts'
import { canonicalLang } from '#lib/core/lang.ts'
import { serverFetch } from '#lib/core/net/serverFetch.ts'

const normExt = (e: Extension): Extension => ({ ...e, lang: canonicalLang(e.lang) })
const normExts = (list: Extension[] | null | undefined): Extension[] => (list ?? []).map(normExt)

export interface ExtensionPage {
	items: Extension[]
	total: number
	languages: string[]
}

export interface ExtensionQuery {
	repositoryId?: string
	query?: string
	contentType?: ContentType
	lang?: string
	installed?: boolean
	limit?: number
	offset?: number
}

export const extensions = {
	async extensions(opts: ExtensionQuery = {}): Promise<ExtensionPage> {
		const data = await gql<{ extensions: ExtensionPage }>(
			`query Extensions($repositoryId: ID, $query: String, $contentType: ContentType, $lang: String, $installed: Boolean, $limit: Int, $offset: Int) {
				extensions(repositoryId: $repositoryId, query: $query, contentType: $contentType, lang: $lang, installed: $installed, limit: $limit, offset: $offset) {
					items { ${EXTENSION_FIELDS} }
					total
					languages
				}
			}`,
			opts as Record<string, unknown>
		)
		return {
			...data.extensions,
			items: normExts(data.extensions.items),
			languages: Array.from(new Set((data.extensions.languages ?? []).map(canonicalLang))).sort(),
		}
	},

	async availableExtensions(repositoryId: string): Promise<Extension[]> {
		const data = await gql<{ availableExtensions: Extension[] }>(
			`query AvailableExtensions($repositoryId: ID!) {
				availableExtensions(repositoryId: $repositoryId) { ${EXTENSION_FIELDS} }
			}`,
			{ repositoryId }
		)
		return normExts(data.availableExtensions)
	},

	async installedExtensions(): Promise<Extension[]> {
		const data = await gql<{ installedExtensions: Extension[] }>(
			`query InstalledExtensions { installedExtensions { ${EXTENSION_FIELDS} } }`
		)
		return normExts(data.installedExtensions)
	},

	async extensionSources(packageName: string): Promise<Extension[]> {
		return withFallback('extensionSources', async () => {
			const data = await gql<{ extensionSources: Extension[] }>(
				`query ExtensionSources($packageName: String!) {
					extensionSources(packageName: $packageName) { ${EXTENSION_FIELDS} }
				}`,
				{ packageName }
			)
			return normExts(data.extensionSources)
		}, async () => [])
	},

	async setExtensionEnabled(packageName: string, enabled: boolean): Promise<Extension> {
		const data = await gql<{ setExtensionEnabled: Extension }>(
			`mutation SetExtensionEnabled($packageName: String!, $enabled: Boolean!) {
				setExtensionEnabled(packageName: $packageName, enabled: $enabled) { ${EXTENSION_FIELDS} }
			}`,
			{ packageName, enabled }
		)
		return normExt(data.setExtensionEnabled)
	},

	async installExtension(packageName: string): Promise<Extension> {
		const data = await gql<{ installExtension: Extension }>(
			`mutation InstallExtension($packageName: String!) {
				installExtension(packageName: $packageName) { ${EXTENSION_FIELDS} }
			}`,
			{ packageName }
		)
		return normExt(data.installExtension)
	},

	async uninstallExtension(packageName: string): Promise<Extension> {
		const data = await gql<{ uninstallExtension: Extension }>(
			`mutation UninstallExtension($packageName: String!) {
				uninstallExtension(packageName: $packageName) { ${EXTENSION_FIELDS} }
			}`,
			{ packageName }
		)
		return normExt(data.uninstallExtension)
	},

	async updateExtension(packageName: string): Promise<Extension> {
		const data = await gql<{ updateExtension: Extension }>(
			`mutation UpdateExtension($packageName: String!) {
				updateExtension(packageName: $packageName) { ${EXTENSION_FIELDS} }
			}`,
			{ packageName }
		)
		return normExt(data.updateExtension)
	},

	async installExternalExtension(url: string): Promise<Extension> {
		const data = await gql<{ installExternalExtension: Extension }>(
			`mutation InstallExternalExtension($url: String!) {
				installExternalExtension(url: $url) { ${EXTENSION_FIELDS} }
			}`,
			{ url }
		)
		return normExt(data.installExternalExtension)
	},

	async installExtensionFile(name: string, bytes: Uint8Array): Promise<{ packageName: string; name: string }> {
		const form = new FormData()
		form.append('file', new Blob([bytes as Uint8Array<ArrayBuffer>]), name)
		const res = await serverFetch('/api/extensions/install-file', {
			method: 'POST',
			body: form,
		})
		if (!res.ok) throw new Error((await res.text()).trim() || `HTTP ${res.status}`)
		return res.json()
	},
}
