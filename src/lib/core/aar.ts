export type AarErrorCode = 'key' | 'quota' | 'unavailable' | 'response' | 'network' | 'cancelled' | 'query' | 'seeds' | 'seed';

export class AarError extends Error {
  readonly code: AarErrorCode;
  constructor(code: AarErrorCode) {
    super(code);
    this.name = 'AarError';
    this.code = code;
  }
}

export interface AarResult {
  id: number;
  workId: string;
  title: string;
  year: number | null;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export class AarClient {
  private readonly key: string;
  private readonly fetcher: typeof fetch;
  private finishedAt = 0;

  constructor(key: string, fetcher: typeof fetch = fetch) {
    this.key = key.trim();
    this.fetcher = fetcher.bind(globalThis);
  }

  private async request(path: string, body: unknown, signal?: AbortSignal): Promise<Record<string, unknown>> {
    if (!this.key || this.key.length > 512 || /[\r\n]/.test(this.key)) throw new AarError('key');
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
    const timeout = setTimeout(abort, 30000);
    try {
      // Pacing starts after completion, so network latency cannot compress the gap.
      const delay = Math.max(0, 1050 - (Date.now() - this.finishedAt));
      if (delay && !controller.signal.aborted) {
        await new Promise<void>(resolve => {
          const done = () => { clearTimeout(timer); controller.signal.removeEventListener('abort', done); resolve(); };
          const timer = setTimeout(done, delay);
          controller.signal.addEventListener('abort', done, { once: true });
        });
      }
      if (controller.signal.aborted) throw new AarError('cancelled');
      const response = await this.fetcher('https://api.aarecords.tech/v2' + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': this.key },
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'omit', redirect: 'error', signal: controller.signal,
      });
      if ([401, 403].includes(response.status)) throw new AarError('key');
      if ([402, 429].includes(response.status)) throw new AarError('quota');
      if (!response.ok) throw new AarError('unavailable');
      let data: unknown;
      try { data = await response.json(); } catch { throw new AarError('response'); }
      if (!record(data)) throw new AarError('response');
      return data;
    } catch (error) {
      if (controller.signal.aborted) throw new AarError('cancelled');
      if (error instanceof AarError) throw error;
      throw new AarError('network');
    } finally {
      this.finishedAt = Date.now();
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
    }
  }

  private results(rows: unknown): AarResult[] {
    if (!Array.isArray(rows)) throw new AarError('response');
    const seen = new Set<number>();
    const results: AarResult[] = [];
    for (const row of rows) {
      if (!record(row) || row.type !== 'anime' || row.is_adult === true || row.adult === true) continue;
      const rawId = row.anilist_id;
      const id = typeof rawId === 'number' ? rawId : typeof rawId === 'string' && /^[1-9]\d*$/.test(rawId) ? Number(rawId) : NaN;
      if (!Number.isSafeInteger(id) || id < 1 || seen.has(id)
        || typeof row.work_id !== 'string' || !row.work_id
        || typeof row.title !== 'string' || !row.title.trim()) continue;
      seen.add(id);
      results.push({ id, workId: row.work_id, title: row.title,
        year: typeof row.release_year === 'number' && Number.isInteger(row.release_year) ? row.release_year : null });
    }
    return results;
  }

  async search(description: string, signal?: AbortSignal): Promise<AarResult[]> {
    const question = description.trim();
    if (!question || question.length > 2000) throw new AarError('query');
    const data = await this.request('/search', {
      question, mode: 'hybrid', catalog: 'all_sfw', limit: 12,
      scope: { types: ['anime'], adult: false }, required_ids: ['anilist'], include_text: false,
    }, signal);
    return this.results(data.results);
  }

  async recommend(seeds: string[], signal?: AbortSignal): Promise<AarResult[]> {
    if (!Array.isArray(seeds) || !seeds.length || seeds.length > 5
      || seeds.some(seed => typeof seed !== 'string' || !seed.trim() || seed.length > 300)) throw new AarError('seeds');
    const ids: string[] = [];
    for (const seed of new Set(seeds.map(seed => seed.trim()))) {
      const data = await this.request('/resolve?name=' + encodeURIComponent(seed), undefined, signal);
      const id = data.resolved_work_id;
      if (typeof id !== 'string' || !id || !Array.isArray(data.matches)
        || !data.matches.some(row => record(row) && row.work_id === id && row.type === 'anime')) throw new AarError('seed');
      if (!ids.includes(id)) ids.push(id);
    }
    const data = await this.request('/recommend', {
      seed_work_ids: ids, target_scope: 'anime', catalog: 'all_sfw',
      exclude_same_franchise: true, include_adult: false, required_ids: ['anilist'], limit: 12,
    }, signal);
    return this.results(data.recommendations);
  }
}
