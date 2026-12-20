import { gql, absoluteServerUrl } from './gql'
import type { ChapterVideo, SkipMarker } from '#lib/server-adapters/types.ts'

export const chapters = {
	async chapterPages(chapterId: string): Promise<string[]> {
		const data = await gql<{ chapter: { pages: string[] | null } | null }>(
			`query ChapterPages($id: ID!) { chapter(id: $id) { pages } }`,
			{ id: chapterId },
		)
		return (data.chapter?.pages ?? []).map(absoluteServerUrl)
	},

	async episodeSource(chapterId: string): Promise<ChapterVideo | null> {
		const data = await gql<{ chapter: ChapterVideo | null }>(
			`query EpisodeSource($id: ID!) {
				chapter(id: $id) {
					videoUrl
					videoStream {
						url
						sources { label resolution preferred url }
						subtitles { lang url }
						skipMarkers { type name startMs endMs }
					}
				}
			}`,
			{ id: chapterId },
		)
		return data.chapter
	},

	async skipTimestamps(chapterId: string, episodeLengthMs: number | null): Promise<SkipMarker[]> {
		const data = await gql<{ skipTimestamps: SkipMarker[] | null }>(
			`query SkipTimestamps($id: ID!, $len: Int) {
				skipTimestamps(chapterId: $id, episodeLengthMs: $len) { type name startMs endMs }
			}`,
			{ id: chapterId, len: episodeLengthMs },
		)
		return data.skipTimestamps ?? []
	},
}
