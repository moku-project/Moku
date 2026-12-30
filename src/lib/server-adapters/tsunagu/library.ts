import { gql, allLibraryPages, isValidationError, withFallback } from './gql'
import { EXTENSION_FIELDS, CHAPTER_FIELDS, FOLDER_FIELDS, TRACK_LINK_FIELDS } from './fields'
import type { ContentType, LibraryEntry, Chapter, MediaMetadata, MetadataCandidate, MetadataProviderState, DuplicateTitle } from '#lib/server-adapters/types.ts'

const SOURCE_FIELDS = `id kind extensionId extensionName packageName externalId title coverUrl active priority chapterCount available extensionRemovedAt chaptersSyncedAt addedAt`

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

const METADATA_FIELDS = `mediaId provider providerId url coverUrl confidence locked matchedAt`

const LIST_ITEM_FIELDS = `
	id extensionId extensionName externalId contentType title inLibrary
	thumbnailUrl description status extensionRemovedAt addedAt sourceName
	unreadCount downloadCount: downloadedCount bookmarkedCount chapterCount downloadFolderPath
	latestChapter { number uploadedAt }
	genres tags
	metadata { coverUrl }
	trackLinks { ${TRACK_LINK_FIELDS} }
	folders { id }
	source { id }
`

const TIME_FIELDS = `lastReadAt latestChapterSeenAt`

function queryLibraryPages(name: string, variables: Record<string, unknown>, withTimes: boolean): Promise<LibraryEntry[]> {
	return allLibraryPages<LibraryEntry>(
		`query ${name}($filter: LibraryFilter, $limit: Int, $offset: Int) {
			library(filter: $filter, limit: $limit, offset: $offset) { hasMore items { ${LIST_ITEM_FIELDS} ${withTimes ? TIME_FIELDS : ''} } }
		}`,
		variables,
	)
}

function libraryPages(name: string, variables: Record<string, unknown>): Promise<LibraryEntry[]> {
	return withFallback('readTimes', () => queryLibraryPages(name, variables, true), () => queryLibraryPages(name, variables, false))
}

const TITLE_SOURCES = `sources { ${SOURCE_FIELDS} } names { name origin kind }`

async function queryLibraryEntry(id: string, extra: string): Promise<LibraryEntry | null> {
	const data = await gql<{ media: LibraryEntry | null }>(
		`query Media($id: ID!) {
			media(id: $id) {
				id extensionId extensionName externalId contentType title inLibrary
				thumbnailUrl hasCoverOverride description status author artist genres tags extensionRemovedAt addedAt sourceName
				unreadCount downloadCount: downloadedCount downloadFolderPath
				source { ${EXTENSION_FIELDS} }
				chapters { ${CHAPTER_FIELDS} }
				readingProgress {
					id mediaId chapterId progress completed positionSeconds durationSeconds updatedAt
				}
				folders { ${FOLDER_FIELDS} }
				trackLinks { ${TRACK_LINK_FIELDS} }
				metadata { ${METADATA_FIELDS} }
				${extra}
			}
		}`,
		{ id }
	)
	return data.media
}

