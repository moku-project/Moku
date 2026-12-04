import { getBlobUrl, preloadBlobUrls, revokeBlobUrl, onBlobEvicted, clearBlobCache } from "#lib/core/cache/imageCache.ts";
import { isPdfPageUrl }                                              from "#lib/core/cache/pdfPageUrl.ts";
import { baseUrl }                                    from "#lib/server-adapters/tsunagu/gql.ts";
import { serverFetch, withServerAuth } from "#lib/core/net/serverFetch.ts";

const pageCache        = new Map<string, string[]>();
const inflight         = new Map<string, Promise<string[]>>();
const resolvedUrlCache = new Map<string, Promise<string>>();
const aspectCache      = new Map<string, number>();

// A blob the image cache evicted must not be handed out again.
onBlobEvicted(url => resolvedUrlCache.delete(url));

const getServerUrl = baseUrl;
export { getServerUrl as pageServerUrl };

async function fetchChapterPagesFromServer(_mediaId: string, chapterId: string): Promise<string[]> {
  const base  = getServerUrl();
  const query = `query ChapterPages($id: ID!) { chapter(id: $id) { pages } }`;
  const res   = await serverFetch(`${base}/api/graphql`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { id: chapterId } }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = await res.json();
  if (json.errors?.length) throw new Error(json.errors[0].message);
  const pages = (json.data?.chapter?.pages as string[] | null) ?? [];
  return pages.map(p => (p.startsWith("http") ? p : `${base}${p}`));
}

export function resolveUrl(url: string, useBlob: boolean, priority = 0): Promise<string> {
  if (!useBlob && !isPdfPageUrl(url)) return Promise.resolve(withServerAuth(url));
  const cached = resolvedUrlCache.get(url);
  if (cached) return cached;
  const p = getBlobUrl(url, priority).catch(err => {
    resolvedUrlCache.delete(url);
    return Promise.reject(err);
  });
  resolvedUrlCache.set(url, p);
  return p;
}

export function fetchPages(
  mediaId: string,
  chapterId: string,
  useBlob: boolean,
  signal?: AbortSignal,
  priorityPage = 0,
): Promise<string[]> {
  const cached = pageCache.get(chapterId);
  if (cached) return Promise.resolve(cached);
  if (signal?.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));

  if (!inflight.has(chapterId)) {
    const p = fetchChapterPagesFromServer(mediaId, chapterId)
      .then(urls => {
        if (useBlob && urls[priorityPage]) getBlobUrl(urls[priorityPage], 999);
        // An empty list is usually a source hiccup, so it is never kept: the next open asks again.
        if (urls.length > 0) pageCache.set(chapterId, urls);
        return urls;
      })
      .finally(() => inflight.delete(chapterId));
    inflight.set(chapterId, p);
  }

  const base = inflight.get(chapterId)!;
  if (!signal) return base;
  return new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    base.then(resolve, reject);
  });
}

// Measuring loads the whole image, so only a few run at once and the rest wait their turn.
const MAX_MEASURING = 3;
const measuring     = new Map<string, Promise<number>>();
const measureQueue: (() => void)[] = [];
let   measuringNow  = 0;

function measureSlot(): Promise<void> {
  if (measuringNow < MAX_MEASURING) { measuringNow++; return Promise.resolve(); }
  return new Promise(res => measureQueue.push(() => { measuringNow++; res(); }));
}

function releaseMeasureSlot() {
  measuringNow--;
  measureQueue.shift()?.();
}

export function measureAspect(url: string, useBlob: boolean): Promise<number> {
  if (aspectCache.has(url)) return Promise.resolve(aspectCache.get(url)!);
  const pending = measuring.get(url);
  if (pending) return pending;
  const p = measureSlot()
    .then(() => resolveUrl(url, useBlob))
    .then(src => new Promise<number>(res => {
      const img   = new Image();
      img.decoding = "async";
      img.onload  = () => { const r = img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 0.67; aspectCache.set(url, r); res(r); };
      img.onerror = () => res(0.67);
      img.src     = src;
    }), () => 0.67)
    .finally(() => { releaseMeasureSlot(); measuring.delete(url); });
  measuring.set(url, p);
  return p;
}

export function preloadImage(url: string, useBlob: boolean): void {
  if (useBlob) { preloadBlobUrls([url], 0); return; }
  resolveUrl(url, useBlob).then(src => { new Image().src = src; }).catch(() => {});
}

export function clearResolvedUrl(url: string): void {
  resolvedUrlCache.delete(url);
}

export function clearResolvedUrlCache(): void {
  for (const url of resolvedUrlCache.keys()) revokeBlobUrl(url);
  resolvedUrlCache.clear();
  aspectCache.clear();
}

export function getCachedAspect(url: string): number | undefined {
  return aspectCache.get(url);
}

// A "page" this thin/wide relative to a normal manga page is almost always a
// scan artifact (a sliver strip) rather than real content, and pairing it
// into a double-page spread renders as a blank white gap.
export function isDegenerateAspect(r: number): boolean {
  return r < 0.15 || r > 6;
}

export function clearPageCache(chapterId?: string): void {
  if (chapterId !== undefined) {
    pageCache.delete(chapterId);
    inflight.delete(chapterId);
  } else {
    pageCache.clear();
    inflight.clear();
    clearResolvedUrlCache();
  }
}

/**
 * Drops everything cached from the last server when Moku connects to a different one: page lists, resolved
 * page URLs, measured aspects and every cached image blob. Page and chapter IDs aren't unique across servers.
 */
export function resetForServer(): void {
  clearPageCache();
  aspectCache.clear();
  clearBlobCache();
}
