import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AarClient, AarError } from './aar.ts';

const anime = { type: 'anime', work_id: 'v2:main:1', title: 'Test anime', anilist_id: 42, release_year: 2024 };
const ok = (data: unknown): Response => Response.json(data);
const client = (fn: (url: string, init: RequestInit) => Promise<Response>): AarClient =>
  new AarClient('test-only-key', ((url, init) => fn(String(url), init!)) as typeof fetch);
const isCode = (code: string) => (error: unknown): boolean => error instanceof AarError && error.code === code;

test('search sends an explicit SFW anime request with header-only authentication', async () => {
  const api = client(async (url, init) => {
    assert.equal(url, 'https://api.aarecords.tech/v2/search');
    assert.equal(init.method, 'POST');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    assert.equal((init.headers as Record<string, string>)['x-api-key'], 'test-only-key');
    assert.equal(url.includes('test-only-key'), false);
    assert.deepEqual(JSON.parse(init.body as string), {
      question: 'quiet journey', mode: 'hybrid', catalog: 'all_sfw', limit: 12,
      scope: { types: ['anime'], adult: false }, required_ids: ['anilist'], include_text: false,
    });
    return ok({ results: [anime] });
  });
  assert.deepEqual(await api.search(' quiet journey '), [{ id: 42, workId: 'v2:main:1', title: 'Test anime', year: 2024 }]);
});

test('only usable anime mappings are returned in server order, with escaped text left as text', async () => {
  const rows = [anime, anime, null, { ...anime, anilist_id: true }, { ...anime, anilist_id: -2 },
    { ...anime, anilist_id: '1e3' }, { ...anime, anilist_id: Number.MAX_SAFE_INTEGER + 1 },
    { ...anime, anilist_id: 43, type: 'manga' }, { ...anime, anilist_id: 44, title: '' },
    { ...anime, anilist_id: 45, work_id: null }, { ...anime, anilist_id: 46, adult: true },
    { ...anime, anilist_id: '47', title: '<img src=x onerror=alert(1)>', release_year: null }];
  const results = await client(async () => ok({ results: rows })).search('story');
  assert.deepEqual(results.map(row => row.id), [42, 47]);
  assert.equal(results[1].title, '<img src=x onerror=alert(1)>');
  assert.equal(results[1].year, null);
});

test('empty and oversized descriptions never use the network', async () => {
  let calls = 0;
  const api = client(async () => { calls++; return ok({}); });
  for (const query of ['', ' ', 'a'.repeat(2001)]) await assert.rejects(api.search(query), isCode('query'));
  assert.equal(calls, 0);
});

test('invalid API keys are rejected before network calls', async () => {
  let calls = 0;
  for (const key of ['', ' ', 'a'.repeat(513), 'bad\r\nheader']) {
    const api = new AarClient(key, (async () => { calls++; return ok({}); }) as typeof fetch);
    await assert.rejects(api.search('story'), isCode('key'));
  }
  assert.equal(calls, 0);
});

test('seed input limits are enforced before resolving', async () => {
  let calls = 0;
  const api = client(async () => { calls++; return ok({}); });
  for (const seeds of [[], [''], [' '], ['a'.repeat(301)], Array(6).fill('a')]) {
    await assert.rejects(api.recommend(seeds), isCode('seeds'));
  }
  assert.equal(calls, 0);
});

test('seeds are encoded, duplicate inputs and canonical IDs deduplicate, and franchises are excluded', async () => {
  const requests: Array<{ url: string; init: RequestInit }> = [];
  const api = client(async (url, init) => {
    requests.push({ url, init });
    return url.includes('/resolve?') ? ok({ resolved_work_id: anime.work_id, matches: [anime] }) : ok({ recommendations: [anime] });
  });
  await api.recommend([' al:1 ', 'al:1', 'Title & sequel?']);
  assert.equal(requests.length, 3);
  assert.ok(requests[1].url.endsWith('Title%20%26%20sequel%3F'));
  assert.deepEqual(JSON.parse(requests[2].init.body as string), {
    seed_work_ids: [anime.work_id], target_scope: 'anime', catalog: 'all_sfw',
    exclude_same_franchise: true, include_adult: false, required_ids: ['anilist'], limit: 12,
  });
});

