import { invoke }                                          from '@tauri-apps/api/core'
import { getCurrentWindow }                                from '@tauri-apps/api/window'
import { getCurrentWebview }                               from '@tauri-apps/api/webview'
import { listen }                                          from '@tauri-apps/api/event'
import { join, basename, dirname }                         from '@tauri-apps/api/path'
import { open }                                            from '@tauri-apps/plugin-dialog'
import { readFile, writeFile, readDir }                    from '@tauri-apps/plugin-fs'
import { platform }                                        from '@tauri-apps/plugin-os'
import { fetch as tauriFetch }                             from '@tauri-apps/plugin-http'
import { open as openUrl }                                 from '@tauri-apps/plugin-shell'
import { getVersion }                                      from '@tauri-apps/api/app'
import { connect, disconnect, setActivity, clearActivity } from 'tauri-plugin-discord-rpc-api'
import { compareVersions, isPrerelease }                  from '#lib/core/version.ts'
import type {
  PlatformAdapter, PlatformFeature, Platform,
  DiscordPresence,
  AppUpdateInfo, StorageInfo, ReleaseInfo,
  UpdateProgress, BackendEvent, FileDropEvent, DirEntry, WindowSize,
} from '#lib/platform-adapters/types.ts'

const DISCORD_APP_ID = '1487894643613106298'

export class TauriAdapter implements PlatformAdapter {
  readonly platform: Platform = 'tauri'

  async init() {
    await connect(DISCORD_APP_ID).catch(() => {})
  }

  async destroy() {
    await disconnect().catch(() => {})
  }

  isSupported(feature: PlatformFeature): boolean {
    const supported: PlatformFeature[] = [
      'biometric-auth',
      'native-window', 'filesystem', 'app-updates', 'discord-rpc',
    ]
    return supported.includes(feature)
  }

  async loadStore(key: string): Promise<unknown> {
    const raw = await invoke<string | null>('load_store', { key })
    return raw === null ? null : JSON.parse(raw)
  }

  async saveStore(key: string, value: unknown): Promise<void> {
    await invoke('save_store', { key, value: JSON.stringify(value) })
  }

  async storeCredential(key: string, value: string): Promise<void> {
    await invoke('store_credential', { key, value })
  }

  async getCredential(key: string): Promise<string | null> {
    try {
      return await invoke<string | null>('get_credential', { key })
    } catch {
      return null
    }
  }

  async biometricAvailable(): Promise<boolean> {
    return invoke<boolean>('windows_hello_available').catch(() => false)
  }

  async authenticateBiometric(reason: string): Promise<void> {
    await invoke('windows_hello_authenticate', { reason })
  }

  async readFile(path: string): Promise<Uint8Array> {
    return readFile(path)
  }

  async writeFile(path: string, data: Uint8Array): Promise<void> {
    await writeFile(path, data)
  }

  async pickFolder(): Promise<string | null> {
    const result = await open({ directory: true, multiple: false })
    return typeof result === 'string' ? result : null
  }

  async pickFile(extensions?: string[]): Promise<string | null> {
    const result = await open({
      directory: false,
      multiple: false,
      filters: extensions?.length ? [{ name: 'File', extensions }] : undefined,
    })
    return typeof result === 'string' ? result : null
  }

  async importMihonBackupFile(): Promise<Uint8Array | null> {
    try {
      const bytes = await invoke<ArrayBuffer>('import_mihon_backup')
      return new Uint8Array(bytes)
    } catch (e) {
      if (String(e).includes('Cancelled')) return null
      throw e
    }
  }

  async pickExtensionFile(): Promise<{ name: string; bytes: Uint8Array } | null> {
    try {
      // Raw response: [name length: u32 LE][name UTF-8][file bytes].
      const buf     = new Uint8Array(await invoke<ArrayBuffer>('pick_extension_file'))
      const nameLen = new DataView(buf.buffer, buf.byteOffset, 4).getUint32(0, true)
      const name    = new TextDecoder().decode(buf.subarray(4, 4 + nameLen))
      return { name, bytes: buf.subarray(4 + nameLen) }
    } catch (e) {
      if (String(e).includes('Cancelled')) return null
      throw e
    }
  }

