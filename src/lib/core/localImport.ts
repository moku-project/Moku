import { join, basename, dirname } from '@tauri-apps/api/path'
import { readDir, mkdir, type DirEntry } from '@tauri-apps/plugin-fs'
import { invoke } from '@tauri-apps/api/core'
import { t } from '#lib/i18n/index.svelte.ts'
import { errorMessage } from '#lib/core/util.ts'

// Via Rust: the webview can't reach files nested in a dropped folder.
const copyFile = (from: string, to: string) => invoke<void>('copy_into_library', { from, to })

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
    const sub = await readDir(await join(path, e.name)).catch(() => null)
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
    n += entry.isDirectory ? await countFiles(await join(path, entry.name)) : 1
  }
  return n
}

async function copyDirRecursive(src: string, dest: string, tick: () => void): Promise<void> {
  await mkdir(dest, { recursive: true })
  for (const entry of await readDir(src)) {
    const s = await join(src, entry.name)
    const d = await join(dest, entry.name)
    if (entry.isDirectory) await copyDirRecursive(s, d, tick)
    else { await copyFile(s, d); tick() }
  }
}

export interface ImportResult {
  imported: string[]
  errors: { path: string; message: string }[]
}

async function seriesTitleFor(path: string, name: string, isSibling: (ext: string) => boolean): Promise<string> {
  const parent = await dirname(path)
  const siblings = await readDir(parent).catch(() => null)
  const hasSiblingChapters = siblings?.some(e => !e.isDirectory && e.name !== name && isSibling(extOf(e.name))) ?? false
  return hasSiblingChapters ? await basename(parent) : stripExt(name)
}

async function importOnePath(path: string, mediaDir: string, tick: () => void): Promise<string> {
  const name = await basename(path)
  const ext = extOf(name)

  if (archiveExts.has(ext)) {
    const title = await seriesTitleFor(path, name, e => archiveExts.has(e))
    const destDir = await join(mediaDir, 'local', 'manga', title)
    await mkdir(destDir, { recursive: true })
    await copyFile(path, await join(destDir, name))
    tick()
    return title
  }
  if (bookExts.has(ext)) {
    // A book file is a whole title by itself - its own name is the title.
    const title = stripExt(name)
    const destDir = await join(mediaDir, 'local', kindDirName.novel, title)
    await mkdir(destDir, { recursive: true })
    await copyFile(path, await join(destDir, name))
    tick()
    return title
  }
  if (videoExts.has(ext) || textExts.has(ext)) {
    const kind: ContentKind = videoExts.has(ext) ? 'anime' : 'novel'
    const isSibling = videoExts.has(ext) ? (e: string) => videoExts.has(e) : (e: string) => textExts.has(e)
    const title = await seriesTitleFor(path, name, isSibling)
    const destDir = await join(mediaDir, 'local', kindDirName[kind], title, stripExt(name))
    await mkdir(destDir, { recursive: true })
    await copyFile(path, await join(destDir, name))
    tick()
    return title
  }

  const entries = await readDir(path).catch(() => null)
  if (!entries) {
    throw new Error(t('notices.localImport.unsupported', { name }))
  }

  const unitKind = detectUnitKind(entries)
  if (unitKind) {
    const parent = await dirname(path)
    const siblingDirs = await readDir(parent).catch(() => null)
    const hasSiblingChapters = siblingDirs?.some(e => e.isDirectory && e.name !== name) ?? false
    const title = hasSiblingChapters ? await basename(parent) : name
    await copyDirRecursive(path, await join(mediaDir, 'local', kindDirName[unitKind], title, name), tick)
    return title
  }

  const seriesKind = await detectSeriesKind(path, entries)
  await copyDirRecursive(path, await join(mediaDir, 'local', kindDirName[seriesKind], name), tick)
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
