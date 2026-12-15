import { titleSimilarity } from '#lib/core/titles.ts'
interface WorkerMsg {
  focalTitle: string
  focalId: number
  allManga: { id: number; title: string }[]
  linkedIds: number[]
}


self.onmessage = (e: MessageEvent<WorkerMsg>) => {
  const { focalTitle, focalId, allManga, linkedIds } = e.data
  const matches: number[] = []
  for (const m of allManga) {
    if (m.id === focalId) continue
    if (linkedIds.includes(m.id)) continue
    if (titleSimilarity(focalTitle, m.title) >= 0.65) matches.push(m.id)
  }
  self.postMessage(matches)
}