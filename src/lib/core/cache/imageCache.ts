import { platformService } from "#lib/platform-service/index.ts";
import { authHeaders } from "#lib/state/auth.svelte.ts";
import { isServerUrl } from "#lib/core/net/serverFetch.ts";
import { isPdfPageUrl } from "#lib/core/cache/pdfPageUrl.ts";

// Insertion order doubles as LRU order: reads move an entry to the end.
const cache    = new Map<string, string>();
const MAX_CACHED = 48;
const evicted: ((url: string) => void)[] = [];
// The job that owns each url's next cache entry; one revoked or replaced meanwhile drops its result.
const inflight = new Map<string, Job>();
const refetch  = new Map<string, string>();
const MAX_CONCURRENT = 6;
let   active         = 0;
let   drainScheduled = false;
let   generation     = 0;

interface Job {
  url:      string;
  priority: number;
  promise:  Promise<string>;
  resolve:  (v: string) => void;
  reject:   (e: unknown) => void;
}

const queue: Job[] = [];

const cancelled = () => new DOMException("Cancelled", "AbortError");

export async function fetchPageBlob(url: string): Promise<Blob> {
  if (url.startsWith("blob:") || url.startsWith("data:")) return (await fetch(url)).blob();
  return isPdfPageUrl(url)
    ? (await import("#lib/core/cache/pdfRender.ts")).renderPdfPage(url)
    : platformService.fetchImage(url, isServerUrl(url) ? authHeaders() : {});
}

async function doFetch(job: Job, gen: number): Promise<string> {
  const current = () => gen === generation && inflight.get(job.url) === job;
  if (!current()) throw cancelled();
  const source = refetch.get(job.url) ?? job.url;
  refetch.delete(job.url);
  const blob = await fetchPageBlob(source);
  if (!current()) throw cancelled();
  const blobUrl = URL.createObjectURL(blob);
  cache.set(job.url, blobUrl);
  inflight.delete(job.url);
  trim();
  return blobUrl;
}

export function onBlobEvicted(fn: (url: string) => void): void {
  evicted.push(fn);
}

function drop(url: string, blob: string) {
  URL.revokeObjectURL(blob);
  for (const fn of evicted) fn(url);
}

function trim() {
  while (cache.size > MAX_CACHED) {
    const [url, blob] = cache.entries().next().value!;
    cache.delete(url);
    drop(url, blob);
  }
}

function insertSorted(entry: Job) {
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
    const job = queue.shift()!;
    const gen = generation;
    active++;
    doFetch(job, gen)
      .then(job.resolve, job.reject)
      .finally(() => { active--; drain(); });
  }
}

function scheduleDrain() {
  if (drainScheduled) return;
  drainScheduled = true;
  requestAnimationFrame(drain);
}

function release(job: Job) {
  if (inflight.get(job.url) === job) inflight.delete(job.url);
}

function enqueue(url: string, priority: number): Promise<string> {
  let resolve!: Job["resolve"], reject!: Job["reject"];
  const promise = new Promise<string>((res, rej) => { resolve = res; reject = rej; });
  const job: Job = { url, priority, promise, resolve, reject };
  job.promise.catch(() => release(job));
  inflight.set(url, job);
  insertSorted(job);
  scheduleDrain();
  return job.promise;
}

export function getBlobUrl(url: string, priority = 0): Promise<string> {
  if (!url) return Promise.resolve("");
  const cached = cache.get(url);
  if (cached) {
    cache.delete(url);
    cache.set(url, cached);
    return Promise.resolve(cached);
  }
  const job = inflight.get(url);
  if (job) {
    const idx = queue.indexOf(job);
    if (idx !== -1 && priority > job.priority) {
      queue.splice(idx, 1);
      job.priority = priority;
      insertSorted(job);
    }
    return job.promise;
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

export function cancelQueuedFetches(): void {
  const dropped = queue.splice(0);
  for (const job of dropped) {
    release(job);
    job.reject(cancelled());
  }
}

export function clearBlobCache(): void {
  generation++;
  cancelQueuedFetches();
  inflight.clear();
  cache.forEach((blob, url) => drop(url, blob));
  cache.clear();
}