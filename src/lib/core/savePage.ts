import { platformService } from '#lib/platform-service/index.ts'
import { fetchPageBlob } from '#lib/core/cache/imageCache.ts'

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'image/avif': 'avif', 'image/gif': 'gif', 'image/jxl': 'jxl',
}

export async function savePage(url: string, baseName: string): Promise<boolean> {
  const blob = await fetchPageBlob(url)
  const name = `${baseName.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim()}.${EXT[blob.type] ?? 'jpg'}`
  return platformService.saveImage(name, new Uint8Array(await blob.arrayBuffer()))
}
