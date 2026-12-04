/** Waits before each new try at a page that failed to load. After the last one the reader offers tap-to-retry. */
export const PAGE_RETRY_DELAYS = [1000, 3000, 8000];

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
const sleep   = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/**
 * Resolves a page URL, retrying with backoff when it fails. Resolves to null when the load was cancelled (the
 * reader moved on or the fetch queue was cleared), and rejects only once every retry has failed.
 */
export async function resolveWithRetry(
  resolve: (url: string, priority?: number) => Promise<string>,
  url: string,
  priority: number,
  cancelled: () => boolean,
): Promise<string | null> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await resolve(url, priority);
    } catch (e) {
      if (isAbort(e) || cancelled()) return null;
      if (attempt >= PAGE_RETRY_DELAYS.length) throw e;
      await sleep(PAGE_RETRY_DELAYS[attempt]);
      if (cancelled()) return null;
    }
  }
}
