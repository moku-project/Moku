export interface ChapterRef {
  id: string
  chapterNumber: number
  uploadDate?: string
  lastPageRead?: number
}

export interface Manga {
  id:           string
  title:        string
  thumbnailUrl: string
  hasCoverOverride?: boolean
  downloadFolderPath?: string | null
  inLibrary:    boolean

  downloadCount?: number
  unreadCount?:   number
  bookmarkCount?: number

  contentType?: import('#lib/server-adapters/types.ts').ContentType
  description?: string | null
  status?:      string | null
  author?:      string | null
  artist?:      string | null
  year?:        number | null
  genre?:       string[]
  tags?:        string[]
  realUrl?:     string | null
  sourceId?:    string
  sourceEntryId?:  string
  extensionId?:    string

  inLibraryAt?:             string | null
  lastFetchedAt?:           string | null
  chaptersLastFetchedAt?:   string | null
  thumbnailUrlLastFetched?: string | null
  addedAt?:                 number
  lastReadAt?:              number
  latestChapterSeenAt?:     number

  updateStrategy?: 'ALWAYS_UPDATE' | 'ONLY_FETCH_ONCE'

  latestUploadedChapter?: ChapterRef | null
  lastReadChapter?:       ChapterRef | null
  firstUnreadChapter?:    ChapterRef | null
  highestNumberedChapter?: ChapterRef | null

  source?: { id: string; name: string; displayName: string; isNsfw?: boolean; iconUrl?: string | null } | null
  sourceName?: string | null
  chapters?: { totalCount: number }
  metadata?: Partial<import('#lib/server-adapters/types.ts').MediaMetadata> | null
  trackLinks?: import('#lib/server-adapters/types.ts').TrackLink[]
  sources?: import('#lib/server-adapters/types.ts').MediaSource[]
  names?: import('#lib/server-adapters/types.ts').TitleName[]
}

