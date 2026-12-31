import { DEFAULT_KEYBINDS, type Keybinds } from '#lib/core/keybinds/defaultBinds.ts'
import { LIBRARY_SORT_VERSION } from '#lib/core/librarySort.ts'
import type { ChapterShowFilter } from '#lib/core/chapterList.ts'
import type { ContentType } from '#lib/server-adapters/types.ts'
import type { LibraryStatusFilter, LibraryTrackerStatusFilter, LibraryContentFilter } from '#lib/state/library.svelte.ts'
import type { LibrarySortOption } from '#lib/core/librarySort.ts'

export type PageStyle = 'auto' | 'paged' | 'strip'

export const ZOOM_STEP = 0.05
export const ZOOM_MIN = 0.1
export const ZOOM_MAX = 3.0
export const UI_ZOOM_MIN = 50
export const UI_ZOOM_MAX = 200
export type PageTransition = 'none' | 'fade' | 'slide' | 'flip'
export type FitMode = 'width' | 'height' | 'screen' | 'original'
export type ReadingDirection = 'ltr' | 'rtl'
export type TapZoneLayout = 'default' | 'kindle' | 'disabled'
export type ChapterSortDir = 'desc' | 'asc'
export type ChapterSortMode = 'source' | 'chapterNumber' | 'uploadDate'
export type ContentLevel = 'strict' | 'moderate' | 'unrestricted'
export type LibraryCardSize = 'small' | 'medium' | 'large' | 'huge'
export type ContentTypeFilter = 'all' | ContentType


export type LibrarySortDir = 'asc' | 'desc'
export type BuiltinTheme = 'original' | 'dark' | 'light' | 'light-contrast' | 'midnight' | 'warm'
export type Theme = BuiltinTheme | string

export interface ThemeTokens {
	'bg-void': string
	'bg-base': string
	'bg-surface': string
	'bg-raised': string
	'bg-overlay': string
	'bg-subtle': string
	'border-dim': string
	'border-base': string
	'border-strong': string
	'border-focus': string
	'text-primary': string
	'text-secondary': string
	'text-muted': string
	'text-faint': string
	'text-disabled': string
	accent: string
	'accent-dim': string
	'accent-muted': string
	'accent-fg': string
	'accent-bright': string
	'color-error': string
	'color-error-bg': string
	'color-success': string
	'color-info': string
	'color-info-bg': string
}

export interface CustomTheme {
	id: string
	name: string
	tokens: ThemeTokens
}

export const DEFAULT_THEME_TOKENS: ThemeTokens = {
	'bg-void': '#020403',
	'bg-base': '#0a0d0b',
	'bg-surface': '#0f1211',
	'bg-raised': '#141715',
	'bg-overlay': '#191d1b',
	'bg-subtle': '#1f2321',
	'border-dim': '#242726',
	'border-base': '#2e312f',
	'border-strong': '#3a3e3c',
	'border-focus': '#418b6b',
	'text-primary': '#f0efec',
	'text-secondary': '#c8c6c0',
	'text-muted': '#8a8880',
	'text-faint': '#4e4d4a',
	'text-disabled': '#2a2a28',
	accent: '#6acea2',
	'accent-dim': '#2e644d',
	'accent-muted': '#183428',
	'accent-fg': '#b8e8cf',
	'accent-bright': '#86e5b9',
	'color-error': '#c47a7a',
	'color-error-bg': '#1f1212',
	'color-success': '#5cc898',
	'color-info': '#7a9ec4',
	'color-info-bg': '#121a1f',
}

export interface MangaPrefs {
	autoDownload: boolean
	downloadAhead: number
	deleteOnRead: boolean
	deleteDelayHours: number
	maxKeepChapters: number
	pauseUpdates: boolean
	refreshInterval: 'global' | 'daily' | 'weekly' | 'manual'
	preferredScanlator: string
	scanlatorFilter: string[]
	scanlatorBlacklist: string[]
	scanlatorForce: boolean
	chapterShow: ChapterShowFilter
	autoDownloadScanlators: string[]
	coverUrl?: string
	preferredVideoSource?: string
}