  async autoBackup(bytes: Uint8Array): Promise<void> {
    await invoke('auto_backup_app_data', bytes)
  }

  async saveAppBackup(_name: string, bytes: Uint8Array): Promise<boolean> {
    try {
      await invoke('export_app_data', bytes)
      return true
    } catch (e) {
      if (String(e).includes('Cancelled')) return false
      throw e
    }
  }

  async saveImage(name: string, bytes: Uint8Array): Promise<boolean> {
    try {
      await invoke('save_image', bytes, { headers: { 'x-file-name': encodeURIComponent(name) } })
      return true
    } catch (e) {
      if (String(e).includes('Cancelled')) return false
      throw e
    }
  }

  async openAppBackup(): Promise<Uint8Array | null> {
    try {
      return new Uint8Array(await invoke<ArrayBuffer>('import_app_data'))
    } catch (e) {
      if (String(e).includes('Cancelled')) return null
      throw e
    }
  }

  async pickImportPaths(directory: boolean): Promise<string[]> {
    // recursive: the picked folders join the fs scope with everything under them, which the copy needs.
    const result = await open({ directory, multiple: true, recursive: true })
    if (!result) return []
    return Array.isArray(result) ? result : [result]
  }

  async checkPathExists(path: string): Promise<boolean> {
    return invoke('check_path_exists', { path })
  }

  async createDirectory(path: string): Promise<void> {
    await invoke('create_directory', { path })
  }

  async openPath(path: string): Promise<void> {
    await invoke('open_path', { path })
  }

  async getDefaultDownloadsPath(): Promise<string> {
    return invoke('get_default_downloads_path')
  }

  async getStorageInfo(downloadsPath: string): Promise<StorageInfo> {
    return invoke('get_storage_info', { downloadsPath })
  }

  async getAutoBackupDir(): Promise<string> {
    return invoke('get_auto_backup_dir')
  }

  async listSystemFonts(): Promise<string[]> {
    return invoke('list_system_fonts')
  }

  async readDir(path: string): Promise<DirEntry[]> {
    return (await readDir(path)).map(e => ({ name: e.name, isDirectory: e.isDirectory }))
  }

  // Via Rust: the webview can't reach files nested in a dropped folder.
  async copyIntoLibrary(from: string, to: string): Promise<void> {
    await invoke('copy_into_library', { from, to })
  }

  joinPath(...parts: string[]): Promise<string> { return join(...parts) }
  baseName(path: string): Promise<string>       { return basename(path) }
  dirName(path: string): Promise<string>        { return dirname(path) }

