// Tsunagu's cover widths (image.ThumbWidths); exact sizes share a cache.
const COVER_WIDTHS = [128, 256, 384, 512, 768] as const

// Smallest width filling cssWidth at this scale; null if only the full image does.
export function coverWidth(cssWidth: number, scale: number): number | null {
  if (!(cssWidth > 0)) return null
  const px = Math.ceil(cssWidth * (scale > 0 ? scale : 1))
  return COVER_WIDTHS.find(w => w >= px) ?? null
}

// Only the server's cover routes resize; any other URL is returned as it is.
export function withCoverWidth(url: string, width: number | null): string {
  if (width == null || !/\/proxy\/(?:cover|img)\//.test(url)) return url
  const hash = url.indexOf('#')
  const [head, tail] = hash < 0 ? [url, ''] : [url.slice(0, hash), url.slice(hash)]
  return `${head}${head.includes('?') ? '&' : '?'}w=${width}${tail}`
}
