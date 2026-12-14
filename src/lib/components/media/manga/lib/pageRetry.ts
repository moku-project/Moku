export const PAGE_RETRY_DELAYS = [1000, 3000, 8000];

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
const sleep   = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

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
