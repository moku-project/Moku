export type PlatformFeature =
  | 'biometric-auth'
  | 'native-window'
  | 'filesystem'
  | 'app-updates'
  | 'discord-rpc'

export type Platform = 'tauri' | 'web'

export interface DiscordAssets {
  largeImage?: string
  largeText?:  string
  largeUrl?:   string
  smallImage?: string
  smallText?:  string
  smallUrl?:   string
}

export interface DiscordButton {
  label: string
  url:   string
}

export interface DiscordPresence {
  state?:      string
  details?:    string
  assets?:     DiscordAssets
  buttons?:    DiscordButton[]
  timestamps?: { start?: number; end?: number }
  activityType?:      number
  statusDisplayType?: number
}

export interface AppUpdateInfo {
  version: string
  url:     string
  notes:   string
}

export interface StorageInfo {
  manga_bytes: number
  total_bytes: number
  free_bytes:  number
  path:        string
}

export interface UpdateProgress {
  downloaded: number
  total:      number | null
}

export interface ReleaseInfo {
  tag_name:     string
  name:         string
  body:         string
  published_at: string
  html_url:     string
}

export type BackendEvent =
  | { kind: 'starting' }
  | { kind: 'ready'; url: string; version: string }
  | { kind: 'failed'; message: string; log: string }
  | { kind: 'crashed'; code: number | null; log: string }

export type FileDropEvent = { type: 'over' | 'leave' } | { type: 'drop'; paths: string[] }

export interface DirEntry {
  name:        string
  isDirectory: boolean
}

export interface WindowSize {
  width:  number
  height: number
  scale:  number
}

export interface PlatformAdapter {
  readonly platform: Platform

  init():    Promise<void>
  destroy(): Promise<void>
  isSupported(feature: PlatformFeature): boolean

  loadStore(key: string):                  Promise<unknown>
  saveStore(key: string, value: unknown):  Promise<void>

  storeCredential(key: string, value: string): Promise<void>
  getCredential(key: string):                  Promise<string | null>
  biometricMethod():                           Promise<string | null>
  authenticateBiometric(reason: string):       Promise<void>

  readFile(path: string):                  Promise<Uint8Array>
  writeFile(path: string, data: Uint8Array): Promise<void>
  pickFolder():                            Promise<string | null>
  pickFile(extensions?: string[]):         Promise<string | null>
  pickMihonBackup():                       Promise<{ name: string; bytes: Uint8Array } | null>
  pickExtensionFile():                     Promise<{ name: string; bytes: Uint8Array } | null>
  saveAppBackup(name: string, bytes: Uint8Array): Promise<boolean>
  saveImage(name: string, bytes: Uint8Array):     Promise<boolean>
  autoBackup(bytes: Uint8Array):           Promise<void>
  openAppBackup():                         Promise<Uint8Array | null>
  pickImportPaths(directory: boolean):     Promise<string[]>
  checkPathExists(path: string):           Promise<boolean>
  createDirectory(path: string):           Promise<void>
  openPath(path: string):                  Promise<void>
  getDefaultDownloadsPath():               Promise<string>
  getStorageInfo(downloadsPath: string):   Promise<StorageInfo>
  getAutoBackupDir():                      Promise<string>
  listSystemFonts():                       Promise<string[]>
  readDir(path: string):                   Promise<DirEntry[]>
  copyIntoLibrary(from: string, to: string): Promise<void>
  joinPath(...parts: string[]):            Promise<string>
  baseName(path: string):                  Promise<string>
  dirName(path: string):                   Promise<string>
  onFileDrop(cb: (e: FileDropEvent) => void): Promise<() => void>

  fetchImage(url: string, headers: Record<string, string>): Promise<Blob>
  // For other sites, which a browser would refuse without CORS.
  fetchExternal(url: string, init: RequestInit): Promise<Response>

  setTitle(title: string): Promise<void>
  minimize():              Promise<void>
  maximize():              Promise<void>
  close():                 Promise<void>
  toggleFullscreen():      Promise<void>
  // Called with the current state at once, then on every change.
  onFullscreenChange(cb: (fullscreen: boolean) => void): Promise<() => void>
  hideWindow():            Promise<void>
  windowSize():            Promise<WindowSize>
  onWindowFocus(cb: () => void):   Promise<() => void>
  onCloseRequested(cb: () => void): Promise<() => void>
  onTrayQuit(cb: () => void):       Promise<() => void>
  isMac():                 boolean

  // The server this app starts itself, on platforms that bundle one.
  startBackend():   Promise<string | null>
  restartBackend(): Promise<void>
  backendDataDir(): Promise<string | null>
  getBackendLog():  Promise<string[]>
  onBackendLog(cb: (line: string) => void):        Promise<() => void>
  onBackendEvent(cb: (e: BackendEvent) => void):   Promise<() => void>

  setDiscordPresence(presence: DiscordPresence): Promise<void>
  clearDiscordPresence():                        Promise<void>

  getVersion():                  Promise<string>
  openExternal(url: string):     Promise<void>
  checkForAppUpdate():           Promise<AppUpdateInfo | null>
  installAppUpdate(tag: string): Promise<void>
  restartApp():                  Promise<void>
  exitApp():                     Promise<void>
  listReleases():                Promise<ReleaseInfo[]>

  clearMokuCache(): Promise<void>

  onUpdateProgress(cb: (p: UpdateProgress) => void):   Promise<() => void>
  onUpdateLaunching(cb: () => void):                   Promise<() => void>
}
