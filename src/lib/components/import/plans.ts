import type { MessageKey } from '#lib/i18n/index.svelte.ts'
import type { ImportJob, ImportOutcome, ImportPlan } from '#lib/server-adapters/types.ts'

export const PLANS: { id: ImportPlan; key: keyof ImportJob['plans']; label: MessageKey }[] = [
  { id: 'READY',     key: 'ready',     label: 'import.plan.ready' },
  { id: 'LIBRARY',   key: 'library',   label: 'import.plan.library' },
  { id: 'EXTENSION', key: 'extension', label: 'import.plan.extension' },
  { id: 'SEARCH',    key: 'search',    label: 'import.plan.search' },
  { id: 'SKIP',      key: 'skip',      label: 'import.plan.skip' },
]

export const OUTCOMES: { id: ImportOutcome; key: keyof ImportJob['outcomes']; label: MessageKey }[] = [
  { id: 'IMPORTED',     key: 'imported',    label: 'import.result.imported' },
  { id: 'MERGED',       key: 'merged',      label: 'import.result.merged' },
  { id: 'TRACKER_ONLY', key: 'trackerOnly', label: 'import.result.trackerOnly' },
  { id: 'SKIPPED',      key: 'skipped',     label: 'import.result.skipped' },
  { id: 'FAILED',       key: 'failed',      label: 'import.result.failed' },
]

export type ImportTag = { text: string; tone: 'quiet' | 'warn' | 'bad' } | null

export const SKIP_REASONS: Record<string, MessageKey> = {
  no_title: 'import.skip.noTitle',
  local_file: 'import.skip.localFile',
}
