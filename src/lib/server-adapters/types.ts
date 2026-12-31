
export const ALL_CONTENT_TYPES = ['MANGA', 'NOVEL', 'ANIME'] as const
export type ContentType = typeof ALL_CONTENT_TYPES[number]

export interface Repository {
	id: string
	indexUrl: string
	name: string | null
	contentType: ContentType
	addedAt: string
	lastSyncedAt: string | null
}

export interface Extension {
	id: string
	repositoryId: string
	packageName: string
	name: string
	displayName: string
	version: string
	contentType: ContentType
	lang: string
	iconUrl: string | null
	isNsfw: boolean
	supportsLatest: boolean
	apkUrl: string | null
	jarUrl: string | null
	jarPath: string | null
	installed: boolean
	enabled: boolean
	discoveredAt: string
	installedAt: string | null
	installedVersion: string | null
	needsUpdate: boolean | null
}

export interface LibraryEntry {
	id: string
	extensionId: string | null
	extensionName: string
	externalId: string
	contentType: ContentType
	title: string
	thumbnailUrl: string | null
	hasCoverOverride?: boolean
	downloadFolderPath?: string | null
	inLibrary: boolean
	description: string | null
	status: string | null
	author: string | null
	artist: string | null
	year?: number | null
	extensionRemovedAt: string | null
	addedAt: string
	unreadCount: number
	downloadCount: number
	bookmarkedCount?: number
	chapterCount?: number
	latestChapter?: { number: number | null; uploadedAt: string | null } | null
	lastReadAt?: string | null
	latestChapterSeenAt?: string | null
	sourceName?: string
	source: Extension | null
	chapters: Chapter[]
	readingProgress: ReadingProgress[]
	tags: string[]
	genres: string[]
	folders: Folder[]
	trackLinks?: TrackLink[]
	metadata?: MediaMetadata | null
	sources?: MediaSource[]
	names?: TitleName[]
}

export interface TitleName {
	name: string
	origin: 'source' | 'metadata'
	kind: string | null
}

export interface DuplicateTitle {
	mediaId: string
	title: string
	certain: boolean
	score: number
}

export interface MediaSource {
	id: string
	kind: 'extension' | 'local'
	extensionId: string | null
	extensionName: string
	packageName: string
	externalId: string
	title: string
	coverUrl: string | null
	active: boolean
	priority: number
	chapterCount: number
	available: boolean
	extensionRemovedAt: string | null
	chaptersSyncedAt: string | null
	addedAt: string
	webUrl?: string | null
}

export interface Chapter {
	id: string
	mediaId: string | null
	externalId: string
	title: string | null
	number: number | null
	scanlator: string | null
	sourceOrder: number | null
	uploadedAt: string | null
	completed: boolean
	downloaded: boolean
	bookmarked?: boolean
	readingProgress: ReadingProgress | null
	download: Download | null
	pages: string[] | null
	pageCount: number | null
	pdfSource: boolean
	videoUrl: string | null
}

export interface SkipMarker {
	type: string
	name: string
	startMs: number
	endMs: number
}

export interface ChapterVideo {
	videoUrl: string | null
	videoStream: {
		url: string | null
		sources: { label: string | null; resolution: number | null; preferred: boolean | null; url: string }[] | null
		subtitles: { lang: string; url: string }[] | null
		skipMarkers: SkipMarker[] | null
	} | null
}

export type DownloadStatus = 'QUEUED' | 'DOWNLOADING' | 'DONE' | 'FAILED'

export interface Download {
	id: string
	mediaId: string
	chapterId: string
	chapter: Chapter
	status: DownloadStatus
	progress: number
	downloadedBytes: number | null
	bytesPerSec: number | null
	finalSizeBytes: number | null
	error: string | null
	createdAt: string
	completedAt: string | null
}

export interface DownloaderStatus {
	isRunning: boolean
	queuedCount: number
	downloadingCount: number
	failedCount: number
}

export interface ReadingProgress {
	id: string
	mediaId: string
	chapterId: string
	progress: number
	completed: boolean
	positionSeconds: number | null
	durationSeconds: number | null
	updatedAt: string
}

export interface SearchResult {
	id: string
	externalId: string
	title: string
	thumbnailUrl: string | null
	inLibrary: boolean
	status: string | null
	genres: string[]
	metadata?: { coverUrl: string | null } | null
}

export interface SeasonResult extends SearchResult {
	extensionId: string | null
}

export interface SearchResponse {
	results: SearchResult[]
	hasNextPage: boolean
}

export interface StoredTitle extends SeasonResult {
	contentType: ContentType
	source: { id: string; name: string; displayName: string; isNsfw: boolean } | null
}

export type TagKind = 'GENRE' | 'THEME' | 'DEMOGRAPHIC' | 'FORMAT' | 'CONTENT'

// kind is null outside the vocabulary.
export interface TitleTag {
	name:  string
	kind:  TagKind | null
	count: number
}

export interface StoredTitlePage {
	items: StoredTitle[]
	total: number
	hasMore: boolean
}

