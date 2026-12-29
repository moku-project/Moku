<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { ArrowSquareOut, ArrowClockwise, MagnifyingGlass, LinkBreak, Check, CircleNotch } from "phosphor-svelte";
  import { libraryState, loadLibrary } from "#lib/state/library.svelte.ts";
  import { seriesState } from "#lib/state/series.svelte.ts";
  import { coverCandidatesSync, dedupeByImage, resolvedCover, type CoverCandidate } from "#lib/core/cover/coverResolver.ts";
  import { bustCover } from "#lib/core/cover/coverBust.svelte.ts";
  import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
  import { addToast, errorToast } from "#lib/state/notifications.svelte.ts";
  import Thumbnail from "#lib/components/shared/manga/Thumbnail.svelte";
  import Modal from "#lib/components/shared/ui/Modal.svelte";
  import CloseButton from "#lib/components/shared/ui/CloseButton.svelte";
  import type { Manga } from "#lib/types/index.ts";
  import type { MediaMetadata, MetadataCandidate, MetadataProviderState } from "#lib/server-adapters/types.ts";
  import { t } from "#lib/i18n/index.svelte.ts";

  interface Props {
    manga:           Manga;
    sourceCovers?:   { url: string; label: string }[];
    onChanged:       (aniList: MediaMetadata | null) => void;
    onCoverApplied?: (url: string | null) => void;
    onClose:         () => void;
  }

  let { manga, sourceCovers = [], onChanged, onCoverApplied, onClose }: Props = $props();


  function normUrl(u: string): string {
    try { const x = new URL(u); x.search = ""; return x.href.toLowerCase(); } catch { return u.toLowerCase(); }
  }

  let providers = $state<MetadataProviderState[]>([]);
  let loading   = $state(true);
  let busy      = $state<string | null>(null);

  let searchFor = $state<string | null>(null);
  let query     = $state(untrack(() => manga.title ?? ""));
  let results   = $state<MetadataCandidate[]>([]);
  let searching = $state(false);
  let searched  = $state(false);
  let searchRun = 0;

  async function load(): Promise<boolean> {
    try {
      providers = await tsunagu.metadataProviders(manga.id);
      return true;
    } catch (e) {
      errorToast(t("series.metadata.loadFailed"), e);
      return false;
    } finally {
      loading = false;
    }
  }

  onMount(() => {
    void load();
    if (!libraryState.items.length) void loadLibrary();
  });

  async function run(key: string, work: () => Promise<void>, done?: string): Promise<boolean> {
    if (busy) return false;
    busy = key;
    try {
      await work();
      // The change went through, but showing it as done would leave the old match on screen.
      if (!(await load())) return true;
      onChanged(providers.find(p => p.provider === "anilist")?.match ?? null);
      if (done) addToast({ kind: "success", title: done });
      return true;
    } catch (e) {
      errorToast(t("series.metadata.failed"), e);
      return false;
    } finally {
      busy = null;
    }
  }

  const refresh = (p: string) => run(`${p}:refresh`, () => tsunagu.refreshMetadataMatch(manga.id, p), t("series.metadata.refreshed"));
  const unlink  = (p: string) => run(`${p}:unlink`, () => tsunagu.unlinkMetadata(manga.id, p));
  const allow   = (p: string) => run(`${p}:allow`, () => tsunagu.allowAutoMetadata(manga.id, p));

  async function apply(c: MetadataCandidate) {
    const done = t("series.metadata.matched", { name: providers.find(p => p.provider === c.provider)?.label ?? c.provider });
    if (await run(`${c.provider}:${c.providerId}`, () => tsunagu.applyMetadataMatch(manga.id, c), done)) closeSearch();
  }

  function openSearch(p: string) {
    if (searchFor === p) return closeSearch();
    searchFor = p;
    results = [];
    searched = false;
    void search();
  }

  function closeSearch() {
    searchRun++;
    searchFor = null;
    results = [];
    searching = false;
  }

  // Only the latest search shows, so switching providers mid-search never shows the other one's results.
  async function search() {
    const q = query.trim();
    const p = searchFor;
    if (!q || !p) return;
    const run = ++searchRun;
    searching = true;
    try {
      const found = await tsunagu.searchMetadata(q, manga.contentType, p);
      if (run === searchRun) results = found;
    } catch (e) {
      if (run === searchRun) errorToast(t("series.metadata.searchFailed"), e);
    } finally {
      if (run === searchRun) {
        searching = false;
        searched = true;
      }
    }
  }

  function matchLine(m: MediaMetadata): string {
    if (m.locked) return t("series.metadata.pickedByYou");
    return m.confidence != null
      ? t("series.metadata.automaticSure", { percent: Math.round(m.confidence * 100) })
      : t("series.metadata.automatic");
  }

  type MangaWithTitle = Manga & { title: string };
  const mangaById = $derived(new Map(libraryState.items.map(m => [m.id, m as MangaWithTitle])));
  const ownCandidates = $derived(coverCandidatesSync(manga.id, manga.title, manga.thumbnailUrl, mangaById, manga.hasCoverOverride));

  let coversOpen = $state(false);
  let overridden = $state(untrack(() => !!manga.hasCoverOverride || !!seriesState.prefsFor(manga.id).coverUrl));

  // Comparing covers downloads every one of them, so it waits until the picker is opened.
  let hashed = $state<CoverCandidate[] | null>(null);
  $effect(() => {
    if (!coversOpen) return;
    const snap = ownCandidates;
    let stale = false;
    dedupeByImage(snap).then(merged => { if (!stale) hashed = merged; });
    return () => { stale = true; };
  });

  // Picked here, so the right cover shows as current before the title reloads.
  let picked = $state<string | null>(null);

  const covers = $derived.by(() => {
    if (!hashed) return null;
    const extra = [
      ...sourceCovers,
      ...providers.flatMap(p => p.match?.coverUrl ? [{ url: p.match.coverUrl, label: p.label }] : []),
    ];
    const current = seriesState.prefsFor(manga.id).coverUrl;
    const out = [...hashed];
    for (const x of extra) {
      if (out.some(c => normUrl(c.url) === normUrl(x.url))) continue;
      out.push({ mangaId: "", url: x.url, label: x.label, isActive: !!current && normUrl(current) === normUrl(x.url) });
    }
    return picked ? out.map(c => ({ ...c, isActive: normUrl(c.url) === normUrl(picked!) })) : out;
  });

  let savingCover = $state<string | null>(null);
  let refetching  = $state(false);

  async function pickCover(c: CoverCandidate) {
    if (savingCover || c.isActive) return;
    const url = c.mangaId === manga.id ? null : c.url;
    savingCover = c.url;
    try {
      await tsunagu.setMediaCover(manga.id, url);
      seriesState.setPref(manga.id, "coverUrl", url ?? undefined);
      bustCover(manga.id);
      picked = c.url;
      overridden = url !== null;
      onCoverApplied?.(url);
    } catch (e) {
      errorToast(t("series.coverPicker.setFailed"), e);
    } finally {
      savingCover = null;
    }
  }

  async function refetchCover() {
    if (refetching) return;
    refetching = true;
    try {
      const res = await tsunagu.refetchMediaCover(manga.id);
      bustCover(manga.id);
      addToast({ kind: "success", title: t("series.coverPicker.refetched") });
      onCoverApplied?.(res.thumbnailUrl ?? null);
    } catch (e) {
      errorToast(t("series.coverPicker.refetchFailed"), e);
    } finally {
      refetching = false;
    }
  }
