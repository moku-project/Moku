import { addToast } from '#lib/state/notifications.svelte.ts'
import { t } from '#lib/i18n/index.svelte.ts'
import { eachLimit } from '#lib/core/pool.ts'
import { errorMessage } from '#lib/core/util.ts'

export { errorMessage }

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
  await eachLimit(items, concurrency, async (item) => {
    try {
      await fn(item)
      result.ok.push(item)
    } catch (error) {
      result.failed.push({ item, error })
    }
  })
  return result
}

export function reportBulkFailures(result: BulkResult<unknown>, title: string): boolean {
  if (!result.failed.length) return true
  const total = result.ok.length + result.failed.length
  const first = result.failed[0].error
  addToast({
    kind: 'error',
    title,
    body: t('notices.bulk.partialFailed', { failed: result.failed.length, total, reason: errorMessage(first) }),
    duration: 6000,
  })
  return false
}
