import { gql, withFallback } from './gql'
import { CHAPTER_FIELDS } from './fields'
import { COMMON_GENRES } from '#lib/core/browse.ts'
import type { ContentType, SearchResponse, SeasonResult, StoredTitlePage, TitleTag, SourceDetails, PreviewChapter, RecentChapter, FilterNode, FilterInput, SourcePreference, MangaInfo, LibraryUpdateStatus, LibraryUpdateTrigger } from '#lib/server-adapters/types.ts'

export interface GenreQuery {
	genres: string[]
	statuses: string[]
	// Unset for every type.
	contentType?: ContentType
}

const FILTER_NODE_FRAGMENT = `
	fragment FilterNodeFields on FilterNode {
		__typename
		... on HeaderFilter    { name }
		... on SeparatorFilter { name }
		... on SelectFilter    { name values state }
		... on TextFilter      { name state }
		... on CheckBoxFilter  { name state }
		... on TriStateFilter  { name state }
		... on SortFilter      { name values hasState index ascending }
		... on GroupFilter {
			name
			children { ...FilterNodeFields }
		}
	}
`

export const discovery = {
	async mangaInfo(extensionId: string, sourceEntryId: string, includeChapters: boolean): Promise<MangaInfo> {
		const data = await gql<{ resolveMedia: MangaInfo }>(
			includeChapters
				? `query ResolveMedia($extensionId: ID!, $externalId: String!) {
					resolveMedia(extensionId: $extensionId, externalId: $externalId, syncChapters: true) {
						id extensionId externalId contentType title description thumbnailUrl
						status author artist genres tags inLibrary sourceName
						source { id displayName iconUrl }
						chapterCount unreadCount downloadCount: downloadedCount
						chapters { ${CHAPTER_FIELDS} }
					}
				}`
				: `query ResolveMedia($extensionId: ID!, $externalId: String!) {
					resolveMedia(extensionId: $extensionId, externalId: $externalId, syncChapters: false) {
						id extensionId externalId contentType title description thumbnailUrl
						status author artist genres tags inLibrary sourceName
						source { id displayName iconUrl }
						chapterCount unreadCount downloadCount: downloadedCount
					}
				}`,
			{ extensionId, externalId: sourceEntryId }
		)
		return data.resolveMedia
	},

	async search(extensionId: string, query: string, page?: number, filters?: FilterInput[], signal?: AbortSignal): Promise<SearchResponse> {
		const data = await gql<{ search: SearchResponse }>(
			`query Search($extensionId: ID!, $query: String!, $page: Int, $filters: [FilterInput!]) {
				search(extensionId: $extensionId, query: $query, page: $page, filters: $filters) {
					results { id externalId title thumbnailUrl inLibrary status genres metadata { coverUrl } }
					hasNextPage
				}
			}`,
			{ extensionId, query, page, filters },
			signal
		)
		return data.search
	},

	// Titles Tsunagu has stored with these genres, library first; older servers have none to give.
	async titlesByGenre({ genres, statuses, contentType }: GenreQuery, offset = 0, limit = 100, signal?: AbortSignal): Promise<StoredTitlePage> {
		return withFallback('titlesByGenre', async () => {
			const data = await gql<{ titlesByGenre: StoredTitlePage }>(
				`query TitlesByGenre($genres: [String!]!, $statuses: [String!], $contentType: ContentType, $limit: Int, $offset: Int) {
					titlesByGenre(genres: $genres, matchAll: true, statuses: $statuses, contentType: $contentType, limit: $limit, offset: $offset) {
						total hasMore
						items { id extensionId externalId contentType title thumbnailUrl inLibrary status genres metadata { coverUrl } source { id name displayName isNsfw } }
					}
				}`,
				{ genres, statuses, contentType, limit, offset },
				signal
			)
			return data.titlesByGenre
		}, async () => ({ items: [], total: 0, hasMore: false }))
	},

	// Every genre and tag of stored titles, most common first; older servers only know the common genres.
	async titleTags(contentType?: ContentType, search = '', limit = 500, signal?: AbortSignal): Promise<TitleTag[]> {
		return withFallback('titleTags', async () => {
			const data = await gql<{ titleTags: TitleTag[] }>(
				`query TitleTags($contentType: ContentType, $search: String, $limit: Int) {
					titleTags(contentType: $contentType, search: $search, limit: $limit) { name kind count }
				}`,
				{ contentType, search, limit },
				signal
			)
			return data.titleTags
		}, async () => {
			const q = search.toLowerCase()
			return COMMON_GENRES.filter((g) => g.toLowerCase().includes(q)).map((name) => ({ name, kind: 'GENRE' as const, count: 0 }))
		})
	},

	// The seasons of a series, each a title of its own; empty unless its source splits it into seasons.
	async seasons(mediaId: string, signal?: AbortSignal): Promise<SeasonResult[]> {
		return withFallback('seasons', async () => {
			const data = await gql<{ media: { seasons: SeasonResult[] } | null }>(
				`query Seasons($id: ID!) {
					media(id: $id) {
						seasons { id extensionId externalId title thumbnailUrl inLibrary status genres metadata { coverUrl } }
					}
				}`,
				{ id: mediaId },
				signal
			)
			return data.media?.seasons ?? []
		}, async () => [])
	},

	async popularManga(extensionId: string, page?: number, signal?: AbortSignal): Promise<SearchResponse> {
		const data = await gql<{ popularManga: SearchResponse }>(
			`query PopularManga($extensionId: ID!, $page: Int) {
				popularManga(extensionId: $extensionId, page: $page) {
					results { id externalId title thumbnailUrl inLibrary status genres metadata { coverUrl } }
					hasNextPage
				}
			}`,
			{ extensionId, page },
			signal
		)
		return data.popularManga
	},

	async localSourceSearch(query?: string, page?: number, signal?: AbortSignal): Promise<SearchResponse> {
		const data = await gql<{ localSourceSearch: SearchResponse }>(
			`query LocalSourceSearch($query: String, $page: Int) {
				localSourceSearch(query: $query, page: $page) {
					results { id externalId title thumbnailUrl inLibrary status genres metadata { coverUrl } }
					hasNextPage
				}
			}`,
			{ query, page },
			signal
		)
		return data.localSourceSearch
	},

	async latestUpdates(extensionId: string, page?: number, signal?: AbortSignal): Promise<SearchResponse> {
		const data = await gql<{ latestUpdates: SearchResponse }>(
			`query LatestUpdates($extensionId: ID!, $page: Int) {
				latestUpdates(extensionId: $extensionId, page: $page) {
					results { id externalId title thumbnailUrl inLibrary status genres metadata { coverUrl } }
					hasNextPage
				}
			}`,
			{ extensionId, page },
			signal
		)
		return data.latestUpdates
	},

	async sourcePreferences(extensionId: string): Promise<SourcePreference[]> {
		const data = await gql<{ sourcePreferences: SourcePreference[] }>(
			`query SourcePreferences($extensionId: ID!) {
				sourcePreferences(extensionId: $extensionId) {
					key title summary type entries entryValues currentValue defaultValue
				}
			}`,
			{ extensionId }
		)
		return data.sourcePreferences ?? []
	},

	async setSourcePreference(extensionId: string, key: string, value: string): Promise<SourcePreference[]> {
		const data = await gql<{ setSourcePreference: SourcePreference[] }>(
			`mutation SetSourcePreference($extensionId: ID!, $key: String!, $value: String!) {
				setSourcePreference(extensionId: $extensionId, key: $key, value: $value) {
					key title summary type entries entryValues currentValue defaultValue
				}
			}`,
			{ extensionId, key, value }
		)
		return data.setSourcePreference ?? []
	},

	async filterOptions(extensionId: string): Promise<FilterNode[]> {
		const data = await gql<{ filterOptions: FilterNode[] }>(
			`${FILTER_NODE_FRAGMENT}
			query FilterOptions($extensionId: ID!) {
				filterOptions(extensionId: $extensionId) {
					...FilterNodeFields
				}
			}`,
			{ extensionId }
		)
		return data.filterOptions
	},

	async sourceDetails(extensionId: string, sourceEntryId: string): Promise<SourceDetails> {
		const m = await this.mangaInfo(extensionId, sourceEntryId, false)
		return {
			sourceEntryId: m.externalId,
			title:         m.title,
			description:   m.description,
			coverUrl:      m.thumbnailUrl,
			status:        m.status,
			authors:       m.author ? m.author.split(',').map(s => s.trim()).filter(Boolean) : [],
			artists:       m.artist ? m.artist.split(',').map(s => s.trim()).filter(Boolean) : [],
			genres:        m.genres,
			mediaId:       m.id,
		}
	},

	async previewChapters(extensionId: string, sourceEntryId: string): Promise<PreviewChapter[]> {
		const m = await this.mangaInfo(extensionId, sourceEntryId, true)
		return (m.chapters ?? []).map(c => ({
			externalId:  c.externalId,
			title:       c.title,
			number:      c.number,
			sourceOrder: c.sourceOrder,
			uploadedAt:  c.uploadedAt,
		}))
	},

	async recentChapters(since?: string, limit?: number): Promise<RecentChapter[]> {
		const data = await gql<{ recentChapters: Array<{ chapter: RecentChapter['chapter']; media: { id: string; title: string; thumbnailUrl: string | null; contentType: RecentChapter['contentType'] } }> }>(
			`query RecentChapters($since: Time, $limit: Int) {
				recentChapters(since: $since, limit: $limit) {
					chapter {
						${CHAPTER_FIELDS}
						readingProgress { progress completed }
					}
					media { id title thumbnailUrl contentType }
				}
			}`,
			{ since, limit }
		)
		return data.recentChapters.map(rc => ({
			chapter:               rc.chapter,
			mediaId:               rc.media.id,
			libraryEntryTitle:     rc.media.title,
			libraryEntryCoverPath: rc.media.thumbnailUrl,
			contentType:           rc.media.contentType,
		}))
	},

	async chapterUpdates(since?: string, limit?: number): Promise<RecentChapter[]> {
		type Row = { chapter: RecentChapter['chapter']; media: { id: string; title: string; thumbnailUrl: string | null; contentType: RecentChapter['contentType'] }; foundAt?: string | null }
		const query = (withFoundAt: boolean) => gql<{ chapterUpdates: Row[] }>(
			`query ChapterUpdates($since: Time, $limit: Int) {
				chapterUpdates(since: $since, limit: $limit) {
					chapter {
						${CHAPTER_FIELDS}
						readingProgress { progress completed }
					}
					media { id title thumbnailUrl contentType }
					${withFoundAt ? 'foundAt' : ''}
				}
			}`,
			{ since, limit }
		)
		const data = await withFallback('foundAt', () => query(true), () => query(false))
		return data.chapterUpdates.map(rc => ({
			chapter:               rc.chapter,
			mediaId:               rc.media.id,
			libraryEntryTitle:     rc.media.title,
			libraryEntryCoverPath: rc.media.thumbnailUrl,
			contentType:           rc.media.contentType,
			foundAt:               rc.foundAt ?? null,
		}))
	},

	async startLibraryUpdate(folderId?: string, trigger: LibraryUpdateTrigger = 'MANUAL'): Promise<boolean> {
		const data = await gql<{ startLibraryUpdate: boolean }>(
			`mutation StartLibraryUpdate($folderId: ID, $trigger: LibraryUpdateTrigger) {
				startLibraryUpdate(folderId: $folderId, trigger: $trigger)
			}`,
			{ folderId, trigger }
		)
		return data.startLibraryUpdate
	},

	async libraryUpdateStatus(): Promise<LibraryUpdateStatus> {
		const data = await gql<{ libraryUpdateStatus: LibraryUpdateStatus }>(
			`query LibraryUpdateStatus {
				libraryUpdateStatus {
					running total done currentTitle newChapterCount failedTitles startedAt finishedAt
				}
			}`
		)
		return data.libraryUpdateStatus
	},
}