export const DEFAULT_MANGA_PREFS: MangaPrefs = {
	autoDownload: false,
	downloadAhead: 0,
	deleteOnRead: false,
	deleteDelayHours: 0,
	maxKeepChapters: 0,
	pauseUpdates: false,
	refreshInterval: 'global',
	preferredScanlator: '',
	scanlatorFilter: [],
	scanlatorBlacklist: [],
	scanlatorForce: false,
	chapterShow: {},
	autoDownloadScanlators: [],
}

export interface ReaderSettings {
	pageStyle: PageStyle
	doublePage: boolean
	transition: PageTransition
	fitMode: FitMode
	readingDirection: ReadingDirection
	readerZoom: number
	readerZoomMinFit: boolean
	tapZoneLayout: TapZoneLayout
	pageGap: boolean
	optimizeContrast: boolean
	offsetDoubleSpreads: boolean
	barPosition?: 'top' | 'left' | 'right'
}

export interface ReaderPreset {
	id: string
	name: string
	settings: ReaderSettings
}

export interface Settings {
	pageStyle: PageStyle
	doublePage: boolean
	transition: PageTransition
	readingDirection: ReadingDirection
	fitMode: FitMode
	readerZoom: number
	readerZoomMinFit: boolean
	tapZoneLayout: TapZoneLayout
	pageGap: boolean
	optimizeContrast: boolean
	offsetDoubleSpreads: boolean
	autoMarkRead: boolean
	autoNextChapter: boolean
	libraryCropCovers: boolean
	libraryCardSize: LibraryCardSize
	contentLevel: ContentLevel
	sourceOverridesEnabled: boolean
	nsfwAllowedSourceIds: string[]
	nsfwBlockedSourceIds: string[]
	discordRpc: boolean
	chapterSortDir: ChapterSortDir
	chapterSortMode: ChapterSortMode
	chapterPageSize: number
	uiZoom: number
	compactSidebar: boolean
	serverUrl: string
	serverAutoStart: boolean
	serverAuthUser: string
	serverAuthPass: string
	preferredExtensionLang: string
	uiLocale: string
	keybinds: Keybinds
	storageLimitGb: number | null
	markReadOnNext: boolean
	readerDebounceMs: number
	theme: Theme
	libraryBranches: boolean
	heroSlots: (number | null)[]
	mangaLinks: Record<string, string[]>
	mangaPrefs: Record<string, Partial<MangaPrefs>>
	appLockEnabled: boolean
	appLockPin: string
	appLockBiometric: boolean
	customThemes: CustomTheme[]
	hiddenCategoryIds: string[]
	defaultLibraryCategoryId: string | null
	savedIsDefaultCategory: boolean
	libraryTabSort: Record<string, { mode: LibrarySortOption; dir: LibrarySortDir }>
	librarySortVersion: number
	libraryTabStatus: Record<string, LibraryStatusFilter>
	libraryTabTrackerStatus: Record<string, LibraryTrackerStatusFilter>
	libraryTabFilters: Record<string, Partial<Record<LibraryContentFilter, boolean>>>
	maxPageWidth?: number
	extraScanDirs: string[]
	serverDownloadsPath: string
	serverLocalSourcePath: string
	libraryStatsAlways: boolean
	libraryDimFinished: boolean
	pinnedSourceIds: string[]
	readerPresets: ReaderPreset[]
	mangaReaderSettings: Record<string, ReaderSettings>
	barPosition?: 'top' | 'left' | 'right'
	trackerSyncBack: boolean
	trackerSyncBackThreshold: number | null
	trackerRespectScanlatorFilter: boolean
	pinchZoom?: boolean
	downloadToastsEnabled: boolean
	downloadAutoRetry: boolean
	hiddenLibraryTabs: string[]
	libraryPinnedTabOrder: string[]
	autoScroll?: boolean
	autoScrollSpeed?: number
	autoplayNextEpisode?: boolean
	autoEnableSubtitles?: boolean
	preferredSubtitleLang?: string
	videoUpscale?: 'off' | 'fast' | 'quality'
	videoUpscaleExperimental?: boolean
	playerManualChrome?: boolean
	systemThemeSync?: boolean
	systemThemeDark?: string
	systemThemeLight?: string
	closeAction?: 'ask' | 'tray' | 'quit'
	defaultView?: 'home' | 'library' | 'browse' | 'downloads' | 'recent' | 'extensions'
	overlayBars?: boolean
	tapToToggleBar?: boolean
	automationEnabled?: boolean
	automationDefaults?: Partial<MangaPrefs>
	lastRunVersion?: string
	hasOnboarded?: boolean
	chapterViewMode?: 'list' | 'grid'
	libraryViewMode?: 'grid' | 'list'
	contentTypeFilter: ContentTypeFilter
	readerSolidChrome?: boolean
}