  async onFileDrop(cb: (e: FileDropEvent) => void): Promise<() => void> {
    return getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (payload.type === 'drop') cb({ type: 'drop', paths: payload.paths })
      else if (payload.type === 'over' || payload.type === 'leave') cb({ type: payload.type })
    })
  }

  async fetchImage(url: string, headers: Record<string, string>): Promise<Blob> {
    const res = await tauriFetch(url, { method: 'GET', headers })
    if (!res.ok) throw new Error(`${res.status}`)
    return res.blob()
  }

  fetchExternal(url: string, init: RequestInit): Promise<Response> {
    return tauriFetch(url, init)
  }

  async setTitle(title: string): Promise<void> {
    await getCurrentWindow().setTitle(title)
  }

  async minimize(): Promise<void> {
    await getCurrentWindow().minimize()
  }

  async maximize(): Promise<void> {
    const win = getCurrentWindow()
    await (await win.isMaximized() ? win.unmaximize() : win.maximize())
  }

  async close(): Promise<void> {
    await getCurrentWindow().close()
  }

  async toggleFullscreen(): Promise<void> {
    const win = getCurrentWindow()
    await win.setFullscreen(!await win.isFullscreen())
  }

  // Tauri has no fullscreen event, but entering or leaving it resizes the window.
  async onFullscreenChange(cb: (fullscreen: boolean) => void): Promise<() => void> {
    const win = getCurrentWindow()
    let timer: ReturnType<typeof setTimeout> | undefined
    cb(await win.isFullscreen())
    const unlisten = await win.onResized(() => {
      clearTimeout(timer)
      timer = setTimeout(async () => cb(await win.isFullscreen()), 100)
    })
    return () => { clearTimeout(timer); unlisten() }
  }

  async hideWindow(): Promise<void> {
    await getCurrentWindow().hide()
  }

  async windowSize(): Promise<WindowSize> {
    const win = getCurrentWindow()
    const [size, scale] = await Promise.all([win.innerSize(), win.scaleFactor()])
    return { width: size.width / scale, height: size.height / scale, scale }
  }

  onWindowFocus(cb: () => void): Promise<() => void> {
    return getCurrentWindow().onFocusChanged(cb)
  }

  onCloseRequested(cb: () => void): Promise<() => void> {
    return getCurrentWindow().listen('tauri://close-requested', cb)
  }

  onTrayQuit(cb: () => void): Promise<() => void> {
    return listen('tray-quit', cb)
  }

  isMac(): boolean {
    return platform() === 'macos'
  }

  async startBackend(): Promise<string | null> {
    await invoke('start_backend')
    // After a reload the server won't announce its address again.
    return invoke<string | null>('backend_url')
  }

  async restartBackend(): Promise<void> {
    await invoke('restart_backend')
  }

  backendDataDir(): Promise<string | null> {
    return invoke<string | null>('backend_data_dir')
  }

  getBackendLog(): Promise<string[]> {
    return invoke<string[]>('get_backend_log')
  }

  onBackendLog(cb: (line: string) => void): Promise<() => void> {
    return listen<string>('backend-log', e => cb(e.payload))
  }

  onBackendEvent(cb: (e: BackendEvent) => void): Promise<() => void> {
    return listen<BackendEvent>('backend', e => cb(e.payload))
  }

  async setDiscordPresence(presence: DiscordPresence): Promise<void> {
    await setActivity(presence).catch(() => {})
  }

  async clearDiscordPresence(): Promise<void> {
    await clearActivity().catch(() => {})
  }

  async getVersion(): Promise<string> {
    return getVersion()
  }

  async openExternal(url: string): Promise<void> {
    await openUrl(url)
  }

  async checkForAppUpdate(): Promise<AppUpdateInfo | null> {
    const releases = await invoke<Array<{ tag_name: string; html_url: string; body: string }>>('list_releases')
    const current  = await getVersion()
    const valid    = releases.filter(r => r.tag_name?.trim() && (isPrerelease(current) || !isPrerelease(r.tag_name)))
    if (!valid.length) return null

    const latest = valid.map(r => r.tag_name).sort((a, b) => compareVersions(b, a))[0]
    if (compareVersions(latest, current) <= 0) return null

    const rel = valid.find(r => r.tag_name === latest)!
    return { version: latest.replace(/^v/, ''), url: rel.html_url, notes: rel.body }
  }

  async installAppUpdate(tag: string): Promise<void> {
    await invoke('download_and_install_update', { tag })
  }

  async restartApp(): Promise<void> {
    await invoke('restart_app')
  }

  async exitApp(): Promise<void> {
    await invoke('exit_app')
  }

  async listReleases(): Promise<ReleaseInfo[]> {
    const all = await invoke<ReleaseInfo[]>('list_releases')
    return all.filter(r => typeof r.tag_name === 'string' && r.tag_name.trim())
  }

  async clearMokuCache(): Promise<void> {
    await invoke('clear_moku_cache')
  }

  async onUpdateProgress(cb: (p: UpdateProgress) => void): Promise<() => void> {
    return listen<UpdateProgress>('update-progress', e => cb(e.payload))
  }

  async onUpdateLaunching(cb: () => void): Promise<() => void> {
    return listen('update-launching', cb)
  }
}