import { linkTitles, linksOf } from '#lib/state/links.ts'
import type { Manga } from '#lib/types/index.ts'

export function autoLinkLibrary(focal: Manga | null | undefined, allManga: Manga[]): Promise<number> {
  if (!focal) return Promise.resolve(0)
  return new Promise(resolve => {
    const worker = new Worker(new URL('./autoLinkWorker.ts', import.meta.url), { type: 'module' })

    worker.onmessage = (e: MessageEvent<string[]>) => {
      const matches = e.data
      for (const id of matches) linkTitles(focal.id, id)
      worker.terminate()
      resolve(matches.length)
    }

    worker.onerror = () => { worker.terminate(); resolve(0) }

    worker.postMessage({
      focalTitle: focal.title,
      focalId:    focal.id,
      allManga:   allManga.map(m => ({ id: m.id, title: m.title })),
      linkedIds:  linksOf(focal.id),
    })
  })
}