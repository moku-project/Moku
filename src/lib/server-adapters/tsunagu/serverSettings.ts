import { gql, withFallback } from './gql'
import type { ServerSetting, UpdateSettingResult, CloudflareSolver, WebUIStatus, MetadataSource } from '#lib/server-adapters/types.ts'

const FIELDS = `key value default type kind scope source editable description`
const CF_FIELDS = `state downloadProgress error supportedOnPlatform`
const WEBUI_FIELDS = `enabled custom version latestVersion updating lastCheckedAt error`
const SOURCE_FIELDS = `key label site credit creditUrl covers searchable optional enabled
	download { running step progress everyDays lastImportedAt nextRunAt matched error skipped keep kept size }`

export const serverSettings = {
	async serverSettings(): Promise<ServerSetting[]> {
		const data = await gql<{ serverSettings: ServerSetting[] }>(
			`query ServerSettings { serverSettings { ${FIELDS} } }`,
		)
		return data.serverSettings
	},

	async updateServerSetting(key: string, value: string): Promise<UpdateSettingResult> {
		const data = await gql<{ updateServerSetting: UpdateSettingResult }>(
			`mutation UpdateServerSetting($key: String!, $value: String!) {
				updateServerSetting(key: $key, value: $value) {
					setting { ${FIELDS} }
					restartRequired
				}
			}`,
			{ key, value },
		)
		return data.updateServerSetting
	},

	async cloudflareSolver(): Promise<CloudflareSolver> {
		const data = await gql<{ cloudflareSolver: CloudflareSolver }>(
			`query CloudflareSolver { cloudflareSolver { ${CF_FIELDS} } }`,
		)
		return data.cloudflareSolver
	},

	async installCloudflareSolver(): Promise<CloudflareSolver> {
		const data = await gql<{ installCloudflareSolver: CloudflareSolver }>(
			`mutation InstallCloudflareSolver { installCloudflareSolver { ${CF_FIELDS} } }`,
		)
		return data.installCloudflareSolver
	},

	async uninstallCloudflareSolver(): Promise<CloudflareSolver> {
		const data = await gql<{ uninstallCloudflareSolver: CloudflareSolver }>(
			`mutation UninstallCloudflareSolver { uninstallCloudflareSolver { ${CF_FIELDS} } }`,
		)
		return data.uninstallCloudflareSolver
	},

	async webUI(): Promise<WebUIStatus | null> {
		try {
			const data = await gql<{ webUI: WebUIStatus }>(`query WebUI { webUI { ${WEBUI_FIELDS} } }`)
			return data.webUI
		} catch {
			return null
		}
	},

	async updateWebUI(): Promise<WebUIStatus> {
		const data = await gql<{ updateWebUI: WebUIStatus }>(`mutation UpdateWebUI { updateWebUI { ${WEBUI_FIELDS} } }`)
		return data.updateWebUI
	},

	// Servers from before metadata sources have none to list.
	metadataSources(): Promise<MetadataSource[]> {
		return withFallback('metadataSources',
			async () => (await gql<{ metadataSources: MetadataSource[] }>(`query MetadataSources { metadataSources { ${SOURCE_FIELDS} } }`)).metadataSources,
			async () => [],
		)
	},

	async setMetadataSourceEnabled(key: string, enabled: boolean): Promise<MetadataSource> {
		const data = await gql<{ setMetadataSourceEnabled: MetadataSource }>(
			`mutation SetMetadataSourceEnabled($key: String!, $enabled: Boolean!) { setMetadataSourceEnabled(key: $key, enabled: $enabled) { ${SOURCE_FIELDS} } }`,
			{ key, enabled },
		)
		return data.setMetadataSourceEnabled
	},

	async setMetadataSourceKeep(key: string, keep: boolean): Promise<MetadataSource> {
		const data = await gql<{ setMetadataSourceKeep: MetadataSource }>(
			`mutation SetMetadataSourceKeep($key: String!, $keep: Boolean!) { setMetadataSourceKeep(key: $key, keep: $keep) { ${SOURCE_FIELDS} } }`,
			{ key, keep },
		)
		return data.setMetadataSourceKeep
	},

	async runMetadataDownload(key: string): Promise<MetadataSource> {
		const data = await gql<{ runMetadataDownload: MetadataSource }>(
			`mutation RunMetadataDownload($key: String!) { runMetadataDownload(key: $key) { ${SOURCE_FIELDS} } }`,
			{ key },
		)
		return data.runMetadataDownload
	},
}
