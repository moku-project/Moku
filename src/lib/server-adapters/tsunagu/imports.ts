import { gql } from './gql'
import { EXTENSION_FIELDS } from './fields'
import { serverFetch } from '#lib/core/net/serverFetch.ts'
import type { ContentType, ImportItem, ImportJob, ImportOutcome, ImportPlan } from '#lib/server-adapters/types.ts'

const JOB_FIELDS = `
	id kind label state error createdAt finishedAt total done
	plans { ready library extension search skip }
	outcomes { imported merged trackerOnly skipped failed }
	missingRepos
	missingExtensions { packageName name titles }
	missingTrackers { trackerKey name titles }
	searchSources { ${EXTENSION_FIELDS} }
	keepUnmatched
`
const ITEM_FIELDS = `index title contentType coverUrl plan planDetail outcome error foundOn mediaId`

function jobMutation(name: string, args = '$id: ID!', pass = 'id: $id') {
	return async (variables: Record<string, unknown>): Promise<ImportJob> => {
		const data = await gql<Record<string, ImportJob>>(
			`mutation ${name[0].toUpperCase()}${name.slice(1)}(${args}) { ${name}(${pass}) { ${JOB_FIELDS} } }`,
			variables,
		)
		return data[name]
	}
}

const addRepos   = jobMutation('addImportRepos')
const installAll = jobMutation('installImportExtensions')
const refresh    = jobMutation('refreshImport')
const cancel     = jobMutation('cancelImport')
const run        = jobMutation('runImport', '$id: ID!, $keepUnmatched: Boolean!, $searchSources: [ID!]', 'id: $id, keepUnmatched: $keepUnmatched, searchSources: $searchSources')
const startMihon = jobMutation('startMihonImport', '$backupName: String!', 'backupName: $backupName')
const startTracker = jobMutation('startTrackerImport', '$trackerKey: String!, $contentType: ContentType!, $statuses: [Int!]', 'trackerKey: $trackerKey, contentType: $contentType, statuses: $statuses')

export const imports = {
	async importJobs(): Promise<ImportJob[]> {
		const data = await gql<{ imports: ImportJob[] }>(`query Imports { imports { ${JOB_FIELDS} } }`)
		return data.imports
	},

	async importJob(id: string): Promise<ImportJob | null> {
		const data = await gql<{ import: ImportJob | null }>(`query Import($id: ID!) { import(id: $id) { ${JOB_FIELDS} } }`, { id })
		return data.import
	},

	async importItems(id: string, filter: { plan?: ImportPlan; outcome?: ImportOutcome; offset: number; limit: number }): Promise<{ items: ImportItem[]; total: number }> {
		const data = await gql<{ import: { items: { items: ImportItem[]; total: number } } | null }>(
			`query ImportItems($id: ID!, $plan: ImportPlan, $outcome: ImportOutcome, $offset: Int, $limit: Int) {
				import(id: $id) { items(plan: $plan, outcome: $outcome, offset: $offset, limit: $limit) { total items { ${ITEM_FIELDS} } } }
			}`,
			{ id, ...filter },
		)
		return data.import?.items ?? { items: [], total: 0 }
	},

	async uploadMihonBackup(name: string, bytes: Uint8Array): Promise<string> {
		const form = new FormData()
		form.append('file', new Blob([bytes as Uint8Array<ArrayBuffer>]), name)
		const res = await serverFetch('/api/imports/mihon', { method: 'POST', body: form })
		if (!res.ok) throw new Error((await res.text()).trim())
		return ((await res.json()) as { id: string }).id
	},

	startMihonImport: (backupName: string) => startMihon({ backupName }),
	startTrackerImport: (trackerKey: string, contentType: ContentType, statuses: number[]) => startTracker({ trackerKey, contentType, statuses }),
	addImportRepos: (id: string) => addRepos({ id }),
	installImportExtensions: (id: string) => installAll({ id }),
	refreshImport: (id: string) => refresh({ id }),
	runImport: (id: string, keepUnmatched: boolean, searchSources: string[] | null) => run({ id, keepUnmatched, searchSources }),
	cancelImport: (id: string) => cancel({ id }),

	async deleteImport(id: string): Promise<boolean> {
		const data = await gql<{ deleteImport: boolean }>(`mutation DeleteImport($id: ID!) { deleteImport(id: $id) }`, { id })
		return data.deleteImport
	},
}
