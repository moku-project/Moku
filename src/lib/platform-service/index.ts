import type {
  PlatformAdapter, PlatformFeature, DiscordPresence, UpdateProgress, BackendEvent, FileDropEvent,
} from '#lib/platform-adapters/types.ts'

let adapter: PlatformAdapter | null = null

export function initPlatformService(a: PlatformAdapter): void {
  adapter = a
}

function get(): PlatformAdapter {
  if (!adapter) throw new Error('PlatformService not initialized')
  return adapter
}

export const platformService = {
  get platform()                                            { return get().platform },

  isSupported: (f: PlatformFeature)                        => adapter?.isSupported(f) ?? false,
  init:        ()                                          => get().init(),
  destroy:     ()                                          => get().destroy(),

  loadStore:   (key: string)                               => get().loadStore(key),
  saveStore:   (key: string, value: unknown)               => get().saveStore(key, value),

  storeCredential: (k: string, v: string)                  => get().storeCredential(k, v),
  getCredential:   (k: string)                             => get().getCredential(k),
  biometricAvailable:    ()                                => get().biometricAvailable(),
  authenticateBiometric: (reason: string)                  => get().authenticateBiometric(reason),

  readFile:        (path: string)                          => get().readFile(path),
  writeFile:       (path: string, data: Uint8Array)        => get().writeFile(path, data),
  pickFolder:      ()                                      => get().pickFolder(),
  pickFile:        (extensions?: string[])                 => get().pickFile(extensions),
  importMihonBackupFile: ()                                => get().importMihonBackupFile(),
  pickExtensionFile: ()                                    => get().pickExtensionFile(),
  saveAppBackup:   (name: string, bytes: Uint8Array)        => get().saveAppBackup(name, bytes),
  saveImage:       (name: string, bytes: Uint8Array)        => get().saveImage(name, bytes),
  autoBackup:      (bytes: Uint8Array)                     => get().autoBackup(bytes),
  openAppBackup:   ()                                      => get().openAppBackup(),
  pickImportPaths: (directory: boolean)                    => get().pickImportPaths(directory),
  checkPathExists: (path: string)                          => get().checkPathExists(path),
  createDirectory: (path: string)                          => get().createDirectory(path),
  openPath:        (path: string)                          => get().openPath(path),
  getDefaultDownloadsPath: ()                              => get().getDefaultDownloadsPath(),
  getStorageInfo:  (downloadsPath: string)                 => get().getStorageInfo(downloadsPath),
  getAutoBackupDir:()                                      => get().getAutoBackupDir(),
  listSystemFonts: ()                                      => get().listSystemFonts(),
  readDir:         (path: string)                          => get().readDir(path),
  copyIntoLibrary: (from: string, to: string)              => get().copyIntoLibrary(from, to),
  joinPath:        (...parts: string[])                    => get().joinPath(...parts),
  baseName:        (path: string)                          => get().baseName(path),
  dirName:         (path: string)                          => get().dirName(path),
  onFileDrop:      (cb: (e: FileDropEvent) => void)        => get().onFileDrop(cb),

  fetchImage:      (url: string, headers: Record<string, string>) => get().fetchImage(url, headers),
  fetchExternal:   (url: string, init: RequestInit)        => get().fetchExternal(url, init),

  setTitle:         (title: string)                        => get().setTitle(title),
  minimize:         ()                                     => get().minimize(),
  maximize:         ()                                     => get().maximize(),
  close:            ()                                     => get().close(),
  toggleFullscreen: ()                                     => get().toggleFullscreen(),
  onFullscreenChange: (cb: (fullscreen: boolean) => void)  => get().onFullscreenChange(cb),
  hideWindow:       ()                                     => get().hideWindow(),
  windowSize:       ()                                     => get().windowSize(),
  onWindowFocus:    (cb: () => void)                       => get().onWindowFocus(cb),
  onCloseRequested: (cb: () => void)                       => get().onCloseRequested(cb),
  onTrayQuit:       (cb: () => void)                       => get().onTrayQuit(cb),
  isMac:            ()                                     => get().isMac(),

  startBackend:     ()                                     => get().startBackend(),
  restartBackend:   ()                                     => get().restartBackend(),
  backendDataDir:   ()                                     => get().backendDataDir(),
  getBackendLog:    ()                                     => get().getBackendLog(),
  onBackendLog:     (cb: (line: string) => void)           => get().onBackendLog(cb),
  onBackendEvent:   (cb: (e: BackendEvent) => void)        => get().onBackendEvent(cb),

  setDiscordPresence:   (p: DiscordPresence)               => get().setDiscordPresence(p),
  clearDiscordPresence: ()                                  => get().clearDiscordPresence(),

  getVersion:        ()                                    => get().getVersion(),
  openExternal:      (url: string)                         => get().openExternal(url),
  checkForAppUpdate: ()                                    => get().checkForAppUpdate(),
  installAppUpdate:  (tag: string)                         => get().installAppUpdate(tag),
  restartApp:        ()                                    => get().restartApp(),
  exitApp:           ()                                    => get().exitApp(),
  listReleases:      ()                                    => get().listReleases(),

  clearMokuCache:     ()                                   => get().clearMokuCache(),

  onUpdateProgress:  (cb: (p: UpdateProgress) => void)     => get().onUpdateProgress(cb),
  onUpdateLaunching: (cb: () => void)                      => get().onUpdateLaunching(cb),
}