export interface MangaInfo {
	id:            string
	extensionId:   string | null
	externalId:    string
	contentType:   ContentType
	title:         string
	description:   string | null
	thumbnailUrl:  string | null
	status:        string | null
	author:        string | null
	artist:        string | null
	genres:        string[]
	tags:          string[]
	inLibrary:     boolean
	chapterCount:  number
	unreadCount:   number
	downloadCount: number
	chapters?:     Chapter[]
	sourceName?:   string | null
	source?:       { id: string; displayName: string; iconUrl: string | null } | null
}

export interface SourceDetails {
	sourceEntryId: string
	title: string
	description: string | null
	coverUrl: string | null
	status: string | null
	authors: string[]
	artists: string[]
	genres: string[]
	mediaId: string | null
}

export interface AboutServer {
	name: string
	version: string
	buildTime: string
}

export interface StorageCategory {
	key: string
	label: string
	path: string
	bytes: number
	fileCount: number
	clearable: boolean
}

export interface StorageInfo {
	usedBytes: number
	totalBytes: number
	freeBytes: number
	dataDir?: string
	mediaDir?: string
	databasePath?: string
	categories?: StorageCategory[]
}

export interface DatabaseBackup {
	name: string
	path: string
	bytes: number
	createdAt: string
	kind: string
}

export type ImportKind    = 'MIHON' | 'TRACKER'
export type ImportState   = 'REVIEW' | 'RUNNING' | 'DONE' | 'CANCELLED'
export type ImportPlan    = 'READY' | 'LIBRARY' | 'EXTENSION' | 'SEARCH' | 'SKIP'
export type ImportOutcome = 'IMPORTED' | 'MERGED' | 'TRACKER_ONLY' | 'SKIPPED' | 'FAILED'

export interface ImportJob {
	id: string
	kind: ImportKind
	label: string
	state: ImportState
	error: string | null
	createdAt: string
	finishedAt: string | null
	total: number
	done: number
	plans: { ready: number; library: number; extension: number; search: number; skip: number }
	outcomes: { imported: number; merged: number; trackerOnly: number; skipped: number; failed: number }
	missingRepos: string[]
	missingExtensions: { packageName: string; name: string; titles: number }[]
	missingTrackers: { trackerKey: string; name: string; titles: number }[]
	searchSources: Extension[]
	keepUnmatched: boolean
}

export interface ImportItem {
	index: number
	title: string
	contentType: ContentType
	coverUrl: string | null
	plan: ImportPlan
	planDetail: string | null
	outcome: ImportOutcome | null
	error: string | null
	foundOn: string | null
	mediaId: string | null
}

export interface Folder {
	id: string
	name: string
	kind: string
	systemKey: string | null
	parentFolderId: string | null
	sortOrder: number
	includeInUpdate: boolean
	includeInDownload: boolean
	contentTypes: ContentType[]
}
export type LibraryUpdateTrigger = 'MANUAL' | 'APP_OPEN'
export type RefreshInterval = 'DAILY' | 'WEEKLY' | 'MANUAL'

export interface AutomationSettings {
	enabled: boolean
	autoDownload: boolean
	downloadAhead: number
	deleteOnRead: boolean
	deleteDelayHours: number
	maxKeepChapters: number
	refreshInterval: RefreshInterval
	updateOnOpen: boolean
	configured: boolean
	lastLibraryUpdateAt: string | null
}

export type AutomationSettingsInput = Partial<Omit<AutomationSettings, 'configured' | 'lastLibraryUpdateAt'>>

export interface AutomationRules {
	autoDownload: boolean
	downloadAhead: number
	deleteOnRead: boolean
	deleteDelayHours: number
	maxKeepChapters: number
	pauseUpdates: boolean
	refreshInterval: RefreshInterval
}

export interface MediaAutomationInput {
	autoDownload?: boolean | null
	downloadAhead?: number | null
	deleteOnRead?: boolean | null
	deleteDelayHours?: number | null
	maxKeepChapters?: number | null
	pauseUpdates?: boolean | null
	refreshInterval?: RefreshInterval | null
}

export interface MediaAutomation extends Required<MediaAutomationInput> {
	mediaId: string
	effective: AutomationRules
}

export interface PreviewChapter {
	externalId:  string
	title:       string | null
	number:      number | null
	sourceOrder: number | null
	uploadedAt:  string | null
}

export interface RecentChapter {
	chapter: Chapter
	mediaId: string
	libraryEntryTitle: string
	libraryEntryCoverPath: string | null
	contentType: ContentType
	foundAt?: string | null
}

export interface Tracker {
	key: string
	name: string
	configured: boolean
	isLoggedIn: boolean
	authUrl: string | null
	iconUrl: string | null
	username: string | null
	scoreOptions: string[]
	statusOptions: { value: number; name: string; animeName: string }[]
	supportsLibraryImport: boolean
	contentTypes: ContentType[]
}

export interface TrackSearchResult {
	remoteId: string
	title: string
	url: string
	coverUrl: string | null
	summary: string | null
	totalChapters: number | null
	publishingStatus: string | null
	mediaType?: string | null
}

