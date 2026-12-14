import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'

// Links are stored on both titles, so either one's link list shows the other.
export function linksOf(mediaId: string): string[] {
  return settingsState.settings.mangaLinks?.[mediaId] ?? []
}

export function linkTitles(a: string, others: string[]) {
  const missing = others.filter(b => b !== a && !(linksOf(a).includes(b) && linksOf(b).includes(a)))
  if (!missing.length) return
  const links = { ...settingsState.settings.mangaLinks }
  links[a] = [...new Set([...(links[a] ?? []), ...missing])]
  for (const b of missing) links[b] = [...new Set([...(links[b] ?? []), a])]
  updateSettings({ mangaLinks: links })
}

export function unlinkTitles(a: string, b: string) {
  const links = { ...settingsState.settings.mangaLinks }
  for (const [from, to] of [[a, b], [b, a]]) {
    const rest = (links[from] ?? []).filter(id => id !== to)
    if (rest.length) links[from] = rest
    else delete links[from]
  }
  updateSettings({ mangaLinks: links })
}
