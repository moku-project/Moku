import { gql, baseUrl } from './gql'
import { GraphQLError } from '#lib/graphql/client.ts'

export interface SyncPeer {
	node: string
	name: string
	address: string | null
	lastSeenAt: string | null
	online: boolean
}

export interface SyncMissingExtension {
	packageName: string
	name: string
	lang: string
	contentType: string
	repository: string
	available: boolean
	titles: number
	examples: string[]
}

export interface SyncStatus {
	node: string
	name: string | null
	peers: SyncPeer[]
	pendingTitles: number
	addresses: string[]
	missingExtensions: SyncMissingExtension[]
	syncPort?: number | null
	listenProblem?: string | null
	firewall?: SyncFirewall | null
}

export interface SyncFirewall {
	blocked: boolean
	canAllow: boolean
	nixos: boolean
}

export interface SyncNearbyDevice {
	node: string
	name: string
	address: string
	addresses?: string[]
	paired: boolean
}

export interface SyncPairPreview {
	node: string
	name: string
	titles: number
	newTitles: number
	sentTitles: number
	folders: number
	readChapters: number
	mergingFolders: string[]
	address?: string | null
}

// Servers before 0.8.2 reject the newer sync fields and arguments.
const oldServers = new Set<string>()

function rejectsNewFields(e: unknown): boolean {
	// Only a schema validation failure: a real error can mention addresses too ("none of its addresses answered").
	return e instanceof GraphQLError && e.code === 'GRAPHQL_VALIDATION_FAILED' && /addresses|syncPort|listenProblem|firewall/.test(e.message)
}

async function withFallback<T>(newer: () => Promise<T>, older: () => Promise<T>): Promise<T> {
	const server = baseUrl()
	if (oldServers.has(server)) return older()
	try {
		return await newer()
	} catch (e) {
		if (!rejectsNewFields(e)) throw e
		oldServers.add(server)
		return older()
	}
}

const STATUS_NEW = `syncPort listenProblem firewall { blocked canAllow nixos }`
const STATUS = `node name pendingTitles addresses
	peers { node name address lastSeenAt online }
	missingExtensions { packageName name lang contentType repository available titles examples }`

export const sync = {
	async syncStatus(): Promise<SyncStatus> {
		const run = (fields: string) =>
			gql<{ syncStatus: SyncStatus }>(`query SyncStatus { syncStatus { ${fields} } }`, undefined, baseUrl()).then(d => d.syncStatus)
		return withFallback(() => run(`${STATUS} ${STATUS_NEW}`), () => run(STATUS))
	},

	async syncNearby(): Promise<SyncNearbyDevice[]> {
		const run = (fields: string) =>
			gql<{ syncNearby: SyncNearbyDevice[] }>(`query SyncNearby { syncNearby { ${fields} } }`, undefined, baseUrl()).then(d => d.syncNearby)
		return withFallback(() => run('node name address addresses paired'), () => run('node name address paired'))
	},

	async setSyncDeviceName(name: string): Promise<SyncStatus> {
		const data = await gql<{ setSyncDeviceName: SyncStatus }>(
			`mutation SetSyncDeviceName($name: String!) { setSyncDeviceName(name: $name) { ${STATUS} } }`,
			{ name },
			baseUrl(),
		)
		return data.setSyncDeviceName
	},

	async createSyncPairingCode(): Promise<{ code: string; expiresAt: string }> {
		const data = await gql<{ createSyncPairingCode: { code: string; expiresAt: string } }>(
			`mutation CreateSyncPairingCode { createSyncPairingCode { code expiresAt } }`,
			undefined,
			baseUrl(),
		)
		return data.createSyncPairingCode
	},

	async previewSyncPeer(address: string, code: string, addresses: string[] = []): Promise<SyncPairPreview> {
		const fields = 'node name titles newTitles sentTitles folders readChapters mergingFolders'
		const older = () =>
			gql<{ previewSyncPeer: SyncPairPreview }>(
				`mutation PreviewSyncPeer($address: String!, $code: String!) { previewSyncPeer(address: $address, code: $code) { ${fields} } }`,
				{ address, code },
				baseUrl(),
			).then(d => d.previewSyncPeer)
		if (addresses.length < 2) return older()
		return withFallback(
			() =>
				gql<{ previewSyncPeer: SyncPairPreview }>(
					`mutation PreviewSyncPeer($address: String!, $code: String!, $addresses: [String!]) {
						previewSyncPeer(address: $address, code: $code, addresses: $addresses) { ${fields} address }
					}`,
					{ address, code, addresses },
					baseUrl(),
				).then(d => d.previewSyncPeer),
			older,
		)
	},

	async connectSyncPeer(address: string, code: string, node: string, addresses: string[] = []): Promise<SyncPeer> {
		const fields = 'node name address lastSeenAt online'
		const older = () =>
			gql<{ connectSyncPeer: SyncPeer }>(
				`mutation ConnectSyncPeer($address: String!, $code: String!, $node: ID!) {
					connectSyncPeer(address: $address, code: $code, node: $node) { ${fields} }
				}`,
				{ address, code, node },
				baseUrl(),
			).then(d => d.connectSyncPeer)
		if (addresses.length < 2) return older()
		return withFallback(
			() =>
				gql<{ connectSyncPeer: SyncPeer }>(
					`mutation ConnectSyncPeer($address: String!, $code: String!, $node: ID!, $addresses: [String!]) {
						connectSyncPeer(address: $address, code: $code, node: $node, addresses: $addresses) { ${fields} }
					}`,
					{ address, code, node, addresses },
					baseUrl(),
				).then(d => d.connectSyncPeer),
			older,
		)
	},

	async removeSyncPeer(node: string): Promise<SyncStatus> {
		const data = await gql<{ removeSyncPeer: SyncStatus }>(
			`mutation RemoveSyncPeer($node: ID!) { removeSyncPeer(node: $node) { ${STATUS} } }`,
			{ node },
			baseUrl(),
		)
		return data.removeSyncPeer
	},

	async syncNow(): Promise<SyncStatus> {
		const data = await gql<{ syncNow: SyncStatus }>(`mutation SyncNow { syncNow { ${STATUS} } }`, undefined, baseUrl())
		return data.syncNow
	},

	async allowSyncFirewall(): Promise<SyncStatus> {
		const data = await gql<{ allowSyncFirewall: SyncStatus }>(`mutation AllowSyncFirewall { allowSyncFirewall { ${STATUS} ${STATUS_NEW} } }`, undefined, baseUrl())
		return data.allowSyncFirewall
	},

	async installSyncExtension(packageName: string): Promise<void> {
		await gql(
			`mutation InstallSyncExtension($packageName: String!) { installSyncExtension(packageName: $packageName) { id } }`,
			{ packageName },
			baseUrl(),
		)
	},
}
