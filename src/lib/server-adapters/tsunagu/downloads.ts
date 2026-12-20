import { gql } from './gql'
import type { Download, DownloaderStatus, DownloadStatus } from '#lib/server-adapters/types.ts'

const DOWNLOAD_FIELDS = `
	id mediaId chapterId status progress downloadedBytes bytesPerSec finalSizeBytes error createdAt completedAt
	chapter {
		id mediaId externalId title number scanlator sourceOrder uploadedAt pageCount pdfSource
	}
`

export const downloads = {
	async enqueueDownload(mediaId: string, chapterId: string): Promise<Download> {
		const data = await gql<{ enqueueDownload: Download[] }>(
			`mutation EnqueueDownload($mediaId: ID!, $chapterIds: [ID!]!) {
				enqueueDownload(mediaId: $mediaId, chapterIds: $chapterIds) { ${DOWNLOAD_FIELDS} }
			}`,
			{ mediaId, chapterIds: [chapterId] }
		)
		return data.enqueueDownload[0]
	},

	async enqueueDownloads(mediaId: string, chapterIds: string[]): Promise<Download[]> {
		const data = await gql<{ enqueueDownload: Download[] }>(
			`mutation EnqueueDownload($mediaId: ID!, $chapterIds: [ID!]!) {
				enqueueDownload(mediaId: $mediaId, chapterIds: $chapterIds) { ${DOWNLOAD_FIELDS} }
			}`,
			{ mediaId, chapterIds }
		)
		return data.enqueueDownload
	},

	async dequeueDownload(mediaId: string, chapterId: string): Promise<boolean> {
		const data = await gql<{ dequeueDownload: boolean }>(
			`mutation DequeueDownload($mediaId: ID!, $chapterId: ID!) { dequeueDownload(mediaId: $mediaId, chapterId: $chapterId) }`,
			{ mediaId, chapterId }
		)
		return data.dequeueDownload
	},

	async retryDownload(mediaId: string, chapterId: string): Promise<Download> {
		const data = await gql<{ retryDownload: Download }>(
			`mutation RetryDownload($mediaId: ID!, $chapterId: ID!) {
				retryDownload(mediaId: $mediaId, chapterId: $chapterId) { ${DOWNLOAD_FIELDS} }
			}`,
			{ mediaId, chapterId }
		)
		return data.retryDownload
	},

	async deleteDownload(mediaId: string, chapterId: string): Promise<boolean> {
		const data = await gql<{ deleteDownload: boolean }>(
			`mutation DeleteDownload($mediaId: ID!, $chapterIds: [ID!]!) { deleteDownload(mediaId: $mediaId, chapterIds: $chapterIds) }`,
			{ mediaId, chapterIds: [chapterId] }
		)
		return data.deleteDownload
	},

	async deleteDownloads(mediaId: string, chapterIds: string[]): Promise<boolean> {
		const data = await gql<{ deleteDownload: boolean }>(
			`mutation DeleteDownload($mediaId: ID!, $chapterIds: [ID!]!) { deleteDownload(mediaId: $mediaId, chapterIds: $chapterIds) }`,
			{ mediaId, chapterIds }
		)
		return data.deleteDownload
	},

	async reorderDownload(mediaId: string, chapterId: string, position: number): Promise<boolean> {
		const data = await gql<{ reorderDownload: boolean }>(
			`mutation ReorderDownload($mediaId: ID!, $chapterId: ID!, $position: Int!) { reorderDownload(mediaId: $mediaId, chapterId: $chapterId, position: $position) }`,
			{ mediaId, chapterId, position }
		)
		return data.reorderDownload
	},

	async clearDownloads(status?: DownloadStatus[]): Promise<boolean> {
		const data = await gql<{ clearDownloads: boolean }>(
			`mutation ClearDownloads($status: [DownloadStatus!]) { clearDownloads(status: $status) }`,
			{ status }
		)
		return data.clearDownloads
	},

	async startDownloader(): Promise<boolean> {
		const data = await gql<{ startDownloader: boolean }>(
			`mutation StartDownloader { startDownloader }`
		)
		return data.startDownloader
	},

	async stopDownloader(): Promise<boolean> {
		const data = await gql<{ stopDownloader: boolean }>(
			`mutation StopDownloader { stopDownloader }`
		)
		return data.stopDownloader
	},

	async downloadQueue(doneLimit?: number): Promise<Download[]> {
		const data = await gql<{ downloadQueue: Download[] }>(
			`query DownloadQueue($doneLimit: Int) { downloadQueue(doneLimit: $doneLimit) { ${DOWNLOAD_FIELDS} } }`,
			{ doneLimit }
		)
		return data.downloadQueue
	},

	async clearImageCache(): Promise<boolean> {
		const data = await gql<{ clearImageCache: boolean }>(
			`mutation ClearImageCache { clearImageCache }`
		)
		return data.clearImageCache
	},

	async downloadStatus(mediaId: string, chapterId: string): Promise<Download | null> {
		const data = await gql<{ downloadStatus: Download | null }>(
			`query DownloadStatus($mediaId: ID!, $chapterId: ID!) {
				downloadStatus(mediaId: $mediaId, chapterId: $chapterId) { ${DOWNLOAD_FIELDS} }
			}`,
			{ mediaId, chapterId }
		)
		return data.downloadStatus
	},

	async downloaderStatus(): Promise<DownloaderStatus> {
		const data = await gql<{ downloaderStatus: DownloaderStatus }>(
			`query DownloaderStatus { downloaderStatus { isRunning queuedCount downloadingCount failedCount } }`
		)
		return data.downloaderStatus
	},
}
