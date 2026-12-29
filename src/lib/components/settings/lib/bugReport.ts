import { appState }      from '#lib/state/app.svelte.ts'
import { settingsState } from '#lib/state/settings.svelte.ts'
import type { Settings } from '#lib/types/settings.ts'
import type { MessageKey } from '#lib/i18n/index.svelte.ts'
import { formatRequestStats, requestStats } from '#lib/core/requestMetrics.ts'
import { REPO_URL } from '#lib/core/projectLinks.ts'

export type ReportType = 'bug' | 'feature'

export const SETTINGS_GROUPS: { label: string; name: MessageKey; keys: (keyof Settings)[] }[] = [
  {
    label: 'Library',
    name: 'settings.bugReport.groups.library',
    keys: [
      'libraryStatsAlways', 'libraryCropCovers', 'libraryCardSize',
      'libraryBranches', 'libraryShowAllInSaved', 'libraryHideCompletedInSaved',
      'savedIsDefaultCategory', 'defaultLibraryCategoryId',
    ],
  },
  {
    label: 'Reader',
    name: 'settings.bugReport.groups.reader',
    keys: [
      'pageStyle', 'doublePage', 'fitMode', 'readingDirection', 'readerZoom', 'readerZoomMinFit',
      'pageGap', 'optimizeContrast', 'offsetDoubleSpreads',
      'preloadPages', 'autoMarkRead', 'autoNextChapter',
      'markReadOnNext', 'autoScroll', 'autoScrollSpeed',
      'readerDebounceMs', 'readerContainerized', 'barPosition',
    ],
  },
  {
    label: 'Server',
    name: 'settings.bugReport.groups.server',
    keys: ['serverUrl'],
  },
  {
    label: 'Appearance',
    name: 'settings.bugReport.groups.appearance',
    keys: ['theme', 'uiZoom', 'compactSidebar', 'gpuAcceleration', 'qolAnimations', 'systemThemeSync'],
  },
  {
    label: 'Downloads',
    name: 'settings.bugReport.groups.downloads',
    keys: ['downloadToastsEnabled', 'downloadAutoRetry', 'storageLimitGb', 'serverDownloadsPath'],
  },
  {
    label: 'Content & Extensions',
    name: 'settings.bugReport.groups.contentExtensions',
    keys: ['contentLevel', 'sourceOverridesEnabled', 'preferredExtensionLang'],
  },
  {
    label: 'Automation',
    name: 'settings.bugReport.groups.automation',
    keys: ['automationEnabled', 'automationEnforceGlobal'],
  },
  {
    label: 'Tracking',
    name: 'settings.bugReport.groups.tracking',
    keys: ['trackerSyncBack', 'trackerSyncBackThreshold', 'trackerRespectScanlatorFilter'],
  },
  {
    label: 'Performance',
    name: 'settings.bugReport.groups.performance',
    keys: ['pinchZoom'],
  },
]

const REDACTED = new Set<keyof Settings>([
  'serverAuthUser', 'serverAuthPass', 'appLockPin',
  'keybinds', 'customThemes', 'heroSlots', 'mangaLinks', 'mangaPrefs',
  'libraryTabSort', 'libraryTabStatus', 'libraryTabFilters',
  'nsfwAllowedSourceIds', 'nsfwBlockedSourceIds',
  'mangaReaderSettings', 'readerPresets',
  'hiddenCategoryIds', 'libraryPinnedTabOrder', 'hiddenLibraryTabs',
  'pinnedSourceIds', 'extraScanDirs',
])

function detectOs(): string {
  const ua = navigator.userAgent
  if (ua.includes('Windows NT 10.0')) {
    const build = ua.match(/Windows NT 10\.0(?:\.(\d+))?/)
    return build ? `Windows 10/11 (NT ${build[0].replace('Windows ', '')})` : 'Windows 10/11'
  }
  if (ua.includes('Windows')) return 'Windows'
  if (ua.includes('Mac OS X')) {
    const v = ua.match(/Mac OS X ([\d_]+)/)
    return v ? `macOS ${v[1].replace(/_/g, '.')}` : 'macOS'
  }
  if (ua.includes('Linux')) return 'Linux'
  return 'unknown'
}

export function buildEnvironmentBlock(serverVersion?: string): string {
  const s = settingsState.settings
  const host = (() => { try { return new URL(s.serverUrl || '').host } catch { return s.serverUrl || 'unknown' } })()
  const serverLine = serverVersion
    ? `- Server: Tsunagu ${serverVersion} (${host})`
    : `- Server: Tsunagu (${host})`
  return [
    `- Moku Version: ${appState.version || 'unknown'}`,
    `- Platform: ${appState.platform}`,
    `- OS: ${detectOs()}`,
    serverLine,
    ...slowestRequests(),
  ].join('\n')
}

function slowestRequests(): string[] {
  const lines = formatRequestStats(requestStats(), 5)
  return lines ? ['- Slowest requests:', ...lines.split('\n').map(l => `  - ${l}`)] : []
}

export function buildSettingsBlock(keys: (keyof Settings)[]): string {
  const s = settingsState.settings
  return keys
    .filter(k => !REDACTED.has(k))
    .map(k => {
      const v = s[k]
      if (v === undefined || v === null) return `${k}: ~`
      if (typeof v === 'string' && v === '') return `${k}: ""`
      return `${k}: ${JSON.stringify(v)}`
    })
    .join('\n')
}

export interface BugFields {
  description: string
  steps:       string
  expected:    string
  actual:      string
}

export interface FeatureFields {
  problem:      string
  solution:     string
  alternatives: string
}

export function buildIssueUrl(
  type:          ReportType,
  settingsBlock: string,
  title:         string,
  fields:        BugFields | FeatureFields,
  serverVersion?: string,
): string {
  const base = `${REPO_URL}/issues/new`

  const prefix = type === 'bug' ? '[Bug] ' : '[Feature Request] '
  const common = {
    template:    type === 'bug' ? 'bug_report.yml' : 'feature_request.yml',
    title:       title.startsWith(prefix) ? title : `${prefix}${title}`,
    environment: buildEnvironmentBlock(serverVersion),
  }

  const specific = type === 'bug'
    ? {
        description: (fields as BugFields).description,
        steps:       (fields as BugFields).steps,
        expected:    (fields as BugFields).expected,
        actual:      (fields as BugFields).actual,
        settings:    settingsBlock,
      }
    : {
        problem:      (fields as FeatureFields).problem,
        solution:     (fields as FeatureFields).solution,
        alternatives: (fields as FeatureFields).alternatives,
      }

  const merged: Record<string, string> = {}
  for (const [k, v] of Object.entries({ ...common, ...specific })) {
    if (v !== undefined) merged[k] = v
  }
  const params = new URLSearchParams(merged)
  return `${base}?${params.toString()}`
}