export const DEFAULT_SETTINGS: Settings = {
	serverAuthUser: '',
	serverAuthPass: '',
	pageStyle: 'strip',
	doublePage: false,
	transition: 'none',
	readingDirection: 'ltr',
	fitMode: 'width',
	readerZoom: 1.0,
	readerZoomMinFit: false,
	tapZoneLayout: 'default',
	pageGap: true,
	optimizeContrast: false,
	offsetDoubleSpreads: false,
	autoMarkRead: true,
	autoNextChapter: true,
	libraryCropCovers: true,
	libraryCardSize: 'medium',
	contentLevel: 'moderate',
	sourceOverridesEnabled: false,
	nsfwAllowedSourceIds: [],
	nsfwBlockedSourceIds: [],
	discordRpc: false,
	chapterSortDir: 'desc',
	chapterSortMode: 'source',
	chapterPageSize: 25,
	uiZoom: 1.0,
	compactSidebar: false,
	serverUrl: 'http://localhost:6007',
	serverAutoStart: true,
	preferredExtensionLang: 'all',
	uiLocale: 'system',
	keybinds: DEFAULT_KEYBINDS,
	storageLimitGb: null,
	markReadOnNext: true,
	readerDebounceMs: 120,
	theme: 'dark',
	libraryBranches: true,
	heroSlots: [null, null, null, null],
	mangaLinks: {},
	mangaPrefs: {},
	appLockEnabled: false,
	appLockPin: '',
	appLockBiometric: false,
	customThemes: [],
	hiddenCategoryIds: [],
	defaultLibraryCategoryId: null,
	savedIsDefaultCategory: false,
	libraryTabSort: {},
	librarySortVersion: LIBRARY_SORT_VERSION,
	libraryTabStatus: {},
	libraryTabTrackerStatus: {},
	libraryTabFilters: {},
	extraScanDirs: [],
	serverDownloadsPath: '',
	serverLocalSourcePath: '',
	libraryStatsAlways: false,
	libraryDimFinished: false,
	pinnedSourceIds: [],
	readerPresets: [],
	mangaReaderSettings: {},
	trackerSyncBack: false,
	trackerSyncBackThreshold: 20,
	trackerRespectScanlatorFilter: true,
	pinchZoom: false,
	downloadToastsEnabled: true,
	downloadAutoRetry: false,
	hiddenLibraryTabs: [],
	libraryPinnedTabOrder: [],
	autoScroll: false,
	autoScrollSpeed: 5,
	autoplayNextEpisode: true,
	autoEnableSubtitles: true,
	preferredSubtitleLang: '',
	videoUpscale: 'off',
	videoUpscaleExperimental: false,
	readerSolidChrome: false,
	playerManualChrome: false,
	hasOnboarded: false,
	chapterViewMode: 'list',
	libraryViewMode: 'grid',
	defaultView: 'home',
	contentTypeFilter: 'all',
}
