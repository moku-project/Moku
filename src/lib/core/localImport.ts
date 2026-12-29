import { platformService } from '#lib/platform-service/index.ts'
import type { DirEntry } from '#lib/platform-adapters/types.ts'
import { t } from '#lib/i18n/index.svelte.ts'
import { errorMessage } from '#lib/core/util.ts'

const { readDir, joinPath, baseName, dirName, copyIntoLibrary, createDirectory } = platformService

const imageExts   = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.bmp'])
const archiveExts = new Set(['.cbz', '.zip', '.cbr', '.rar', '.cb7', '.7z', '.cbt', '.tar', '.pdf'])
const videoExts   = new Set(['.mp4', '.mkv', '.webm', '.m4v', '.avi', '.mov'])
const textExts    = new Set(['.txt', '.html', '.htm', '.xhtml', '.md'])
const bookExts    = new Set(['.epub', '.docx'])

// Must match backend/internal/localsource/scan.go's dirKind map
type ContentKind = 'manga' | 'anime' | 'novel'
const kindDirName: Record<ContentKind, string> = { manga: 'manga', anime: 'anime', novel: 'novels' }

function extOf(name: string): string {
  const i = name.lastIndexOf('.')
  return i < 0 ? '' : name.slice(i).toLowerCase()
}

function stripExt(name: string): string {
  const i = name.lastIndexOf('.')
  return i < 0 ? name : name.slice(0, i)
}

function detectUnitKind(entries: DirEntry[]): ContentKind | null {
  const files = entries.filter(e => !e.isDirectory)
  if (files.length === 0) return null
  if (files.some(e => videoExts.has(extOf(e.name)))) return 'anime'
  if (files.some(e => textExts.has(extOf(e.name)))) return 'novel'
  if (files.every(e => imageExts.has(extOf(e.name)))) return 'manga'
  return null
}

async function detectSeriesKind(path: string, entries: DirEntry[]): Promise<ContentKind> {
  for (const e of entries) {
    if (!e.isDirectory) {
      const ext = extOf(e.name)
      if (archiveExts.has(ext)) return 'manga'
      if (videoExts.has(ext)) return 'anime'
      if (textExts.has(ext) || bookExts.has(ext)) return 'novel'
      continue
    }
    const sub = await readDir(await joinPath(path, e.name)).catch(() => null)
    if (!sub) continue
    const kind = detectUnitKind(sub)
    if (kind) return kind
  }
  return 'manga'
}

type Progress = (copied: number, total: number) => void

async function countFiles(path: string): Promise<number> {
  const entries = await readDir(path).catch(() => null)
  if (!entries) return 1 // a plain file, not a directory
  let n = 0
  for (const entry of entries) {
    n += entry.isDirectory ? await countFiles(await joinPath(path, entry.name)) : 1
  }
  return n
}

async function copyDirRecursive(src: string, dest: string, tick: () => void): Promise<void> {
  await createDirectory(dest)
  for (const entry of await readDir(src)) {
    const s = await joinPath(src, entry.name)
    const d = await joinPath(dest, entry.name)
    if (entry.isDirectory) await copyDirRecursive(s, d, tick)
    else { await copyIntoLibrary(s, d); tick() }
  }
}

export interface ImportResult {
  imported: string[]
  errors: { path: string; message: string }[]
}

async function seriesTitleFor(path: string, name: string, isSibling: (ext: string) => boolean): Promise<string> {
  const parent = await dirName(path)
  const siblings = await readDir(parent).catch(() => null)
  const hasSiblingChapters = siblings?.some(e => !e.isDirectory && e.name !== name && isSibling(extOf(e.name))) ?? false
  return hasSiblingChapters ? await baseName(parent) : stripExt(name)
}

async function importOnePath(path: string, mediaDir: string, tick: () => void): Promise<string> {
  const name = await baseName(path)
  const ext = extOf(name)

  if (archiveExts.has(ext)) {
    const title = await seriesTitleFor(path, name, e => archiveExts.has(e))
    const destDir = await joinPath(mediaDir, 'local', 'manga', title)
    await createDirectory(destDir)
    await copyIntoLibrary(path, await joinPath(destDir, name))
    tick()
    return title
  }
  if (bookExts.has(ext)) {
    // A book file is a whole title by itself - its own name is the title.
    const title = stripExt(name)
    const destDir = await joinPath(mediaDir, 'local', kindDirName.novel, title)
    await createDirectory(destDir)
    await copyIntoLibrary(path, await joinPath(destDir, name))
    tick()
    return title
  }
  if (videoExts.has(ext) || textExts.has(ext)) {
    const kind: ContentKind = videoExts.has(ext) ? 'anime' : 'novel'
    const isSibling = videoExts.has(ext) ? (e: string) => videoExts.has(e) : (e: string) => textExts.has(e)
    const title = await seriesTitleFor(path, name, isSibling)
    const destDir = await joinPath(mediaDir, 'local', kindDirName[kind], title, stripExt(name))
    await createDirectory(destDir)
    await copyIntoLibrary(path, await joinPath(destDir, name))
    tick()
    return title
  }

  const entries = await readDir(path).catch(() => null)
  if (!entries) {
    throw new Error(t('notices.localImport.unsupported', { name }))
  }

  const unitKind = detectUnitKind(entries)
  if (unitKind) {
    const parent = await dirName(path)
    const siblingDirs = await readDir(parent).catch(() => null)
    const hasSiblingChapters = siblingDirs?.some(e => e.isDirectory && e.name !== name) ?? false
    const title = hasSiblingChapters ? await baseName(parent) : name
    await copyDirRecursive(path, await joinPath(mediaDir, 'local', kindDirName[unitKind], title, name), tick)
    return title
  }

  const seriesKind = await detectSeriesKind(path, entries)
  await copyDirRecursive(path, await joinPath(mediaDir, 'local', kindDirName[seriesKind], name), tick)
  return name
}

export async function importLocalPaths(paths: string[], mediaDir: string, onProgress?: Progress): Promise<ImportResult> {
  const imported: string[] = []
  const errors: ImportResult['errors'] = []

  const counts = await Promise.all(paths.map(p => countFiles(p).catch(() => 1)))
  const total = counts.reduce((a, b) => a + b, 0)
  let copied = 0
  const tick = () => { copied++; onProgress?.(copied, total) }
  onProgress?.(0, total)

  for (const path of paths) {
    try {
      imported.push(await importOnePath(path, mediaDir, tick))
    } catch (e) {
      errors.push({ path, message: errorMessage(e) })
    }
  }
  return { imported, errors }
}
