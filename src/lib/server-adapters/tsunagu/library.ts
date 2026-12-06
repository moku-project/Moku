import { gql, baseUrl } from './gql'
import { GraphQLError } from '#lib/graphql/client.ts'
import type { ContentType, LibraryEntry, Chapter, MediaMetadata, MetadataCandidate, DuplicateTitle } from '#lib/server-adapters/types.ts'

const SOURCE_FIELDS = `id kind extensionId extensionName packageName externalId title coverUrl active priority chapterCount available extensionRemovedAt chaptersSyncedAt addedAt`

// Servers before title sources reject the sources fields; each server's answer is remembered so the
// title query only falls back once.
const sourcesSupport = new Map<string, boolean>()

function isValidationError(e: unknown): boolean {
	return e instanceof GraphQLError && e.code === 'GRAPHQL_VALIDATION_FAILED'
}

export interface MigrationItemInput {
	mediaId: string
	toExtensionId: string
	toExternalId: string
}

export type MigrationItemState = 'PENDING' | 'MIGRATING' | 'MIGRATED' | 'FAILED' | 'SKIPPED'

export interface MigrationItem {
	mediaId: string
	title: string
	state: MigrationItemState
	error: string | null
	newMediaId: string | null
	fromExtensionId: string | null
	fromExternalId: string | null
	toExtensionId: string
	toExternalId: string
}

/** A bulk source migration running on the server; it finishes even if the window closes or crashes. */
export interface MigrationJob {
	id: string
	running: boolean
	cancelled: boolean
	total: number
	done: number
	failed: number
	items: MigrationItem[]
}

const MIGRATION_JOB = `id running cancelled total done failed
	items { mediaId title state error newMediaId fromExtensionId fromExternalId toExtensionId toExternalId }`

const METADATA_FIELDS = `mediaId provider providerId url coverUrl malId malUrl confidence locked matchedAt`

const LIST_ITEM_FIELDS = `
	id extensionId extensionName externalId contentType title inLibrary
	thumbnailUrl description status extensionRemovedAt addedAt sourceName
	unreadCount downloadCount: downloadedCount chapterCount downloadFolderPath
	latestChapter { number uploadedAt }
	genres tags
	metadata { coverUrl }
	trackLinks {
		id mediaId trackerKey remoteId title url
		status statusName lastChapterRead totalChapters score
	}
	folders { id }
	source { id }
`