export interface TrackLink {
	id: string
	mediaId: string
	trackerKey: string
	remoteId: string
	title: string
	url: string
	status: number
	statusName: string
	lastChapterRead: number
	totalChapters: number
	score: number
	startedAt: string | null
	finishedAt: string | null
	private: boolean
	lastSyncedAt: string | null
}

export interface MediaMetadata {
	mediaId: string
	provider: string
	providerId: string
	url: string
	coverUrl: string | null
	confidence: number | null
	locked: boolean
	matchedAt: string | null
	title?: string
}

export interface MetadataProviderState {
	provider: string
	label: string
	searchable: boolean
	enabled: boolean
	match: MediaMetadata | null
	dismissed: boolean
}

export interface MetadataCandidate {
	provider: string
	providerId: string
	title: string
	url: string
	coverUrl: string | null
	description: string | null
	status: string | null
	genres: string[]
	startYear: number | null
}

export interface LibraryUpdateStatus {
	running: boolean
	total: number
	done: number
	currentTitle: string | null
	newChapterCount: number
	failedTitles: string[]
	startedAt: string | null
	finishedAt: string | null
}

export interface HeaderFilter    { __typename: 'HeaderFilter'; name: string }
export interface SeparatorFilter { __typename: 'SeparatorFilter'; name: string }
export interface SelectFilter    { __typename: 'SelectFilter'; name: string; values: string[]; state: number }
export interface TextFilter      { __typename: 'TextFilter'; name: string; state: string }
export interface CheckBoxFilter  { __typename: 'CheckBoxFilter'; name: string; state: boolean }
export interface TriStateFilter  { __typename: 'TriStateFilter'; name: string; state: number }
export interface SortFilter      { __typename: 'SortFilter'; name: string; values: string[]; hasState: boolean; index: number | null; ascending: boolean | null }
export interface GroupFilter     { __typename: 'GroupFilter'; name: string; children: FilterNode[] }

export type FilterNode =
	| HeaderFilter | SeparatorFilter | SelectFilter | TextFilter
	| CheckBoxFilter | TriStateFilter | SortFilter | GroupFilter

export type SourcePreferenceType = 'LIST' | 'MULTI_SELECT' | 'SWITCH' | 'EDIT_TEXT'

export interface SourcePreference {
	key: string
	title: string
	summary: string
	type: SourcePreferenceType
	entries: string[]
	entryValues: string[]
	currentValue: string
	defaultValue: string
}

export interface FilterInput {
	name: string
	select?:   { state: number }
	text?:     { state: string }
	checkbox?: { state: boolean }
	tristate?: { state: number }
	group?:    { children: FilterInput[] }
	sort?:     { hasState: boolean; index?: number | null; ascending?: boolean | null }
}

export type SettingType   = 'BOOL' | 'INT' | 'STRING'
export type SettingKind   = 'BOOTSTRAP' | 'RUNTIME'
export type SettingScope  = 'LIVE' | 'SANDBOX_RESTART' | 'FULL_RESTART'
export type SettingSource = 'FILE' | 'DB' | 'DEFAULT'

export interface ServerSetting {
	key: string
	value: string
	default: string
	type: SettingType
	kind: SettingKind
	scope: SettingScope
	source: SettingSource
	editable: boolean
	description: string
}

export interface UpdateSettingResult {
	setting: ServerSetting
	restartRequired: boolean
}

export type FilterField = 'GENRE' | 'TAG' | 'TITLE' | 'DESCRIPTION'
export type ContentBlockLevel = 'MODERATE' | 'STRICT'

export interface ContentFilterRule {
	id: string
	category: string
	field: FilterField
	keyword: string
	minWeight: number
	blockLevel: ContentBlockLevel
	isDefault: boolean
}

export interface AddContentFilterRuleInput {
	category: string
	field: FilterField
	keyword: string
	minWeight?: number
	blockLevel: ContentBlockLevel
}

export type CloudflareSolverState = 'NOT_INSTALLED' | 'DOWNLOADING' | 'INSTALLED' | 'RUNNING' | 'ERROR'

export interface CloudflareSolver {
	state: CloudflareSolverState
	downloadProgress: number
	error: string | null
	supportedOnPlatform: boolean
}

export interface WebUIStatus {
	enabled: boolean
	custom: boolean
	version: string | null
	latestVersion: string | null
	updating: boolean
	lastCheckedAt: string | null
	error: string | null
}

export interface MetadataSource {
	key: string
	label: string
	site: string
	credit: string | null
	creditUrl: string | null
	covers: ContentType[]
	searchable: boolean
	optional: boolean
	enabled: boolean
	download: MetadataDownload | null
}

export interface MetadataDownload {
	running: boolean
	/** Missing on older servers. */
	step?: 'DOWNLOAD' | 'MATCH' | 'KEEP' | null
	/** 0 to 1, during DOWNLOAD. */
	progress?: number | null
	everyDays: number
	lastImportedAt: string | null
	nextRunAt: string
	matched: number
	error: string | null
	skipped: boolean
	keep: boolean
	kept: boolean
	size: number | null
}
