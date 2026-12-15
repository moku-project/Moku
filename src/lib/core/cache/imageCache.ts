import { platformService } from "#lib/platform-service/index.ts";
import { authHeaders } from "#lib/state/auth.svelte.ts";
import { appState } from "#lib/state/app.svelte.ts";
import { isPdfPageUrl } from "#lib/core/cache/pdfPageUrl.ts";

// Insertion order doubles as LRU order: reads move an entry to the end.
const cache    = new Map<string, string>();
const MAX_CACHED = 48;
const evicted: ((url: string) => void)[] = [];
const inflight = new Map<string, Promise<string>>();
const refetch  = new Map<string, string>();
const MAX_CONCURRENT = 6;
let   active         = 0;
let   drainScheduled = false;
let   generation     = 0;

interface QueueEntry {
  url:      string;
  priority: number;
  resolve:  (v: string) => void;
  reject:   (e: unknown) => void;
}

const queue: QueueEntry[] = [];

function isServerUrl(url: string): boolean {
  return !!appState.serverUrl && url.startsWith(appState.serverUrl);
}

export async function fetchPageBlob(url: string): Promise<Blob> {
  if (url.startsWith("blob:") || url.startsWith("data:")) return (await fetch(url)).blob();
  return isPdfPageUrl(url)
    ? (await import("#lib/core/cache/pdfRender.ts")).renderPdfPage(url)
    : platformService.fetchImage(url, isServerUrl(url) ? authHeaders() : {});
}

async function doFetch(url: string, gen: number): Promise<string> {
  if (gen !== generation) throw new DOMException("Cancelled", "AbortError");
  const source = refetch.get(url) ?? url;
  refetch.delete(url);
  const blob = await fetchPageBlob(source);
  if (gen !== generation) throw new DOMException("Cancelled", "AbortError");
  const blobUrl = URL.createObjectURL(blob);
  cache.set(url, blobUrl);
  inflight.delete(url);
  trim();
  return blobUrl;
}

export function onBlobEvicted(fn: (url: string) => void): void {
  evicted.push(fn);
}

function trim() {
  while (cache.size > MAX_CACHED) {
    const [url, blob] = cache.entries().next().value!;
    cache.delete(url);
    URL.revokeObjectURL(blob);
    for (const fn of evicted) fn(url);
  }
}

function insertSorted(entry: QueueEntry) {
  let lo = 0, hi = queue.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (queue[mid].priority > entry.priority) lo = mid + 1;
    else hi = mid;
  }
  queue.splice(lo, 0, entry);
}

function drain() {
  drainScheduled = false;
  while (active < MAX_CONCURRENT && queue.length > 0) {
    const entry = queue.shift()!;
    const gen   = generation;
    active++;
    doFetch(entry.url, gen)
      .then(entry.resolve, entry.reject)
      .finally(() => { active--; drain(); });
  }
}

function scheduleDrain() {
  if (drainScheduled) return;
  drainScheduled = true;
  requestAnimationFrame(drain);
}

function enqueue(url: string, priority: number): Promise<string> {
  const promise = new Promise<string>((resolve, reject) => {
    insertSorted({ url, priority, resolve, reject });
  }).catch(err => {
    inflight.delete(url);
    return Promise.reject(err);
  });
  inflight.set(url, promise);
  scheduleDrain();
  return promise;
}

export function getBlobUrl(url: string, priority = 0): Promise<string> {
  if (!url) return Promise.resolve("");
  const cached = cache.get(url);
  if (cached) {
    cache.delete(url);
    cache.set(url, cached);
    return Promise.resolve(cached);
  }
  const existing = inflight.get(url);
  if (existing) {
    const idx = queue.findIndex(e => e.url === url);
    if (idx !== -1 && priority > queue[idx].priority) {
      const [entry] = queue.splice(idx, 1);
      entry.priority = priority;
      insertSorted(entry);
    }
    return existing;
  }
  return enqueue(url, priority);
}

export function preloadBlobUrls(urls: string[], basePriority = 0): void {
  urls.forEach((url, i) => {
    if (!url || cache.has(url) || inflight.has(url)) return;
    enqueue(url, basePriority - i);
  });
}

// The next fetch of url goes to fresh instead, so a reload can't be answered by a cached blob.
export function refetchBlob(url: string, fresh: string): void {
  revokeBlobUrl(url);
  refetch.set(url, fresh);
}

export function revokeBlobUrl(url: string): void {
  const blob = cache.get(url);
  if (blob) { URL.revokeObjectURL(blob); cache.delete(url); }
  inflight.delete(url);
}

export function deprioritizeQueue(): void {
  for (const entry of queue) entry.priority = 0;
  queue.sort((a, b) => b.priority - a.priority);
}

export function cancelQueuedFetches(): void {
  const dropped = queue.splice(0);
  for (const entry of dropped) {
    inflight.delete(entry.url);
    entry.reject(new DOMException("Cancelled", "AbortError"));
  }
}

export function clearBlobCache(): void {
  generation++;
  cancelQueuedFetches();
  inflight.clear();
  cache.forEach(blob => URL.revokeObjectURL(blob));
  cache.clear();
}