export const library = {
	async library(contentType?: ContentType): Promise<LibraryEntry[]> {
		const data = await gql<{ library: { items: LibraryEntry[] } }>(
			`query Library($filter: LibraryFilter) {
				library(filter: $filter, limit: 1000) { items { ${LIST_ITEM_FIELDS} } }
			}`,
			{ filter: contentType ? { contentType } : undefined },
			baseUrl()
		)
		return data.library.items
	},

	async orphanedDownloads(contentType?: ContentType): Promise<LibraryEntry[]> {
		const data = await gql<{ library: { items: LibraryEntry[] } }>(
			`query OrphanedDownloads($filter: LibraryFilter) {
				library(filter: $filter, limit: 1000) { items { ${LIST_ITEM_FIELDS} } }
			}`,
			{ filter: { ...(contentType ? { contentType } : {}), inLibrary: false, downloadedOnly: true } },
			baseUrl()
		)
		return data.library.items
	},

	async rescanLocalMedia(): Promise<Array<{ id: string; title: string; contentType: ContentType; chapterCount: number }>> {
		const data = await gql<{ rescanLocalMedia: Array<{ id: string; title: string; contentType: ContentType; chapterCount: number }> }>(
			`mutation RescanLocalMedia {
				rescanLocalMedia { id title contentType inLibrary chapterCount thumbnailUrl }
			}`,
			undefined,
			baseUrl()
		)
		return data.rescanLocalMedia
	},

	async renameLocalSeries(mediaId: string, newTitle: string): Promise<boolean> {
		await gql<{ renameLocalSeries: { id: string } }>(
			`mutation RenameLocalSeries($mediaId: ID!, $newTitle: String!) {
				renameLocalSeries(mediaId: $mediaId, newTitle: $newTitle) { id }
			}`,
			{ mediaId, newTitle },
			baseUrl()
		)
		return true
	},

	async deleteLocalSeries(mediaId: string): Promise<boolean> {
		const data = await gql<{ deleteLocalSeries: boolean }>(
			`mutation DeleteLocalSeries($mediaId: ID!) {
				deleteLocalSeries(mediaId: $mediaId)
			}`,
			{ mediaId },
			baseUrl()
		)
		return data.deleteLocalSeries
	},

	async libraryEntry(id: string): Promise<LibraryEntry | null> {
		const server = baseUrl()
		const withSources = sourcesSupport.get(server) !== false
		try {
			const entry = await this.queryLibraryEntry(id, withSources)
			if (withSources) sourcesSupport.set(server, true)
			return entry
		} catch (e) {
			if (!withSources || !isValidationError(e)) throw e
			sourcesSupport.set(server, false)
			return this.queryLibraryEntry(id, false)
		}
	},

	/** Whether the server keeps several sources per title. Known after the first title query. */
	supportsSources(): boolean {
		return sourcesSupport.get(baseUrl()) === true
	},

	async queryLibraryEntry(id: string, withSources: boolean): Promise<LibraryEntry | null> {
		const data = await gql<{ media: LibraryEntry | null }>(
			`query Media($id: ID!) {
				media(id: $id) {
					id extensionId extensionName externalId contentType title inLibrary
					thumbnailUrl hasCoverOverride description status author artist genres tags extensionRemovedAt addedAt sourceName
					unreadCount downloadCount: downloadedCount downloadFolderPath
					source { id repositoryId packageName name displayName version contentType lang iconUrl isNsfw supportsLatest apkUrl jarUrl jarPath installed enabled discoveredAt installedAt installedVersion needsUpdate }
					chapters {
						id mediaId externalId title number scanlator sourceOrder uploadedAt completed downloaded pageCount pdfSource
					}
					readingProgress {
						id mediaId chapterId progress completed positionSeconds durationSeconds updatedAt
					}
					folders { id name kind systemKey parentFolderId sortOrder includeInUpdate includeInDownload }
					trackLinks {
						id mediaId trackerKey remoteId title url
						status statusName lastChapterRead totalChapters score
						startedAt finishedAt private lastSyncedAt
					}
					metadata { ${METADATA_FIELDS} }
					${withSources ? `sources { ${SOURCE_FIELDS} } names { name origin kind }` : ''}
				}
			}`,
			{ id },
			baseUrl()
		)
		return data.media
	},

	async setInLibrary(mediaId: string, inLibrary: boolean): Promise<LibraryEntry> {
		const data = await gql<{ setInLibrary: LibraryEntry }>(
			`mutation SetInLibrary($mediaId: ID!, $inLibrary: Boolean!) {
				setInLibrary(mediaId: $mediaId, inLibrary: $inLibrary) {
					id extensionId extensionName externalId contentType title thumbnailUrl description status addedAt
					unreadCount downloadCount: downloadedCount
					source { id repositoryId packageName name displayName version contentType lang iconUrl isNsfw supportsLatest apkUrl jarUrl jarPath installed enabled discoveredAt installedAt installedVersion needsUpdate }
				}
			}`,
			{ mediaId, inLibrary },
			baseUrl()
		)
		return data.setInLibrary
	},

	addToLibrary(mediaId: string): Promise<LibraryEntry> {
		return this.setInLibrary(mediaId, true)
	},

	/** Starts a bulk migration that runs on the server; null from servers older than 0.8.2, which lack it. */
	async startMigration(items: MigrationItemInput[]): Promise<MigrationJob | null> {
		try {
			const data = await gql<{ startMigration: MigrationJob }>(
				`mutation StartMigration($items: [MigrationItemInput!]!) { startMigration(items: $items) { ${MIGRATION_JOB} } }`,
				{ items },
				baseUrl(),
			)
			return data.startMigration
		} catch (e) {
			if (e instanceof GraphQLError && e.code === 'GRAPHQL_VALIDATION_FAILED') return null
			throw e
		}
	},

	/** The running or last bulk migration; null when there is none or the server predates them. */
	async migrationJob(): Promise<MigrationJob | null> {
		try {
			const data = await gql<{ migrationJob: MigrationJob | null }>(`query MigrationJob { migrationJob { ${MIGRATION_JOB} } }`, undefined, baseUrl())
			return data.migrationJob
		} catch (e) {
			if (e instanceof GraphQLError && e.code === 'GRAPHQL_VALIDATION_FAILED') return null
			throw e
		}
	},

	async cancelMigration(): Promise<void> {
		await gql(`mutation CancelMigration { cancelMigration { id } }`, undefined, baseUrl())
	},

	async migrateMedia(fromMediaId: string, toExtensionId: string, toExternalId: string): Promise<LibraryEntry> {
		const data = await gql<{ migrateMedia: LibraryEntry }>(
			`mutation MigrateMedia($fromMediaId: ID!, $toExtensionId: ID!, $toExternalId: String!) {
				migrateMedia(fromMediaId: $fromMediaId, toExtensionId: $toExtensionId, toExternalId: $toExternalId) {
					id extensionId extensionName externalId contentType title thumbnailUrl description status addedAt
					unreadCount downloadCount: downloadedCount
					chapters { id number }
					source { id repositoryId packageName name displayName version contentType lang iconUrl isNsfw supportsLatest apkUrl jarUrl jarPath installed enabled discoveredAt installedAt installedVersion needsUpdate }
				}
			}`,
			{ fromMediaId, toExtensionId, toExternalId },
			baseUrl()
		)
		return data.migrateMedia
	},

	/**
	 * Adds an entry from a source to a title; an entry that is already another title merges it in. A title
	 * matched to a different work is refused with code DIFFERENT_WORKS unless force is set.
	 */
	async addMediaSource(mediaId: string, extensionId: string, externalId: string, makeActive = false, force = false): Promise<LibraryEntry> {
		const data = await gql<{ addMediaSource: LibraryEntry }>(
			`mutation AddMediaSource($mediaId: ID!, $extensionId: ID!, $externalId: String!, $makeActive: Boolean, $force: Boolean) {
				addMediaSource(mediaId: $mediaId, extensionId: $extensionId, externalId: $externalId, makeActive: $makeActive, force: $force) { id }
			}`,
			{ mediaId, extensionId, externalId, makeActive, force },
			baseUrl(),
		)
		return data.addMediaSource
	},

	async setActiveMediaSource(sourceId: string): Promise<void> {
		await gql(`mutation SetActiveMediaSource($sourceId: ID!) { setActiveMediaSource(sourceId: $sourceId) { id } }`, { sourceId }, baseUrl())
	},

	async reorderMediaSources(mediaId: string, sourceIds: string[]): Promise<void> {
		await gql(
			`mutation ReorderMediaSources($mediaId: ID!, $sourceIds: [ID!]!) { reorderMediaSources(mediaId: $mediaId, sourceIds: $sourceIds) { id } }`,
			{ mediaId, sourceIds },
			baseUrl(),
		)
	},

	/** Detaches a source with its chapters and their downloads. */
	async removeMediaSource(sourceId: string): Promise<void> {
		await gql(`mutation RemoveMediaSource($sourceId: ID!) { removeMediaSource(sourceId: $sourceId) { id } }`, { sourceId }, baseUrl())
	},

	/** Moves a source out into a title of its own and returns that title's id. */
	async splitMediaSource(sourceId: string): Promise<string> {
		const data = await gql<{ splitMediaSource: { id: string } }>(
			`mutation SplitMediaSource($sourceId: ID!) { splitMediaSource(sourceId: $sourceId) { id } }`,
			{ sourceId },
			baseUrl(),
		)
		return data.splitMediaSource.id
	},

	/** Folds one title into another; titles matched to different works only with force (DIFFERENT_WORKS). */
	async mergeMedia(intoMediaId: string, fromMediaId: string, force = false): Promise<void> {
		await gql(
			`mutation MergeMedia($intoMediaId: ID!, $fromMediaId: ID!, $force: Boolean) { mergeMedia(intoMediaId: $intoMediaId, fromMediaId: $fromMediaId, force: $force) { id } }`,
			{ intoMediaId, fromMediaId, force },
			baseUrl(),
		)
	},

	/** Library titles that look like the same work as a title, certain ones (same metadata entry) first. */
	async duplicateTitles(mediaId: string, limit = 10): Promise<DuplicateTitle[]> {
		const data = await gql<{ duplicateTitles: { media: { id: string; title: string }; certain: boolean; score: number }[] }>(
			`query DuplicateTitles($mediaId: ID!, $limit: Int) { duplicateTitles(mediaId: $mediaId, limit: $limit) { media { id title } certain score } }`,
			{ mediaId, limit },
			baseUrl(),
		)
		return data.duplicateTitles.map(d => ({ mediaId: d.media.id, title: d.media.title, certain: d.certain, score: d.score }))
	},

	/** Records that two titles aren't the same work, so they aren't suggested again. */
	async dismissDuplicate(mediaId: string, otherMediaId: string): Promise<void> {
		await gql(
			`mutation DismissDuplicate($mediaId: ID!, $otherMediaId: ID!) { dismissDuplicate(mediaId: $mediaId, otherMediaId: $otherMediaId) }`,
			{ mediaId, otherMediaId },
			baseUrl(),
		)
	},

	async syncChapters(libraryEntryId: string): Promise<Chapter[]> {
		const data = await gql<{ syncChapters: Chapter[] }>(
			`mutation SyncChapters($mediaId: ID!) {
				syncChapters(mediaId: $mediaId) {
					id mediaId externalId title number scanlator sourceOrder uploadedAt completed downloaded pageCount pdfSource
				}
			}`,
			{ mediaId: libraryEntryId },
			baseUrl()
		)
		return data.syncChapters
	},

	async removeFromLibrary(mediaId: string): Promise<boolean> {
		await this.setInLibrary(mediaId, false)
		return true
	},

	async refreshMetadata(libraryEntryId: string, syncChapters: boolean = false): Promise<LibraryEntry> {
		const data = await gql<{ refreshMetadata: LibraryEntry }>(
			`mutation RefreshMetadata($mediaId: ID!, $syncChapters: Boolean) {
				refreshMetadata(mediaId: $mediaId, syncChapters: $syncChapters) {
					id extensionId extensionName externalId contentType title
					thumbnailUrl description status author artist extensionRemovedAt addedAt
					unreadCount downloadCount: downloadedCount
					source { id repositoryId packageName name displayName version contentType lang iconUrl isNsfw supportsLatest apkUrl jarUrl jarPath installed enabled discoveredAt installedAt installedVersion needsUpdate }
				}
			}`,
			{ mediaId: libraryEntryId, syncChapters },
			baseUrl()
		)
		return data.refreshMetadata
	},

	async setMediaCover(mediaId: string, url: string | null): Promise<{ id: string; thumbnailUrl: string | null }> {
		const data = await gql<{ setMediaCover: { id: string; thumbnailUrl: string | null } }>(
			`mutation SetMediaCover($mediaId: ID!, $url: String) {
				setMediaCover(mediaId: $mediaId, url: $url) { id thumbnailUrl }
			}`,
			{ mediaId, url },
			baseUrl()
		)
		return data.setMediaCover
	},

	async refetchMediaCover(mediaId: string): Promise<{ id: string; thumbnailUrl: string | null }> {
		const data = await gql<{ refetchMediaCover: { id: string; thumbnailUrl: string | null } }>(
			`mutation RefetchMediaCover($mediaId: ID!) {
				refetchMediaCover(mediaId: $mediaId) { id thumbnailUrl }
			}`,
			{ mediaId },
			baseUrl()
		)
		return data.refetchMediaCover
	},

	async searchMetadata(query: string, contentType?: ContentType | null): Promise<MetadataCandidate[]> {
		const data = await gql<{ searchMetadata: MetadataCandidate[] }>(
			`query SearchMetadata($query: String!, $contentType: ContentType!) {
				searchMetadata(query: $query, contentType: $contentType) {
					provider providerId title url coverUrl description status genres startYear
				}
			}`,
			{ query, contentType: contentType ?? 'MANGA' },
			baseUrl()
		)
		return data.searchMetadata
	},

	async applyMetadataMatch(mediaId: string, providerId: string, provider: string): Promise<MediaMetadata | null> {
		const data = await gql<{ applyMetadataMatch: { metadata: MediaMetadata | null } }>(
			`mutation ApplyMetadataMatch($mediaId: ID!, $providerId: String!, $provider: String) {
				applyMetadataMatch(mediaId: $mediaId, providerId: $providerId, provider: $provider) {
					id metadata { ${METADATA_FIELDS} }
				}
			}`,
			{ mediaId, providerId, provider },
			baseUrl()
		)
		return data.applyMetadataMatch.metadata
	},

	async refreshMetadataMatch(mediaId: string): Promise<MediaMetadata | null> {
		const data = await gql<{ refreshMetadataMatch: { metadata: MediaMetadata | null } }>(
			`mutation RefreshMetadataMatch($mediaId: ID!) {
				refreshMetadataMatch(mediaId: $mediaId) {
					id metadata { ${METADATA_FIELDS} }
				}
			}`,
			{ mediaId },
			baseUrl()
		)
		return data.refreshMetadataMatch.metadata
	},

	async unlinkMetadata(mediaId: string): Promise<boolean> {
		const data = await gql<{ unlinkMetadata: boolean }>(
			`mutation UnlinkMetadata($mediaId: ID!) {
				unlinkMetadata(mediaId: $mediaId)
			}`,
			{ mediaId },
			baseUrl()
		)
		return !!data.unlinkMetadata
	},
}