test('unresolved and non-anime seeds cannot trigger recommendations', async () => {
  for (const found of [
    { resolved_work_id: null, matches: [] },
    { resolved_work_id: anime.work_id, matches: [{ ...anime, type: 'manga' }] },
    { resolved_work_id: anime.work_id, matches: [{ ...anime, work_id: 'different' }] },
  ]) {
    let calls = 0;
    const api = client(async () => { calls++; return ok(found); });
    await assert.rejects(api.recommend(['al:1']), isCode('seed'));
    assert.equal(calls, 1);
  }
});

test('HTTP errors have localized codes, expose no upstream body, and never retry', async () => {
  for (const [status, code] of [[401, 'key'], [403, 'key'], [402, 'quota'], [429, 'quota'], [500, 'unavailable']] as const) {
    let calls = 0;
    const api = client(async () => { calls++; return new Response('test-only-key private body', { status }); });
    await assert.rejects(api.search('story'), error => isCode(code)(error) && !String(error).includes('test-only-key'));
    assert.equal(calls, 1);
  }
});

test('invalid JSON and unexpected result lists are rejected', async () => {
  for (const response of [new Response('not JSON'), ok([]), ok({ results: null }), ok({ results: {} })]) {
    await assert.rejects(client(async () => response).search('story'), isCode('response'));
  }
});

test('network failures expose no request, credential, or remote exception text', async () => {
  await assert.rejects(client(async () => { throw new Error('test-only-key private request'); }).search('story'),
    error => isCode('network')(error) && !String(error).includes('test-only-key'));
});

test('an already aborted search does not send a request', async () => {
  const abort = new AbortController(); abort.abort();
  let calls = 0;
  await assert.rejects(client(async () => { calls++; return ok({}); }).search('story', abort.signal), isCode('cancelled'));
  assert.equal(calls, 0);
});

test('cancellation reaches an in-flight request', async () => {
  const abort = new AbortController();
  const api = client(async (_, init) => new Promise((_resolve, reject) => {
    init.signal!.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
    queueMicrotask(() => abort.abort());
  }));
  await assert.rejects(api.search('story', abort.signal), isCode('cancelled'));
});

test('cancelling during pacing prevents the next seed request promptly', async () => {
  const abort = new AbortController();
  let calls = 0;
  const api = client(async () => { calls++; setTimeout(() => abort.abort(), 20); return ok({ resolved_work_id: anime.work_id, matches: [anime] }); });
  const started = Date.now();
  await assert.rejects(api.recommend(['al:1'], abort.signal), isCode('cancelled'));
  assert.equal(calls, 1);
  assert.ok(Date.now() - started < 800);
});

test('free-tier pacing starts after response completion', async () => {
  let calls = 0;
  let finished = 0;
  const api = client(async (url) => {
    calls++;
    if (calls === 2) assert.ok(Date.now() - finished >= 1040);
    await new Promise(resolve => setTimeout(resolve, 25));
    finished = Date.now();
    return url.includes('/resolve?') ? ok({ resolved_work_id: anime.work_id, matches: [anime] }) : ok({ recommendations: [anime] });
  });
  assert.equal((await api.recommend(['al:1'])).length, 1);
  assert.equal(calls, 2);
});


test('browser fetch keeps its global receiver rather than the client instance', async () => {
  const fetcher = async function(this: unknown): Promise<Response> {
    assert.equal(this, globalThis);
    return ok({ results: [anime] });
  };
  const api = new AarClient('test-only-key', fetcher as typeof fetch);
  assert.equal((await api.search('story')).length, 1);
});