export const library = {
	library(contentType?: ContentType): Promise<LibraryEntry[]> {
		return libraryPages('Library', { filter: contentType ? { contentType } : undefined })
	},

	// Matches any of a title's names, in any script.
	async libraryIdsMatching(query: string): Promise<string[]> {
		const search = (filter: object) => allLibraryPages<{ id: string }>(
			`query LibraryNameSearch($filter: LibraryFilter, $limit: Int, $offset: Int) {
				library(filter: $filter, limit: $limit, offset: $offset) { items { id } hasMore }
			}`,
			{ filter: { query, ...filter } },
		)
		const found = await Promise.all([search({ inLibrary: true }), search({ inLibrary: false, downloadedOnly: true })])
		return found.flat().map(i => i.id)
	},

	// Just what tracker import needs to spot titles already in the library.
	libraryTitles(contentType: ContentType): Promise<LibraryEntry[]> {
		const page = (names: boolean) => allLibraryPages<LibraryEntry>(
			`query LibraryTitles($filter: LibraryFilter, $limit: Int, $offset: Int) {
				library(filter: $filter, limit: $limit, offset: $offset) {
					hasMore items { id title thumbnailUrl extensionId externalId trackLinks { ${TRACK_LINK_FIELDS} } ${names ? 'names { name origin kind }' : ''} }
				}
			}`,
			{ filter: { contentType } },
		)
		return withFallback('titleSources', () => page(true), () => page(false))
	},

	orphanedDownloads(contentType?: ContentType): Promise<LibraryEntry[]> {
		return libraryPages('OrphanedDownloads', {
			filter: { ...(contentType ? { contentType } : {}), inLibrary: false, downloadedOnly: true },
		})
	},

	async rescanLocalMedia(): Promise<Array<{ id: string; title: string; contentType: ContentType; chapterCount: number }>> {
		const data = await gql<{ rescanLocalMedia: Array<{ id: string; title: string; contentType: ContentType; chapterCount: number }> }>(
			`mutation RescanLocalMedia {
				rescanLocalMedia { id title contentType inLibrary chapterCount thumbnailUrl }
			}`
		)
		return data.rescanLocalMedia
	},

	async renameLocalSeries(mediaId: string, newTitle: string): Promise<boolean> {
		await gql<{ renameLocalSeries: { id: string } }>(
			`mutation RenameLocalSeries($mediaId: ID!, $newTitle: String!) {
				renameLocalSeries(mediaId: $mediaId, newTitle: $newTitle) { id }
			}`,
			{ mediaId, newTitle }
		)
		return true
	},

	async deleteLocalSeries(mediaId: string): Promise<boolean> {
		const data = await gql<{ deleteLocalSeries: boolean }>(
			`mutation DeleteLocalSeries($mediaId: ID!) {
				deleteLocalSeries(mediaId: $mediaId)
			}`,
			{ mediaId }
		)
		return data.deleteLocalSeries
	},

	libraryEntry(id: string): Promise<LibraryEntry | null> {
		return withFallback('sourceWebUrl', () => queryLibraryEntry(id, `sources { ${SOURCE_FIELDS} webUrl } names { name origin kind } year`),
			() => withFallback('titleYear', () => queryLibraryEntry(id, `${TITLE_SOURCES} year`),
				() => withFallback('titleSources', () => queryLibraryEntry(id, TITLE_SOURCES), () => queryLibraryEntry(id, ''))))
	},

	async setInLibrary(mediaId: string, inLibrary: boolean): Promise<LibraryEntry> {
		const data = await gql<{ setInLibrary: LibraryEntry }>(
			`mutation SetInLibrary($mediaId: ID!, $inLibrary: Boolean!) {
				setInLibrary(mediaId: $mediaId, inLibrary: $inLibrary) {
					id extensionId extensionName externalId contentType title thumbnailUrl description status addedAt
					unreadCount downloadCount: downloadedCount
					source { ${EXTENSION_FIELDS} }
				}
			}`,
			{ mediaId, inLibrary }
		)
		return data.setInLibrary
	},

	addToLibrary(mediaId: string): Promise<LibraryEntry> {
		return this.setInLibrary(mediaId, true)
	},

	async startMigration(items: MigrationItemInput[]): Promise<MigrationJob | null> {
		try {
			const data = await gql<{ startMigration: MigrationJob }>(
				`mutation StartMigration($items: [MigrationItemInput!]!) { startMigration(items: $items) { ${MIGRATION_JOB} } }`,
				{ items },
			)
			return data.startMigration
		} catch (e) {
			if (isValidationError(e)) return null
			throw e
		}
	},

	async migrationJob(): Promise<MigrationJob | null> {
		try {
			const data = await gql<{ migrationJob: MigrationJob | null }>(`query MigrationJob { migrationJob { ${MIGRATION_JOB} } }`)
			return data.migrationJob
		} catch (e) {
			if (isValidationError(e)) return null
			throw e
		}
	},

	async cancelMigration(): Promise<void> {
		await gql(`mutation CancelMigration { cancelMigration { id } }`)
	},

	async migrateMedia(fromMediaId: string, toExtensionId: string, toExternalId: string): Promise<LibraryEntry> {
		const data = await gql<{ migrateMedia: LibraryEntry }>(
			`mutation MigrateMedia($fromMediaId: ID!, $toExtensionId: ID!, $toExternalId: String!) {
				migrateMedia(fromMediaId: $fromMediaId, toExtensionId: $toExtensionId, toExternalId: $toExternalId) {
					id extensionId extensionName externalId contentType title thumbnailUrl description status addedAt
					unreadCount downloadCount: downloadedCount
					chapters { id number }
					source { ${EXTENSION_FIELDS} }
				}
			}`,
			{ fromMediaId, toExtensionId, toExternalId }
		)
		return data.migrateMedia
	},

	async addMediaSource(mediaId: string, extensionId: string, externalId: string, makeActive = false, force = false): Promise<LibraryEntry> {
		const data = await gql<{ addMediaSource: LibraryEntry }>(
			`mutation AddMediaSource($mediaId: ID!, $extensionId: ID!, $externalId: String!, $makeActive: Boolean, $force: Boolean) {
				addMediaSource(mediaId: $mediaId, extensionId: $extensionId, externalId: $externalId, makeActive: $makeActive, force: $force) { id }
			}`,
			{ mediaId, extensionId, externalId, makeActive, force },
		)
		return data.addMediaSource
	},

	async setActiveMediaSource(sourceId: string): Promise<void> {
		await gql(`mutation SetActiveMediaSource($sourceId: ID!) { setActiveMediaSource(sourceId: $sourceId) { id } }`, { sourceId })
	},

	async reorderMediaSources(mediaId: string, sourceIds: string[]): Promise<void> {
		await gql(
			`mutation ReorderMediaSources($mediaId: ID!, $sourceIds: [ID!]!) { reorderMediaSources(mediaId: $mediaId, sourceIds: $sourceIds) { id } }`,
			{ mediaId, sourceIds },
		)
	},

	async removeMediaSource(sourceId: string): Promise<void> {
		await gql(`mutation RemoveMediaSource($sourceId: ID!) { removeMediaSource(sourceId: $sourceId) { id } }`, { sourceId })
	},

	async splitMediaSource(sourceId: string): Promise<string> {
		const data = await gql<{ splitMediaSource: { id: string } }>(
			`mutation SplitMediaSource($sourceId: ID!) { splitMediaSource(sourceId: $sourceId) { id } }`,
			{ sourceId },
		)
		return data.splitMediaSource.id
	},

	async mergeMedia(intoMediaId: string, fromMediaId: string, force = false): Promise<void> {
		await gql(
			`mutation MergeMedia($intoMediaId: ID!, $fromMediaId: ID!, $force: Boolean) { mergeMedia(intoMediaId: $intoMediaId, fromMediaId: $fromMediaId, force: $force) { id } }`,
			{ intoMediaId, fromMediaId, force },
		)
	},

	async duplicateTitles(mediaId: string, limit = 10): Promise<DuplicateTitle[]> {
		const data = await gql<{ duplicateTitles: { media: { id: string; title: string }; certain: boolean; score: number }[] }>(
			`query DuplicateTitles($mediaId: ID!, $limit: Int) { duplicateTitles(mediaId: $mediaId, limit: $limit) { media { id title } certain score } }`,
			{ mediaId, limit },
		)
		return data.duplicateTitles.map(d => ({ mediaId: d.media.id, title: d.media.title, certain: d.certain, score: d.score }))
	},

	async dismissDuplicate(mediaId: string, otherMediaId: string): Promise<void> {
		await gql(
			`mutation DismissDuplicate($mediaId: ID!, $otherMediaId: ID!) { dismissDuplicate(mediaId: $mediaId, otherMediaId: $otherMediaId) }`,
			{ mediaId, otherMediaId },
		)
	},

	async syncChapters(libraryEntryId: string): Promise<Chapter[]> {
		const data = await gql<{ syncChapters: Chapter[] }>(
			`mutation SyncChapters($mediaId: ID!) {
				syncChapters(mediaId: $mediaId) { ${CHAPTER_FIELDS} }
			}`,
			{ mediaId: libraryEntryId }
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
					source { ${EXTENSION_FIELDS} }
				}
			}`,
			{ mediaId: libraryEntryId, syncChapters }
		)
		return data.refreshMetadata
	},

	async setMediaCover(mediaId: string, url: string | null): Promise<{ id: string; thumbnailUrl: string | null }> {
		const data = await gql<{ setMediaCover: { id: string; thumbnailUrl: string | null } }>(
			`mutation SetMediaCover($mediaId: ID!, $url: String) {
				setMediaCover(mediaId: $mediaId, url: $url) { id thumbnailUrl }
			}`,
			{ mediaId, url }
		)
		return data.setMediaCover
	},

	async refetchMediaCover(mediaId: string): Promise<{ id: string; thumbnailUrl: string | null }> {
		const data = await gql<{ refetchMediaCover: { id: string; thumbnailUrl: string | null } }>(
			`mutation RefetchMediaCover($mediaId: ID!) {
				refetchMediaCover(mediaId: $mediaId) { id thumbnailUrl }
			}`,
			{ mediaId }
		)
		return data.refetchMediaCover
	},

	async searchMetadata(query: string, contentType?: ContentType | null, provider?: string): Promise<MetadataCandidate[]> {
		const data = await gql<{ searchMetadata: MetadataCandidate[] }>(
			`query SearchMetadata($query: String!, $contentType: ContentType!, $provider: String) {
				searchMetadata(query: $query, contentType: $contentType, provider: $provider) {
					provider providerId title url coverUrl description status genres startYear
				}
			}`,
			{ query, contentType: contentType ?? 'MANGA', provider }
		)
		return data.searchMetadata
	},

	metadataProviders(mediaId: string): Promise<MetadataProviderState[]> {
		return withFallback('metadataProviders',
			async () => {
				const data = await gql<{ media: { metadataProviders: MetadataProviderState[] } | null }>(
					`query MetadataProviders($id: ID!) {
						media(id: $id) { metadataProviders { provider label searchable enabled dismissed match { ${METADATA_FIELDS} title } } }
					}`,
					{ id: mediaId }
				)
				return data.media?.metadataProviders ?? []
			},
			async () => {
				const data = await gql<{ media: { metadata: MediaMetadata | null } | null }>(
					`query Metadata($id: ID!) { media(id: $id) { metadata { ${METADATA_FIELDS} } } }`,
					{ id: mediaId }
				)
				return [{ provider: 'anilist', label: 'AniList', searchable: true, enabled: true, match: data.media?.metadata ?? null, dismissed: false }]
			},
		)
	},

	async applyMetadataMatch(mediaId: string, candidate: Pick<MetadataCandidate, 'provider' | 'providerId'>): Promise<void> {
		await gql(
			`mutation ApplyMetadataMatch($mediaId: ID!, $providerId: String!, $provider: String) {
				applyMetadataMatch(mediaId: $mediaId, providerId: $providerId, provider: $provider) { id }
			}`,
			{ mediaId, providerId: candidate.providerId, provider: candidate.provider }
		)
	},

	async refreshMetadataMatch(mediaId: string, provider: string): Promise<void> {
		await withFallback('metadataProviders',
			() => gql(`mutation RefreshMetadataMatch($mediaId: ID!, $provider: String) {
				refreshMetadataMatch(mediaId: $mediaId, provider: $provider) { id }
			}`, { mediaId, provider }),
			() => gql(`mutation RefreshMetadataMatch($mediaId: ID!) { refreshMetadataMatch(mediaId: $mediaId) { id } }`, { mediaId }),
		)
	},

	async unlinkMetadata(mediaId: string, provider: string): Promise<void> {
		await withFallback('metadataProviders',
			() => gql(`mutation UnlinkMetadata($mediaId: ID!, $provider: String) {
				unlinkMetadata(mediaId: $mediaId, provider: $provider)
			}`, { mediaId, provider }),
			() => gql(`mutation UnlinkMetadata($mediaId: ID!) { unlinkMetadata(mediaId: $mediaId) }`, { mediaId }),
		)
	},

	async allowAutoMetadata(mediaId: string, provider: string): Promise<void> {
		await gql(
			`mutation AllowAutoMetadata($mediaId: ID!, $provider: String!) { allowAutoMetadata(mediaId: $mediaId, provider: $provider) }`,
			{ mediaId, provider }
		)
	},
}