</script>

<Modal {onClose}>
  <div class="modal" role="dialog" aria-modal="true" aria-label={t("series.header.metadata")} tabindex="-1">
    <div class="modal-header">
      <div class="header-left">
        <span class="modal-title">{t("series.header.metadata")}</span>
        {#if manga.title}<span class="modal-subtitle">{manga.title}</span>{/if}
      </div>
      <CloseButton onclick={onClose} />
    </div>

    <div class="body">
      <section class="section">
        {#if loading}
          <div class="state"><CircleNotch size={16} weight="light" class="anim-spin" /></div>
        {/if}
        {#each providers as p (p.provider)}
          {@const m = p.match}
          <div class="card" class:card-busy={busy?.startsWith(`${p.provider}:`)}>
            <div class="card-head">
              <span class="card-provider">
                {p.label}
                {#if m?.url}
                  <a href={m.url} target="_blank" rel="noreferrer" class="card-external" title={t("series.metadata.openOn", { name: p.label })}>
                    <ArrowSquareOut size={10} weight="light" />
                  </a>
                {/if}
              </span>
              <div class="card-actions">
                {#if m && p.searchable && p.enabled}
                  <button class="icon-action" title={t("common.refresh")} onclick={() => refresh(p.provider)} disabled={!!busy}>
                    <ArrowClockwise size={12} weight="light" class={busy === `${p.provider}:refresh` ? "anim-spin" : ""} />
                  </button>
                  <button class="icon-action" class:icon-action-on={searchFor === p.provider} title={t("series.metadata.change")} onclick={() => openSearch(p.provider)}>
                    <MagnifyingGlass size={12} weight="light" />
                  </button>
                {/if}
                {#if m}
                  <button class="icon-action icon-action-danger" title={t("series.metadataMatch.unlink")} onclick={() => unlink(p.provider)} disabled={!!busy}>
                    <LinkBreak size={12} weight="light" />
                  </button>
                {/if}
              </div>
            </div>

            {#if m}
              <div class="match">
                {#if m.coverUrl}<img class="match-cover" src={m.coverUrl} alt="" loading="lazy" />{/if}
                <div class="match-info">
                  <span class="match-title">{m.title || m.providerId}</span>
                  <span class="match-meta">{matchLine(m)}</span>
                </div>
              </div>
            {:else}
              <div class="empty">
                <div class="empty-text">
                  <span>{p.dismissed ? t("series.metadata.unlinkedByYou") : t("series.metadata.notMatched")}</span>
                  {#if p.dismissed}<span class="empty-hint">{t("series.metadata.unlinkedHint")}</span>
                  {:else if !p.enabled}<span class="empty-hint">{t("series.metadata.offHint", { name: p.label })}</span>
                  {:else if !p.searchable}<span class="empty-hint">{t("series.metadata.downloadHint", { name: p.label })}</span>{/if}
                </div>
                <div class="empty-actions">
                  {#if p.dismissed}
                    <button class="ghost-btn" onclick={() => allow(p.provider)} disabled={!!busy}>{t("series.metadata.allowAutomatic")}</button>
                  {/if}
                  {#if p.searchable && p.enabled}
                    <button class="accent-btn" class:accent-btn-on={searchFor === p.provider} onclick={() => openSearch(p.provider)}>{t("series.metadata.findMatch")}</button>
                  {/if}
                </div>
              </div>
            {/if}

            {#if searchFor === p.provider}
              <div class="search">
                <div class="search-bar">
                  <MagnifyingGlass size={12} weight="light" class="search-icon" />
                  <input class="search-input" bind:value={query} placeholder={t("series.metadata.searchOn", { name: p.label })}
                    onkeydown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search(); } }} />
                  {#if searching}<CircleNotch size={12} weight="light" class="anim-spin search-icon" />{/if}
                </div>
                <div class="results">
                  {#each results as r (r.providerId)}
                    {@const active = m?.providerId === r.providerId}
                    <div class="result" class:result-active={active}>
                      {#if r.coverUrl}<img class="result-cover" src={r.coverUrl} alt="" loading="lazy" />{:else}<span class="result-cover"></span>{/if}
                      <div class="match-info">
                        <span class="match-title">{r.title}</span>
                        <span class="match-meta">{[r.startYear, r.status].filter(Boolean).join(" · ")}</span>
                      </div>
                      <a class="icon-action" href={r.url} target="_blank" rel="noreferrer" title={t("common.open")}><ArrowSquareOut size={12} weight="light" /></a>
                      <button class="accent-btn" class:accent-btn-on={active} onclick={() => apply(r)} disabled={!!busy || active}>
                        {#if busy === `${r.provider}:${r.providerId}`}<CircleNotch size={11} weight="light" class="anim-spin" />
                        {:else if active}<Check size={11} weight="bold" /> {t("series.metadataMatch.linked")}
                        {:else}{t("series.metadataMatch.link")}{/if}
                      </button>
                    </div>
                  {:else}
                    {#if searched && !searching}<p class="empty-hint pad">{t("series.metadataMatch.noResults")}</p>{/if}
                  {/each}
                </div>
              </div>
            {/if}
          </div>
        {/each}
      </section>

      <section class="card cover-card">
        <div class="cover-summary">
          <span class="cover-current">
            <Thumbnail src={resolvedCover(manga.id, manga.thumbnailUrl)} alt="" class="cover-img" contentType={manga.contentType} width={68} />
          </span>
          <div class="match-info">
            <span class="match-title">{t("series.metadata.cover")}</span>
            <span class="match-meta">{overridden ? t("series.metadata.customCover") : t("series.metadata.sourceCover")}</span>
          </div>
          <button class="accent-btn" class:accent-btn-on={coversOpen} onclick={() => coversOpen = !coversOpen}>
            {coversOpen ? t("common.done") : t("series.metadata.changeCover")}
          </button>
        </div>
        {#if coversOpen}
          <div class="cover-picker">
            {#if !covers}
              <div class="state"><CircleNotch size={16} weight="light" class="anim-spin" /></div>
            {:else}
              <div class="covers">
                {#each covers as c (c.url)}
                  <button class="cover" class:cover-active={c.isActive} onclick={() => pickCover(c)} disabled={!!savingCover} title={c.label}>
                    <span class="cover-img-wrap">
                      <Thumbnail src={c.url} alt="" class="cover-img" contentType={manga.contentType} width={96} />
                      {#if savingCover === c.url}<span class="cover-badge"><CircleNotch size={11} weight="bold" class="anim-spin" /></span>
                      {:else if c.isActive}<span class="cover-badge"><Check size={11} weight="bold" /></span>{/if}
                    </span>
                    <span class="cover-label">{c.label}</span>
                  </button>
                {/each}
              </div>
            {/if}
            <button class="text-btn" onclick={refetchCover} disabled={refetching} title={t("series.coverPicker.refetchHint")}>
              {#if refetching}<CircleNotch size={11} weight="light" class="anim-spin" />{:else}<ArrowClockwise size={11} weight="light" />{/if}
              {t("series.coverPicker.refetch")}
            </button>
          </div>
        {/if}
      </section>
    </div>
  </div>
</Modal>

<style>
  .modal {
    width: min(540px, calc(100vw - 40px));
    max-height: min(720px, calc(100vh - 72px));
    display: flex; flex-direction: column;
    background: var(--bg-surface); border: 2px solid var(--edge-base);
    border-radius: var(--radius-xl); overflow: hidden;
    box-shadow: 0 0 0 1px rgba(255,255,255,0.04) inset, 0 24px 64px rgba(0,0,0,0.6);
    animation: scaleIn 0.15s ease backwards;
  }
  .modal-header {
    display: flex; align-items: center; justify-content: space-between;
    padding: var(--sp-4) var(--sp-4) var(--sp-4) var(--sp-5);
    border-bottom: 1px solid var(--border-dim); flex-shrink: 0;
  }
  .header-left { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .modal-title    { font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--text-primary); letter-spacing: var(--tracking-tight); }
  .modal-subtitle { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .body { flex: 1; overflow-y: auto; scrollbar-width: none; display: flex; flex-direction: column; gap: var(--sp-2); padding: var(--sp-4) var(--sp-4) var(--sp-5); }
  .body::-webkit-scrollbar { display: none; }

  .section { display: flex; flex-direction: column; gap: var(--sp-2); }
  .state { display: flex; justify-content: center; padding: var(--sp-5) 0; color: var(--text-faint); }

  .text-btn { display: inline-flex; align-items: center; gap: 4px; font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); padding: 3px 6px; border-radius: var(--radius-sm); border: none; background: none; color: var(--text-faint); cursor: pointer; transition: color var(--t-base), background var(--t-base); }
  .text-btn:hover:not(:disabled) { color: var(--text-muted); background: var(--bg-raised); }
  .text-btn:disabled { opacity: 0.5; cursor: default; }

  .cover-card { flex-shrink: 0; }
  .cover-summary { display: flex; align-items: center; gap: var(--sp-3); padding: var(--sp-3); }
  .cover-current { width: 34px; height: 48px; flex-shrink: 0; border-radius: var(--radius-sm); overflow: hidden; background: var(--bg-overlay); }
  :where(.cover-current) :global(.cover-img) { width: 100%; height: 100%; object-fit: cover; display: block; }
  .cover-picker { display: flex; flex-direction: column; align-items: flex-start; gap: var(--sp-3); padding: var(--sp-3); border-top: 1px solid var(--border-dim); background: var(--bg-surface); }
  .cover-picker .covers { align-self: stretch; }
  .covers { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: var(--sp-3) var(--sp-2); }
  .cover { display: flex; flex-direction: column; gap: 5px; padding: 0; border: none; background: none; cursor: pointer; text-align: left; min-width: 0; }
  .cover:disabled { cursor: default; }
  .cover-img-wrap { position: relative; aspect-ratio: 2/3; border-radius: var(--radius-md); overflow: hidden; border: 2px solid var(--edge-dim); background: var(--bg-raised); transition: border-color var(--t-base), opacity var(--t-base); }
  .cover:hover:not(:disabled) .cover-img-wrap { border-color: var(--edge-strong); }
  .cover-active .cover-img-wrap, .cover-active:hover .cover-img-wrap { border-color: var(--accent); }
  :where(.cover-img-wrap) :global(.cover-img) { width: 100%; height: 100%; object-fit: cover; display: block; }
  .cover-badge { position: absolute; top: 4px; right: 4px; display: flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: var(--radius-full); background: var(--accent); color: var(--accent-contrast, #fff); }
  .cover-label { font-family: var(--font-ui); font-size: 10px; color: var(--text-faint); letter-spacing: var(--tracking-wide); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .cover-active .cover-label { color: var(--accent-fg); }

  .card { display: flex; flex-direction: column; border-radius: var(--radius-lg); border: 2px solid var(--edge-dim); background: var(--bg-raised); overflow: hidden; transition: border-color var(--t-base), opacity var(--t-base); }
  .card:hover { border-color: var(--edge-strong); }
  .card-busy { opacity: 0.6; }
  .card-head { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-2); padding: var(--sp-2) var(--sp-2) 0 var(--sp-3); min-height: 32px; }
  .card-provider { display: flex; align-items: center; gap: 6px; font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wider); text-transform: uppercase; }
  .card-external { display: flex; align-items: center; color: var(--text-faint); transition: color var(--t-base); }
  .card-external:hover { color: var(--accent-fg); }
  .card-actions { display: flex; align-items: center; gap: 2px; }

  .icon-action { display: flex; align-items: center; justify-content: center; width: 24px; height: 24px; border-radius: var(--radius-sm); border: none; background: none; color: var(--text-faint); cursor: pointer; flex-shrink: 0; transition: color var(--t-base), background var(--t-base); }
  .icon-action:hover:not(:disabled) { color: var(--text-muted); background: var(--bg-overlay); }
  .icon-action-on { color: var(--accent-fg); background: var(--accent-muted); }
  .icon-action-danger:hover:not(:disabled) { color: var(--color-error); background: color-mix(in srgb, var(--color-error) 10%, transparent); }
  .icon-action:disabled { opacity: 0.3; cursor: default; }

  .match { display: flex; align-items: center; gap: var(--sp-3); padding: var(--sp-2) var(--sp-3) var(--sp-3); }
  .match-cover { width: 34px; height: 48px; object-fit: cover; border-radius: var(--radius-sm); flex-shrink: 0; background: var(--bg-overlay); }
  .match-info { flex: 1; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .match-title { font-size: var(--text-sm); color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .match-meta { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }

  .empty { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-3); padding: var(--sp-1) var(--sp-3) var(--sp-3); }
  .empty-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; font-size: var(--text-xs); color: var(--text-muted); }
  .empty-hint { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); line-height: var(--leading-snug); }
  .empty-hint.pad { padding: var(--sp-2) var(--sp-1); margin: 0; }
  .empty-actions { display: flex; align-items: center; gap: var(--sp-2); flex-shrink: 0; }

  .accent-btn { display: inline-flex; align-items: center; gap: 4px; font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); padding: 4px 10px; border-radius: var(--radius-sm); border: 2px solid var(--edge-accent-dim); background: var(--accent-muted); color: var(--accent-fg); cursor: pointer; flex-shrink: 0; white-space: nowrap; transition: filter var(--t-base); }
  .accent-btn:hover:not(:disabled) { filter: brightness(1.15); }
  .accent-btn:disabled { cursor: default; }
  .accent-btn:disabled:not(.accent-btn-on) { opacity: 0.5; }
  .accent-btn-on { border-color: var(--edge-accent); }
  .ghost-btn { font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); padding: 4px 8px; border-radius: var(--radius-sm); border: none; background: none; color: var(--text-faint); cursor: pointer; white-space: nowrap; transition: color var(--t-base); }
  .ghost-btn:hover:not(:disabled) { color: var(--text-muted); }
  .ghost-btn:disabled { opacity: 0.5; cursor: default; }

  .search { border-top: 1px solid var(--border-dim); background: var(--bg-surface); }
  .search-bar { display: flex; align-items: center; gap: var(--sp-2); padding: var(--sp-2) var(--sp-3); border-bottom: 1px solid var(--border-dim); }
  .search-bar :global(.search-icon) { color: var(--text-faint); flex-shrink: 0; }
  .search-input { flex: 1; background: none; border: none; outline: none; font-size: var(--text-sm); color: var(--text-primary); font-family: inherit; }
  .search-input::placeholder { color: var(--text-faint); }
  .results { display: flex; flex-direction: column; gap: 2px; padding: var(--sp-1); max-height: 280px; overflow-y: auto; scrollbar-width: none; }
  .results::-webkit-scrollbar { display: none; }
  .result { display: flex; align-items: center; gap: var(--sp-3); padding: 5px var(--sp-2); border-radius: var(--radius-md); border: 2px solid transparent; transition: background var(--t-fast), border-color var(--t-fast); }
  .result:hover { background: var(--bg-raised); }
  .result-active { border-color: var(--edge-accent-dim); background: var(--accent-muted); }
  .result-cover { width: 30px; height: 42px; object-fit: cover; border-radius: var(--radius-sm); flex-shrink: 0; background: var(--bg-raised); }
</style>
