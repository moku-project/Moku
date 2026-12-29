import type { ContentType } from '#lib/server-adapters/types.ts'
import { t, currentLocale } from '#lib/i18n/index.svelte.ts'

export function kindList(covers: ContentType[]): string {
  return new Intl.ListFormat(currentLocale(), { type: 'conjunction' }).format(covers.map(c => t(`settings.server.sources.kinds.${c}`)))
}
