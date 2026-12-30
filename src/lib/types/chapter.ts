export interface Chapter {
  id:            string
  name:          string
  chapterNumber: number
  sourceOrder:   number
  read:          boolean
  downloaded:    boolean
  bookmarked:    boolean
  pageCount:     number
  pdfSource?:    boolean
  pages?:        string[]
  mangaId:       string
  fetchedAt?:    string
  uploadDate?:   string | null
  realUrl?:      string | null
  lastPageRead?: number
  lastReadAt?:   string
  scanlator?:    string | null
  // Server progress for an unfinished chapter; video also has position and length.
  saved?:        { fraction: number; positionSeconds: number | null; durationSeconds: number | null }
  manga?: {
    id:           string
    title:        string
    thumbnailUrl: string
    inLibrary:    boolean
  } | null
}