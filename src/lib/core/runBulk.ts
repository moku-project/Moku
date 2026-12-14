import { addToast } from '#lib/state/notifications.svelte.ts'
import { t } from '#lib/i18n/index.svelte.ts'

export interface BulkResult<T> {
  ok: T[]
  failed: { item: T; error: unknown }[]
}

export async function runBulk<T>(
  items: readonly T[],
  fn: (item: T) => Promise<unknown>,
  concurrency = 4,
): Promise<BulkResult<T>> {
  const result: BulkResult<T> = { ok: [], failed: [] }
  let next = 0
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++]
      try {
        await fn(item)
        result.ok.push(item)
      } catch (error) {
        result.failed.push({ item, error })
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker))
  return result
}

export function reportBulkFailures(result: BulkResult<unknown>, title: string): boolean {
  if (!result.failed.length) return true
  const total = result.ok.length + result.failed.length
  const first = result.failed[0].error
  addToast({
    kind: 'error',
    title,
    body: t('notices.bulk.partialFailed', { failed: result.failed.length, total, reason: first instanceof Error ? first.message : String(first) }),
    duration: 6000,
  })
  return false
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}
