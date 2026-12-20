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
  // The server's saved progress for an unfinished chapter or episode: how far through, and for video the position and length.
  saved?:        { fraction: number; positionSeconds: number | null; durationSeconds: number | null }
  manga?: {
    id:           string
    title:        string
    thumbnailUrl: string
    inLibrary:    boolean
  } | null
}