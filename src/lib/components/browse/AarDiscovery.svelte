<script lang="ts">
  import { onDestroy } from 'svelte';
  import { AarClient, AarError, type AarResult } from '#lib/core/aar.ts';
  import { t } from '#lib/i18n/index.svelte.ts';
  import { platformService } from '#lib/platform-service/index.ts';

  let { onselect }: { onselect: (title: string) => void } = $props();
  let key = $state('');
  let mode = $state('search');
  let query = $state('');
  let seeds = $state('');
  let results = $state<AarResult[]>([]);
  let busy = $state(false);
  let error = $state('');
  let searched = $state(false);
  let active: AbortController | undefined;
  let client: AarClient | undefined;
  let clientKey = '';

  function cancel() {
    active?.abort();
    active = undefined;
    busy = false;
  }
  function reset() {
    cancel();
    error = '';
    results = [];
    searched = false;
  }
  function forget() {
    reset();
    key = '';
    clientKey = '';
    client = undefined;
  }
  async function openLink(url: string) {
    try { await platformService.openExternal(url); }
    catch { window.open(url, '_blank', 'noopener,noreferrer'); }
  }
  async function run() {
    if (busy) return;
    if (!client || clientKey !== key.trim()) {
      clientKey = key.trim();
      client = new AarClient(clientKey);
    }
    const controller = new AbortController();
    active = controller;
    busy = true;
    error = '';
    results = [];
    searched = true;
    try {
      const items = mode === 'search'
        ? await client.search(query, controller.signal)
        : await client.recommend(seeds.split(',').map(seed => seed.trim()), controller.signal);
      if (active === controller) results = items;
    } catch (cause) {
      if (active === controller) error = t(`aar.errors.${cause instanceof AarError ? cause.code : 'unavailable'}`);
    } finally {
      if (active === controller) { active = undefined; busy = false; }
    }
  }
  function similar(workId: string) {
    reset();
    mode = 'recommend';
    seeds = workId;
    void run();
  }
  onDestroy(forget);
</script>

<details class="aar" ontoggle={event => { if (!event.currentTarget.open) cancel(); }}>
  <summary>{t('aar.title')}</summary>
  <p>{t('aar.intro')}</p>
  <p class="links">
    <button type="button" onclick={() => openLink('https://aarecords.tech/signup')}>{t('aar.signup')}</button>
    <button type="button" onclick={() => openLink('https://aarecords.tech/pricing')}>{t('aar.quotas')}</button>
    <button type="button" onclick={() => openLink('https://aarecords.tech/privacy')}>{t('aar.privacy')}</button>
  </p>
  <form onsubmit={event => { event.preventDefault(); void run(); }}>
    <label>{t('aar.key')}<input type="password" bind:value={key} oninput={reset} autocomplete="off" spellcheck={false} required /></label>
    <label>{t('aar.mode')}<select bind:value={mode} onchange={reset} disabled={busy}>
      <option value="search">{t('aar.searchMode')}</option><option value="recommend">{t('aar.recommendMode')}</option>
    </select></label>
    {#if mode === 'search'}
      <label>{t('aar.query')}<textarea bind:value={query} rows="3" maxlength="2000" disabled={busy} required></textarea></label>
    {:else}
      <label>{t('aar.seeds')}<input bind:value={seeds} disabled={busy} required /></label>
    {/if}
    <div class="actions">
      <button type="submit" disabled={busy || !key.trim()}>{busy ? t('aar.loading') : mode === 'search' ? t('aar.submit') : t('aar.recommend')}</button>
      {#if busy}<button type="button" onclick={cancel}>{t('aar.cancel')}</button>{/if}
      {#if key}<button type="button" onclick={forget}>{t('aar.forget')}</button>{/if}
    </div>
  </form>
  {#if error}<p role="alert">{error}</p>{/if}
  {#if searched && !busy && !error && !results.length}<p role="status">{t('aar.empty')}</p>{/if}
  {#if results.length}
    <ul aria-label={t('aar.results')}>
      {#each results as result (result.id)}
        <li><span>{result.title}{result.year ? ` (${result.year})` : ''}</span>
          <div class="actions">
            <button type="button" onclick={() => onselect(result.title)}>{t('aar.sources')}</button>
            <button type="button" disabled={busy} onclick={() => similar(result.workId)}>{t('aar.similar')}</button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
  <p>{t('aar.sourceNote')}</p>
</details>

<style>
  .aar { margin: 0 24px 16px; padding: 16px; border: 1px solid var(--border-base); border-radius: 8px; overflow-wrap: anywhere; }
  summary { cursor: pointer; font-weight: 600; }
  p { font-size: .875rem; line-height: 1.5; }
  form, label { display: flex; flex-direction: column; gap: 8px; }
  form { gap: 12px; }
  input, select, textarea { box-sizing: border-box; width: 100%; padding: 8px; border: 1px solid var(--border-base); border-radius: 6px; background: var(--bg-surface); color: var(--text-primary); }
  button { padding: 8px 12px; border: 1px solid var(--border-base); border-radius: 6px; cursor: pointer; }
  button:disabled { opacity: .5; cursor: default; }
  .actions, .links { display: flex; flex-wrap: wrap; gap: 8px; }
  ul { list-style: none; padding: 0; }
  li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; padding: 10px 0; border-bottom: 1px solid var(--border-base); }
</style>
