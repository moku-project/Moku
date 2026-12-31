import { gql, allLibraryPages, withFallback } from './gql'
import { TRACK_LINK_FIELDS } from './fields'
import { ALL_CONTENT_TYPES, type Tracker, type TrackSearchResult, type TrackLink, type ContentType } from '#lib/server-adapters/types.ts'

const OLD_TRACKER_FIELDS = `key name configured isLoggedIn authUrl iconUrl username scoreOptions statusOptions { value name animeName }`
const TRACKER_FIELDS = `${OLD_TRACKER_FIELDS} supportsLibraryImport contentTypes`

type OldTracker = Omit<Tracker, 'supportsLibraryImport' | 'contentTypes'>

// Older servers: only AniList imports, and every tracker keeps every kind.
function withOldCapabilities(tr: OldTracker): Tracker {
	return { ...tr, supportsLibraryImport: tr.key === 'anilist', contentTypes: [...ALL_CONTENT_TYPES] }
}

export interface TrackedMedia {
	id: string
	extensionId: string | null
	externalId: string
	title: string
	thumbnailUrl: string | null
	contentType: string
	sourceName?: string | null
	unreadCount: number
	trackLinks: TrackLink[]
}

async function trackerLogin<T>(trackerKey: string, token: string, fields: string): Promise<T> {
	const data = await gql<{ trackerLogin: T }>(
		`mutation TrackerLogin($trackerKey: String!, $token: String!) {
			trackerLogin(trackerKey: $trackerKey, token: $token) { ${fields} }
		}`,
		{ trackerKey, token },
	)
	return data.trackerLogin
}

export const trackers = {
	async trackedMedia(): Promise<TrackedMedia[]> {
		const items = await allLibraryPages<TrackedMedia>(
			`query TrackedMedia($limit: Int, $offset: Int) {
				library(limit: $limit, offset: $offset) {
					hasMore
					items {
						id extensionId externalId title thumbnailUrl contentType sourceName
						unreadCount
						trackLinks { ${TRACK_LINK_FIELDS} }
					}
				}
			}`,
		)
		return items.filter((m) => m.trackLinks && m.trackLinks.length > 0)
	},

	async pullTracker(mediaId: string): Promise<TrackLink[]> {
		const data = await gql<{ pullTracker: TrackLink[] }>(
			`mutation PullTracker($mediaId: ID!) { pullTracker(mediaId: $mediaId) { ${TRACK_LINK_FIELDS} } }`,
			{ mediaId },
		)
		return data.pullTracker
	},

	async trackers(): Promise<Tracker[]> {
		return withFallback(
			'trackerCapabilities',
			async () => (await gql<{ trackers: Tracker[] }>(`query Trackers { trackers { ${TRACKER_FIELDS} } }`)).trackers,
			async () => (await gql<{ trackers: OldTracker[] }>(`query Trackers { trackers { ${OLD_TRACKER_FIELDS} } }`)).trackers.map(withOldCapabilities),
		)
	},

	async trackSearch(trackerKey: string, query: string, contentType?: ContentType): Promise<TrackSearchResult[]> {
		const data = await gql<{ trackSearch: TrackSearchResult[] }>(
			`query TrackSearch($trackerKey: String!, $query: String!, $contentType: ContentType) {
				trackSearch(trackerKey: $trackerKey, query: $query, contentType: $contentType) {
					remoteId title url coverUrl summary totalChapters publishingStatus mediaType
				}
			}`,
			{ trackerKey, query, contentType },
		)
		return data.trackSearch
	},

	async trackerLogin(trackerKey: string, token: string): Promise<Tracker> {
		return withFallback(
			'trackerCapabilities',
			() => trackerLogin<Tracker>(trackerKey, token, TRACKER_FIELDS),
			async () => withOldCapabilities(await trackerLogin<OldTracker>(trackerKey, token, OLD_TRACKER_FIELDS)),
		)
	},

	async trackerLogout(trackerKey: string): Promise<boolean> {
		const data = await gql<{ trackerLogout: boolean }>(
			`mutation TrackerLogout($trackerKey: String!) { trackerLogout(trackerKey: $trackerKey) }`,
			{ trackerKey },
		)
		return data.trackerLogout
	},

	async bindTrack(mediaId: string, trackerKey: string, remoteId: string): Promise<TrackLink> {
		const data = await gql<{ bindTrack: TrackLink }>(
			`mutation BindTrack($mediaId: ID!, $trackerKey: String!, $remoteId: String!) {
				bindTrack(mediaId: $mediaId, trackerKey: $trackerKey, remoteId: $remoteId) { ${TRACK_LINK_FIELDS} }
			}`,
			{ mediaId, trackerKey, remoteId },
		)
		return data.bindTrack
	},

	async updateTrack(
		linkId: string,
		patch: { status?: number; score?: number; lastChapterRead?: number },
	): Promise<TrackLink> {
		const data = await gql<{ updateTrack: TrackLink }>(
			`mutation UpdateTrack($linkId: ID!, $status: Int, $score: Float, $lastChapterRead: Float) {
				updateTrack(linkId: $linkId, status: $status, score: $score, lastChapterRead: $lastChapterRead) { ${TRACK_LINK_FIELDS} }
			}`,
			{ linkId, ...patch },
		)
		return data.updateTrack
	},

	async resyncTrack(linkId: string): Promise<TrackLink> {
		const data = await gql<{ resyncTrack: TrackLink }>(
			`mutation ResyncTrack($linkId: ID!) { resyncTrack(linkId: $linkId) { ${TRACK_LINK_FIELDS} } }`,
			{ linkId },
		)
		return data.resyncTrack
	},

	async unbindTrack(linkId: string): Promise<boolean> {
		const data = await gql<{ unbindTrack: boolean }>(
			`mutation UnbindTrack($linkId: ID!) { unbindTrack(linkId: $linkId) }`,
			{ linkId },
		)
		return data.unbindTrack
	},
}
