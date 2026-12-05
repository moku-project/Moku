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
  /** The source this chapter comes from, when the title has several. */
  sourceId?:     string
  manga?: {
    id:           string
    title:        string
    thumbnailUrl: string
    inLibrary:    boolean
  } | null
}