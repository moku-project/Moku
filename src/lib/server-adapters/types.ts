
export type ContentType = 'NOVEL' | 'MANGA' | 'ANIME'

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
	extensionRemovedAt: string | null
	addedAt: string
	unreadCount: number
	downloadCount: number
	chapterCount?: number
	latestChapter?: { number: number | null; uploadedAt: string | null } | null
	sourceName?: string
	source: Extension | null
	chapters: Chapter[]
	readingProgress: ReadingProgress[]
	tags: string[]
	genres: string[]
	folders: Folder[]
	trackLinks?: TrackLink[]
	metadata?: MediaMetadata | null
	/** Where the title is read from, active first. Absent from servers before title sources. */
	sources?: MediaSource[]
	/** Every name the title goes by: its sources' names, then its metadata match's. */
	names?: TitleName[]
}

/** One name a title goes by. */
export interface TitleName {
	name: string
	/** source: what one of the title's sources calls it; metadata: a name its metadata match lists. */
	origin: 'source' | 'metadata'
	/** english, romaji, native or synonym, for metadata names. */
	kind: string | null
}

/** A library title that looks like the same work as another. */
export interface DuplicateTitle {
	mediaId: string
	title: string
	/** Both are matched to the same metadata entry. */
	certain: boolean
	/** How alike their closest names are, 0 to 1. */
	score: number
}

/** One place a title is read from: an entry in an extension's source, or the local library. */
export interface MediaSource {
	id: string
	kind: 'extension' | 'local'
	extensionId: string | null
	extensionName: string
	packageName: string
	externalId: string
	/** What the source calls the entry, and its cover there. */
	title: string
	coverUrl: string | null
	active: boolean
	priority: number
	chapterCount: number
	/** The extension is installed, so the source can be read from. */
	available: boolean
	extensionRemovedAt: string | null
	chaptersSyncedAt: string | null
	addedAt: string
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
	readingProgress: ReadingProgress | null
	download: Download | null
	pages: string[] | null
	pageCount: number | null
	pdfSource: boolean
	videoUrl: string | null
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

export interface SearchResponse {
	results: SearchResult[]
	hasNextPage: boolean
}

export interface MangaInfo {
	id:            string | null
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

export interface BackupImportResult {
	mangaImported: number
	mangaSkipped: number
	categoriesImported: number
	trackingImported: number
	warnings: string[]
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
	/** Content types the folder is designated for; empty means all. */
	contentTypes: ContentType[]
}
export type LibraryUpdateTrigger = 'MANUAL' | 'APP_OPEN'
export type RefreshInterval = 'DAILY' | 'WEEKLY' | 'MANUAL'

export interface AutomationSettings {
	enabled: boolean
	enforceGlobal: boolean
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

/** Per-series overrides; null means the global setting applies. */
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
	/** When the server first saw the chapter; only chapterUpdates sets it. */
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

export interface TrackerLibraryEntry {
	remoteId: string
	title: string
	titleRomaji: string | null
	titleEnglish: string | null
	status: string
	progress: number
	score: number
	coverUrl: string | null
	mediaType: string | null
	url: string | null
	totalChapters: number | null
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
	malId: number | null
	malUrl: string | null
	confidence: number | null
	locked: boolean
	matchedAt: string | null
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

/** The Moku WebUI a Tsunagu serves at / for browsers. */
export interface WebUIStatus {
	enabled: boolean
	/** A build from webui_dir or a package, which Tsunagu serves as-is and never updates. */
	custom: boolean
	version: string | null
	latestVersion: string | null
	updating: boolean
	lastCheckedAt: string | null
	error: string | null
}
