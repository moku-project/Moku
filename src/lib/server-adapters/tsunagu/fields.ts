export const EXTENSION_FIELDS = `
	id repositoryId packageName name displayName version contentType lang iconUrl
	isNsfw supportsLatest
	apkUrl jarUrl jarPath installed enabled discoveredAt installedAt installedVersion needsUpdate
`

export const CHAPTER_FIELDS = `id mediaId externalId title number scanlator sourceOrder uploadedAt completed downloaded bookmarked pageCount pdfSource`

export const FOLDER_FIELDS = `id name kind systemKey parentFolderId sortOrder includeInUpdate includeInDownload contentTypes`

export const TRACK_LINK_FIELDS = `
	id mediaId trackerKey remoteId title url
	status statusName lastChapterRead totalChapters score
	startedAt finishedAt private lastSyncedAt`
