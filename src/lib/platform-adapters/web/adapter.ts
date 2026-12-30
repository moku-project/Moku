import { serverFetch } from '#lib/core/net/serverFetch.ts'
import type {
  PlatformAdapter, PlatformFeature, Platform,
  DiscordPresence,
  AppUpdateInfo, StorageInfo, ReleaseInfo,
  UpdateProgress, BackendEvent, FileDropEvent, DirEntry, WindowSize,
} from '#lib/platform-adapters/types.ts'

declare const __APP_VERSION__: string

const desktopOnly = (what: string) => Promise.reject(new Error(`${what} needs the desktop app`))

function pickBrowserFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true })
    input.addEventListener('cancel', () => resolve(null), { once: true })
    input.click()
  })
}

async function pickBrowserBytes(accept: string): Promise<{ name: string; bytes: Uint8Array } | null> {
  const file = await pickBrowserFile(accept)
  return file ? { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) } : null
}

function downloadBytes(name: string, bytes: Uint8Array, type: string): boolean {
  const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return true
}

export class WebAdapter implements PlatformAdapter {
  readonly platform: Platform = 'web'

  async init(): Promise<void> {}
  async destroy(): Promise<void> {}

  isSupported(_feature: PlatformFeature): boolean {
    return false
  }

  async loadStore(key: string): Promise<unknown> {
    const raw = localStorage.getItem(`moku:${key}`)
    return raw ? JSON.parse(raw) : null
  }

  async saveStore(key: string, value: unknown): Promise<void> {
    try {
      localStorage.setItem(`moku:${key}`, JSON.stringify(value))
    } catch {}
  }

  async storeCredential(key: string, value: string): Promise<void> {
    localStorage.setItem(`moku:cred:${key}`, value)
  }

  async getCredential(key: string): Promise<string | null> {
    return localStorage.getItem(`moku:cred:${key}`)
  }

  async biometricMethod(): Promise<string | null> { return null }
  authenticateBiometric(_reason: string): Promise<void> { return desktopOnly('Biometric unlock') }

  async readFile(_path: string): Promise<Uint8Array> { return new Uint8Array() }
  async writeFile(_path: string, _data: Uint8Array): Promise<void> {}
  async pickFolder(): Promise<string | null> { return null }
  async pickFile(_extensions?: string[]): Promise<string | null> { return null }
  async importMihonBackupFile(): Promise<Uint8Array | null> {
    return (await pickBrowserBytes('.tachibk'))?.bytes ?? null
  }
  async pickExtensionFile(): Promise<{ name: string; bytes: Uint8Array } | null> {
    return pickBrowserBytes('.apk')
  }
  async saveAppBackup(name: string, bytes: Uint8Array): Promise<boolean> {
    return downloadBytes(name, bytes, 'application/zip')
  }
  async saveImage(name: string, bytes: Uint8Array): Promise<boolean> {
    return downloadBytes(name, bytes, '')
  }
  // A browser has no folder to keep backups in.
  async autoBackup(_bytes: Uint8Array): Promise<void> {}
  async openAppBackup(): Promise<Uint8Array | null> {
    return (await pickBrowserBytes('.zip'))?.bytes ?? null
  }
  async pickImportPaths(_directory: boolean): Promise<string[]> { return [] }
  async checkPathExists(_path: string): Promise<boolean> { return false }
  async createDirectory(_path: string): Promise<void> {}
  async openPath(_path: string): Promise<void> {}
  async getDefaultDownloadsPath(): Promise<string> { return '' }
  async getStorageInfo(_downloadsPath: string): Promise<StorageInfo> {
    return { manga_bytes: 0, total_bytes: 0, free_bytes: 0, path: '' }
  }
  async getAutoBackupDir(): Promise<string> { return '' }
  async listSystemFonts(): Promise<string[]> { return [] }
  readDir(_path: string): Promise<DirEntry[]> { return desktopOnly('Reading folders') }
  copyIntoLibrary(_from: string, _to: string): Promise<void> { return desktopOnly('Importing files') }
  joinPath(..._parts: string[]): Promise<string> { return desktopOnly('File paths') }
  baseName(_path: string): Promise<string> { return desktopOnly('File paths') }
  dirName(_path: string): Promise<string> { return desktopOnly('File paths') }
  async onFileDrop(_cb: (e: FileDropEvent) => void): Promise<() => void> { return () => {} }

  async fetchImage(url: string, headers: Record<string, string>): Promise<Blob> {
    const res = await serverFetch(url, { method: 'GET', headers })
    if (!res.ok) throw new Error(`${res.status}`)
    return res.blob()
  }

  fetchExternal(url: string, init: RequestInit): Promise<Response> {
    return fetch(url, init)
  }

  async setTitle(title: string): Promise<void> { document.title = title }
  async minimize(): Promise<void> {}
  async maximize(): Promise<void> {}
  async close(): Promise<void> {}
  async toggleFullscreen(): Promise<void> {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen().catch(() => {})
    } else {
      await document.exitFullscreen().catch(() => {})
    }
  }
  async onFullscreenChange(cb: (fullscreen: boolean) => void): Promise<() => void> {
    const report = () => cb(!!document.fullscreenElement)
    report()
    document.addEventListener('fullscreenchange', report)
    return () => document.removeEventListener('fullscreenchange', report)
  }
  async hideWindow(): Promise<void> {}
  async windowSize(): Promise<WindowSize> {
    return { width: window.innerWidth, height: window.innerHeight, scale: window.devicePixelRatio || 1 }
  }
  async onWindowFocus(cb: () => void): Promise<() => void> {
    window.addEventListener('focus', cb)
    return () => window.removeEventListener('focus', cb)
  }
  async onCloseRequested(_cb: () => void): Promise<() => void> { return () => {} }
  async onTrayQuit(_cb: () => void): Promise<() => void> { return () => {} }
  isMac(): boolean { return navigator.userAgent.includes('Mac') }

  // A browser connects to a server it doesn't run.
  async startBackend(): Promise<string | null> { return null }
  async restartBackend(): Promise<void> {}
  async backendDataDir(): Promise<string | null> { return null }
  async getBackendLog(): Promise<string[]> { return [] }
  async onBackendLog(_cb: (line: string) => void): Promise<() => void> { return () => {} }
  async onBackendEvent(_cb: (e: BackendEvent) => void): Promise<() => void> { return () => {} }

  async setDiscordPresence(_presence: DiscordPresence): Promise<void> {}
  async clearDiscordPresence(): Promise<void> {}

  async getVersion(): Promise<string> { return __APP_VERSION__ }
  async openExternal(url: string): Promise<void> {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
  async checkForAppUpdate(): Promise<AppUpdateInfo | null> { return null }
  async installAppUpdate(_tag: string): Promise<void> {}
  async restartApp(): Promise<void> { location.reload() }
  async exitApp(): Promise<void> {}
  async listReleases(): Promise<ReleaseInfo[]> { return [] }

  async clearMokuCache(): Promise<void> {}

  async onUpdateProgress(_cb: (p: UpdateProgress) => void): Promise<() => void> { return () => {} }
  async onUpdateLaunching(_cb: () => void): Promise<() => void> { return () => {} }
}
