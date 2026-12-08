<script lang="ts">
  import { onMount, onDestroy, tick, untrack } from "svelte";
  import { goto } from "$app/navigation";
  import { TextT, BookmarkSimple } from "phosphor-svelte";
  import { seriesState, setPreviewManga, seriesKey, seriesAliases } from "#lib/state/series.svelte.ts";
  import { settingsState, updateSettings } from "#lib/state/settings.svelte.ts";
  import { novelReaderState, resolvedNovelFont, type NovelSegment } from "#lib/state/novelReader.svelte.ts";
  import { mediaViewState } from "#lib/state/mediaView.svelte.ts";
  import { chapterNav } from "#lib/components/media/shared/useChapterNav.ts";
  import { createMediaKeyHandler } from "#lib/components/media/shared/mediaKeybinds.ts";
  import { createBarReveal } from "#lib/components/media/shared/barReveal.svelte.ts";
  import { throttledProgressReporter } from "#lib/components/media/shared/progress.ts";
  import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
  import { trackHistory } from "#lib/components/media/shared/historyTracking.svelte.ts";
  import { markChapterRead } from "#lib/components/media/manga/lib/chapterActions.ts";
  import { getChapterText } from "#lib/components/media/novel/lib/novelLoader.ts";
  import { sanitizeNovelHtml } from "#lib/components/media/novel/lib/sanitizeHtml.ts";
  import MediaChrome from "#lib/components/media/shared/MediaChrome.svelte";
  import MediaSlider from "#lib/components/media/shared/MediaSlider.svelte";
  import NovelSettingsPanel from "#lib/components/media/novel/NovelSettingsPanel.svelte";
  import { setReading, clearReading } from "#lib/core/discord.ts";
  import { t } from "#lib/i18n/index.svelte.ts";

  const nav        = chapterNav();
  const manga      = $derived(seriesState.activeManga);
  const chapter    = $derived(seriesState.activeChapter);
  const reportProg = throttledProgressReporter(4000);
  const markedRead = new Set<string>();

  let scrollEl = $state<HTMLDivElement | null>(null);

  const st = novelReaderState;
  const mediaId = $derived(manga?.mediaId ?? manga?.libraryEntryId ?? manga?.id ?? "");

  $effect(() => {
    if (manga && chapter) setReading(manga, chapter).catch(() => {});
  });
  onDestroy(() => { clearReading().catch(() => {}); });

  const activeSeg = $derived(st.segments.find(s => s.chapterId === chapter?.id) ?? st.segments[0]);
  const chapterLabel = $derived(
    activeSeg ? (activeSeg.name ? t("novel.chapterLabelNamed", { number: activeSeg.chapterNumber, name: activeSeg.name }) : t("novel.chapterLabel", { number: activeSeg.chapterNumber })) : "",
  );
  const pctExact = $derived(st.scrollPct * 100);
  // One line's box height (in rem) is fontScale * lineHeight; add a small buffer so
  // ascenders/descenders on the boundary lines are never clipped by the guide edges.
  const guideHeightRem = $derived(st.fontScale * st.lineHeight * st.readingGuideLines + 0.2);
  const readout  = $derived(st.pageLabel);

  trackHistory(() => pctExact);

  let cfgOpen = $state(false);

  const isBookmarked = $derived(
    !!(chapter && seriesState.findBookmark(seriesAliases(manga), chapter.id)),
  );
  function toggleBookmark() {
    const c = chapter, m = manga;
    if (!c || !m) return;
    if (isBookmarked) {
      seriesState.removeBookmark(seriesAliases(m));
    } else {
      seriesState.setBookmark({
        mangaId: seriesKey(m), mangaTitle: m.title, thumbnailUrl: m.thumbnailUrl ?? "",
        chapterId: c.id, chapterName: c.name, pageNumber: 0,
      }, seriesAliases(m));
    }
  }

  async function fetchSegment(chapterId: string, num: number, name: string): Promise<NovelSegment | null> {
    const res = await getChapterText(mediaId, chapterId);
    if (res.unsupported || res.text == null) return null;
    return {
      chapterId, chapterNumber: num, name,
      format: res.format ?? "text",
      body: res.format === "html" ? sanitizeNovelHtml(res.text) : res.text,
    };
  }

  // Bumped whenever the reader starts over on a chapter. A chapter fetch that finishes after that belongs to
  // the old run and is dropped, so it can't splice a stale segment into (or scroll) the new one.
  let segGen = 0;

  async function loadInitial() {
    const c = chapter;
    if (!c || !mediaId) return;
    const gen = ++segGen;
    st.reset();
    prepending = false;
    anchor = null;
    appendFailed = prependFailed = false;
    let seg: NovelSegment | null, progress: Awaited<ReturnType<typeof tsunagu.readingProgress>>;
    try {
      [seg, progress] = await Promise.all([
        fetchSegment(c.id, c.chapterNumber, c.name),
        tsunagu.readingProgress(mediaId).catch(() => []),
      ]);
    } catch (e) {
      if (gen !== segGen || chapter?.id !== c.id) return;
      st.error   = e instanceof Error && e.message ? e.message : String(e);
      st.loading = false;
      mediaViewState.loading = false;
      return;
    }
    if (gen !== segGen || chapter?.id !== c.id) return;
    st.unsupported = seg == null;
    st.segments    = seg ? [seg] : [];
    st.loading     = false;
    mediaViewState.loading = false;
    await tick();
    st.scrollPct = 0;
    const el = scrollEl;
    if (!el) return;
    jumpTo(el, 0);
    const saved = progress.find(p => p.chapterId === c.id);
    const sec   = el.querySelector<HTMLElement>(`[data-cid="${c.id}"]`);
    if (saved && !saved.completed && saved.progress > 0.01 && saved.progress < 0.98 && sec) {
      if (st.paged) {
        const start = pageOf(el, along(el, sec));
        goPage(el, start + Math.round(saved.progress * Math.max(0, pageCount(el) - 1 - start)));
      } else {
        el.scrollTop = sec.offsetTop + saved.progress * Math.max(0, sec.offsetHeight - el.clientHeight);
      }
    }
    void fillScreen();
  }

  // The next chapter loads as the reader scrolls near the end, but a chapter shorter than the screen gives
  // nothing to scroll. Light novels open each volume with chapters that have no text at all (the cover,
  // inserts and title page are only images), so the reader sat on a blank page. Keep loading until there
  // is something to scroll, as scrolling would.
  async function fillScreen() {
    await tick();
    const el = scrollEl;
    if (!el) return;
    const pos  = st.paged ? el.scrollLeft : el.scrollTop;
    const end  = st.paged ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight;
    const near = st.paged ? geo.step * 2 : 1500;
    if (end - pos < near) void appendNext();
  }

  // A failed neighbour load stops further automatic tries (scrolling would retry on every event) until the
  // reader taps Retry.
  let appendFailed  = $state(false);
  let prependFailed = $state(false);

  async function appendNext(force = false) {
    if (st.appending || (appendFailed && !force)) return;
    appendFailed = false;
    const list = seriesState.readerChapterList;
    const last = st.segments[st.segments.length - 1];
    if (!last) return;
    const i = list.findIndex(c => c.id === last.chapterId);
    const next = i >= 0 ? list[i + 1] : null;
    if (!next || st.hasSegment(next.id)) return;
    const gen = segGen;
    st.appending = true;
    try {
      const seg = await fetchSegment(next.id, next.chapterNumber, next.name);
      if (gen !== segGen || !seg || st.hasSegment(next.id)) return;
      if (st.segments[st.segments.length - 1]?.chapterId !== last.chapterId) return;
      st.segments = [...st.segments, seg];
      void fillScreen();
    } catch {
      if (gen === segGen) appendFailed = true;
    } finally {
      if (gen === segGen) st.appending = false;
    }
  }

  let prepending = $state(false);

  // With a reading guide fixed at mid-screen, the only way to actually bring the
  // opening lines of a chapter up to the guide is to keep scrolling past its start —
  // so scrolling up past the top of what's loaded pulls the previous chapter in,
  // preserving scroll position so the content doesn't jump.
  async function prependPrev(force = false) {
    if (prepending || (prependFailed && !force)) return;
    prependFailed = false;
    const list = seriesState.readerChapterList;
    const first = st.segments[0];
    if (!first) return;
    const i = list.findIndex(c => c.id === first.chapterId);
    const prev = i > 0 ? list[i - 1] : null;
    if (!prev || st.hasSegment(prev.id)) return;
    const el = scrollEl;
    const gen = segGen;
    prepending = true;
    try {
      const seg = await fetchSegment(prev.id, prev.chapterNumber, prev.name);
      if (gen !== segGen || st.hasSegment(prev.id) || st.segments[0]?.chapterId !== first.chapterId) return;
      if (seg && el) {
        const axis = st.paged ? "scrollLeft" : "scrollTop";
        const size = st.paged ? "scrollWidth" : "scrollHeight";
        const prevPos  = el[axis];
        const prevSize = el[size];
        st.segments = [seg, ...st.segments];
        await tick();
        el[axis] = prevPos + (el[size] - prevSize);
      }
    } catch {
      if (gen === segGen) prependFailed = true;
    } finally {
      if (gen === segGen) prepending = false;
    }
  }

  // Page mode lays each chapter out as CSS columns so a page is one column wide.
  const PAGE_SIDE = 24;
  let geo = $state({ textW: 0, step: 0 });

  function measure() {
    const el = scrollEl;
    if (!el) return;
    const rem   = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const textW = Math.max(1, Math.min(st.pageWidth * rem, el.clientWidth - 2 * PAGE_SIDE));
    geo = { textW, step: textW + 2 * PAGE_SIDE };
  }

  function pageOrigin(el: HTMLElement): number {
    return (el.clientWidth - geo.textW) / 2;
  }

  function along(el: HTMLElement, node: HTMLElement): number {
    if (!st.paged) return node.offsetTop;
    return node.getBoundingClientRect().left - el.getBoundingClientRect().left + el.scrollLeft;
  }

  function pageOf(el: HTMLElement, x: number): number {
    if (!geo.step) return 0;
    return Math.max(0, Math.floor((x - pageOrigin(el) + 1) / geo.step));
  }

  function pageCount(el: HTMLElement): number {
    if (!geo.step) return 1;
    return Math.ceil((el.scrollWidth - el.clientWidth) / geo.step) + 1;
  }

  function curPage(el: HTMLElement): number {
    return geo.step ? Math.round(el.scrollLeft / geo.step) : 0;
  }

  function goPage(el: HTMLElement, page: number, smooth = false) {
    if (!geo.step) return;
    const max  = el.scrollWidth - el.clientWidth;
    const left = Math.min(Math.max(0, page) * geo.step, max);
    el.scrollTo({ left, behavior: smooth ? "smooth" : "auto" });
  }

  function jumpTo(el: HTMLElement, pos: number) {
    if (st.paged) goPage(el, pageOf(el, pos));
    else el.scrollTop = pos;
  }

  function turnPage(dir: 1 | -1) {
    const el = scrollEl;
    if (!el || !st.paged) return;
    goPage(el, curPage(el) + dir, true);
  }

  let cachedSections: HTMLElement[] = [];
  let cachedForSegments: unknown = null;

  function getSections(el: HTMLElement): HTMLElement[] {
    if (cachedForSegments !== st.segments) {
      cachedSections = Array.from(el.querySelectorAll<HTMLElement>("[data-cid]"));
      cachedForSegments = st.segments;
    }
    return cachedSections;
  }

  // Anchored by paragraph index, not pixels, so the position survives reflow.
  let anchor: { cid: string; pIdx: number } | null = null;
  let layoutStamp = 0;

  async function relayout() {
    const el = scrollEl;
    if (!el) return;
    layoutStamp = performance.now();
    measure();
    await tick();
    if (!anchor) return;
    const p = el.querySelector(`[data-cid="${anchor.cid}"]`)?.querySelectorAll<HTMLElement>("p")[anchor.pIdx];
    if (!p) return;
    jumpTo(el, along(el, p) - (st.paged ? 0 : el.clientHeight / 2));
  }

  $effect(() => {
    void [st.fontScale, st.lineHeight, st.paraSpacing, st.pageWidth, st.fontFamily, st.systemFont, st.textAlign, st.paged];
    untrack(() => { void relayout(); });
  });

  $effect(() => {
    const el = scrollEl;
    if (!el) return;
    const ro = new ResizeObserver(() => { void relayout(); });
    ro.observe(el);
    return () => ro.disconnect();
  });

  function syncActiveSegment() {
    const el = scrollEl;
    if (!el || !st.segments.length) return;
    const line = st.paged ? el.scrollLeft + el.clientWidth / 2 : el.scrollTop + el.clientHeight / 2;
    const sections = getSections(el);
    let currentId = st.segments[0].chapterId;
    for (const sec of sections) {
      if (along(el, sec) <= line) currentId = sec.dataset.cid!;
      else break;
    }

    const outgoingId = chapter?.id ?? null;
    if (currentId !== outgoingId) {
      const list = seriesState.readerChapterList;
      const ch = list.find(c => c.id === currentId);
      if (ch) {
        const from = st.segments.findIndex(s => s.chapterId === outgoingId);
        const to   = st.segments.findIndex(s => s.chapterId === currentId);
        if (from !== -1 && to > from) {
          for (let i = from; i < to; i++) {
            const cid = st.segments[i].chapterId;
            if (!markedRead.has(cid)) markChapterRead(cid, markedRead);
          }
        }
        lastChapterId = ch.id;
        seriesState.activeChapter = ch;
        goto(`/media/${encodeURIComponent(mediaId)}/${encodeURIComponent(ch.id)}`, { replace: true, reset: false });
      }
    }

    const activeIdx = sections.findIndex(s => s.dataset.cid === currentId);
    const activeSec = sections[activeIdx];
    if (activeSec) {
      if (performance.now() - layoutStamp > 250) {
        const ps = activeSec.querySelectorAll<HTMLElement>("p");
        let pIdx = 0;
        for (let i = 0; i < ps.length; i++) {
          if (along(el, ps[i]) <= line) pIdx = i;
          else break;
        }
        anchor = { cid: currentId, pIdx };
      }

      let frac: number;
      let label: string;
      if (st.paged) {
        const startPage = pageOf(el, along(el, activeSec));
        const endPage   = activeIdx + 1 < sections.length ? pageOf(el, along(el, sections[activeIdx + 1])) : pageCount(el);
        const count = Math.max(1, endPage - startPage);
        const cur   = Math.min(count - 1, Math.max(0, curPage(el) - startPage));
        frac  = count <= 1 ? 1 : cur / (count - 1);
        label = `${cur + 1} / ${count}`;
      } else {
        const span = activeSec.offsetHeight - el.clientHeight;
        frac  = span <= 0 ? 1 : Math.max(0, Math.min(1, (el.scrollTop - activeSec.offsetTop) / span));
        label = `${Math.round(frac * 100)}%`;
      }
      st.scrollPct = frac;
      st.pageLabel = label;
      reportProg(currentId, frac, { completed: frac >= 0.98 });
      if (frac >= 0.98 && !markedRead.has(currentId)) markChapterRead(currentId, markedRead);
    }

    const viewStart = st.paged ? el.scrollLeft : el.scrollTop;
    sections.forEach((sec, i) => {
      const cid = sec.dataset.cid!;
      const end = st.paged
        ? (i + 1 < sections.length ? along(el, sections[i + 1]) : Infinity)
        : sec.offsetTop + sec.offsetHeight;
      if (end < viewStart && !markedRead.has(cid)) markChapterRead(cid, markedRead);
    });
  }

  let syncScheduled = false;
  let lastSyncTime  = 0;
  const SYNC_INTERVAL_MS = 100;
  let snapTimer: ReturnType<typeof setTimeout> | null = null;

  function onScroll() {
    const el = scrollEl;
    if (!el) return;
    const pos  = st.paged ? el.scrollLeft : el.scrollTop;
    const end  = st.paged ? el.scrollWidth - el.clientWidth : el.scrollHeight - el.clientHeight;
    const near = st.paged ? geo.step * 2 : 1500;
    if (end - pos < near) void appendNext();
    if (pos < near) void prependPrev();

    if (st.paged) {
      if (snapTimer) clearTimeout(snapTimer);
      snapTimer = setTimeout(() => goPage(el, curPage(el)), 150);
    }

    if (syncScheduled) return;
    syncScheduled = true;
    requestAnimationFrame(() => {
      syncScheduled = false;
      const now = performance.now();
      if (now - lastSyncTime < SYNC_INTERVAL_MS) return;
      lastSyncTime = now;
      syncActiveSegment();
    });
  }

  function seek(toPct: number) {
    const el = scrollEl;
    if (!el) return;
    const sections = getSections(el);
    const idx = sections.findIndex(s => s.dataset.cid === chapter?.id);
    if (idx === -1) return;
    const sec  = sections[idx];
    const frac = toPct / 100;
    if (st.paged) {
      const startPage = pageOf(el, along(el, sec));
      const endPage   = idx + 1 < sections.length ? pageOf(el, along(el, sections[idx + 1])) : pageCount(el);
      goPage(el, startPage + Math.round(frac * Math.max(0, endPage - startPage - 1)), true);
      return;
    }
    el.scrollTo({ top: sec.offsetTop + frac * Math.max(1, sec.offsetHeight - el.clientHeight) });
  }

  let autoScrollPaused     = false;
  let autoScrollPauseTimer: ReturnType<typeof setTimeout> | null = null;

  function pauseAutoScroll() {
    autoScrollPaused = true;
    if (autoScrollPauseTimer) clearTimeout(autoScrollPauseTimer);
    autoScrollPauseTimer = setTimeout(() => { autoScrollPaused = false; }, 2500);
  }

  let wheelAt = 0;
  function onWheel(e: WheelEvent) {
    if (!e.ctrlKey) pauseAutoScroll();
    if (!st.paged || e.ctrlKey) return;
    e.preventDefault();
    const now = performance.now();
    if (now - wheelAt < 350 || Math.abs(e.deltaY) < 4) return;
    wheelAt = now;
    turnPage(e.deltaY > 0 ? 1 : -1);
  }

  function onPageClick(e: MouseEvent) {
    const el = scrollEl;
    if (st.paged && el && !window.getSelection()?.toString()) {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      if (x < 0.3) turnPage(-1);
      else if (x > 0.7) turnPage(1);
    }
    bar.onClick();
  }

  $effect(() => {
    if (!settingsState.settings.autoScroll || !scrollEl || st.paged) return;
    let rafId: number;
    let remainder = 0;
    const tick = () => {
      if (!autoScrollPaused && scrollEl) {
        remainder += (settingsState.settings.autoScrollSpeed ?? 5) * 0.5;
        const whole = Math.trunc(remainder);
        if (whole !== 0) {
          scrollEl.scrollTop += whole;
          remainder -= whole;
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  });

  const bar = createBarReveal();

  $effect(() => {
    // MediaChrome forces uiVisible while a picker/menu is open but never
    // re-arms the hide timer once it closes, so the bar would otherwise be
    // stuck visible forever the moment any holdUi-triggering popover closes
    // (e.g. opening settings to toggle auto-scroll, then closing it).
    if (!mediaViewState.holdUi) bar.show();
  });

  const onKey = createMediaKeyHandler({
    close: nav.close, next: nav.goNext, prev: nav.goPrev,
    toggleAutoScroll: () => updateSettings({ autoScroll: !(settingsState.settings.autoScroll ?? false) }),
  });

  function onReaderKey(e: KeyboardEvent) {
    const target = e.target as HTMLElement;
    const typing = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA";
    if (st.paged && !typing && ["ArrowLeft", "ArrowRight", "PageUp", "PageDown"].includes(e.key)) {
      e.preventDefault();
      turnPage(e.key === "ArrowRight" || e.key === "PageDown" ? 1 : -1);
      return;
    }
    onKey(e);
  }

  onMount(() => { window.addEventListener("keydown", onReaderKey); bar.show(); });
  onDestroy(() => { window.removeEventListener("keydown", onReaderKey); bar.destroy(); reportProg.flush(); });

  let lastChapterId: string | null = null;
  $effect(() => {
    const id = chapter?.id ?? null;
    if (!id || id === lastChapterId) return;
    lastChapterId = id;
    if (st.hasSegment(id)) {
      tick().then(() => {
        const el  = scrollEl;
        const sec = el?.querySelector<HTMLElement>(`[data-cid="${id}"]`);
        if (sec && el) jumpTo(el, along(el, sec));
      });
    } else {
      loadInitial();
    }
  });
</script>

<div class="root" class:ui-unzoom={!(settingsState.settings.readerContainerized ?? false)} role="presentation" onmousemove={bar.onMove}>
  <div
    class="novel novel-{st.theme}"
    class:is-paged={st.paged}
    role="presentation"
    bind:this={scrollEl}
    onscroll={onScroll}
    onwheel={onWheel}
    onpointerdown={pauseAutoScroll}
    onclick={onPageClick}
    ondblclick={bar.onDblClick}
  >
    <article
      class="col"
      class:is-paged={st.paged}
      style="font-family: {resolvedNovelFont(st)}; font-size: {st.fontScale}rem; line-height: {st.lineHeight}; max-width: {st.pageWidth}rem; text-align: {st.textAlign}; --para-gap: {st.paraSpacing}em;{st.paged ? ` width: ${geo.textW}px; column-width: ${geo.textW}px; column-gap: ${2 * PAGE_SIDE}px;` : ''}"
    >
      {#if st.loading}
        <p class="notice">{t("common.loading")}</p>
      {:else if st.unsupported}
        <div class="notice">
          <p class="notice-title">{t("novel.emptyTitle")}</p>
          <p>{t("novel.emptyBody")}</p>
        </div>
      {:else if st.error}
        <div class="notice">
          <p class="notice-title">{t("novel.loadFailedTitle")}</p>
          <p>{st.error}</p>
          <button class="notice-btn" onclick={() => loadInitial()}>{t("common.retry")}</button>
        </div>
      {:else}
        {#if prepending}<p class="notice appending">{t("novel.loadingPrevious")}</p>{/if}
        {#if prependFailed}
          <p class="notice appending">{t("novel.loadPreviousFailed")} <button class="notice-btn" onclick={() => prependPrev(true)}>{t("common.retry")}</button></p>
        {/if}
        {#each st.segments as seg (seg.chapterId)}
          <section data-cid={seg.chapterId} class="seg">
            <p class="seg-head">{seg.name ? t("novel.chapterLabelNamed", { number: seg.chapterNumber, name: seg.name }) : t("novel.chapterLabel", { number: seg.chapterNumber })}</p>
            {#if seg.format === "html"}
              {@html seg.body}
            {:else}
              {#each seg.body.split(/\n{2,}/) as para}<p>{para}</p>{/each}
            {/if}
          </section>
        {/each}
        {#if st.appending}<p class="notice appending">{t("novel.loadingNext")}</p>{/if}
        {#if appendFailed}
          <p class="notice appending">{t("novel.loadNextFailed")} <button class="notice-btn" onclick={() => appendNext(true)}>{t("common.retry")}</button></p>
        {/if}
      {/if}
    </article>

    {#if st.readingGuide}
      <div class="reading-guide" style="height:{guideHeightRem}rem" aria-hidden="true"></div>
    {/if}
  </div>

  <MediaChrome
    title={manga?.title ?? ""}
    {chapterLabel}
    {readout}
    hasPrev={!!nav.prev}
    hasNext={!!nav.next}
    onPrev={nav.goPrev}
    onNext={nav.goNext}
    onClose={nav.close}
    onOpenPreview={() => { if (manga) setPreviewManga(manga); }}
    chapters={seriesState.readerChapterList}
    currentChapterId={chapter?.id ?? null}
    onSelectChapter={(ch) => nav.open(ch)}
  >
    {#snippet endControls()}
      <button class="icon-btn" class:active={isBookmarked}
        data-tip={isBookmarked ? t("novel.removeBookmark") : t("novel.bookmark")} aria-label={t("novel.bookmark")} onclick={toggleBookmark}>
        <BookmarkSimple size={14} weight={isBookmarked ? "fill" : "regular"} />
      </button>

      <button class="icon-btn" class:active={cfgOpen} data-tip={t("novel.textOptions")} aria-label={t("novel.textOptions")}
        onclick={() => (cfgOpen = !cfgOpen)}>
        <TextT size={14} weight="regular" />
      </button>
    {/snippet}

    {#snippet slider()}
      <MediaSlider pct={pctExact} label={readout} onSeek={seek} />
    {/snippet}
  </MediaChrome>

  {#if cfgOpen}
    <NovelSettingsPanel onClose={() => (cfgOpen = false)} />
  {/if}
</div>

<style>
  /* Reader controls and settings sit on the page itself, often white paper or a white manga page; see-through
     frost took on the page's colour and washed their text out. Nearly solid here, wherever the reader is. */
  .root { position: fixed; inset: 0; background: #000; z-index: var(--z-reader); --frost-bg: color-mix(in srgb, var(--bg-surface) 94%, transparent); }

  .novel { position: absolute; inset: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; }
  .novel.is-paged { overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
  .novel.is-paged::-webkit-scrollbar { display: none; }
  .col {
    margin: 0 auto;
    padding: calc(44px + var(--sp-8)) var(--sp-6) calc(50px + var(--sp-8));
  }
  .col.is-paged {
    height: 100%; box-sizing: border-box;
    padding-left: 0; padding-right: 0;
    column-fill: auto;
  }
  .col.is-paged .seg { break-before: column; }
  .col.is-paged :global(h1), .col.is-paged :global(h2), .col.is-paged :global(h3),
  .col.is-paged :global(h4), .col.is-paged :global(h5), .col.is-paged :global(h6) { break-after: avoid; }
  .seg { padding-bottom: var(--sp-10); }
  .seg-head {
    font-family: var(--font-ui); font-size: 0.72em; letter-spacing: var(--tracking-wider);
    text-transform: uppercase; opacity: 0.45; margin: 0 0 1.4em; padding-bottom: 0.5em;
    border-bottom: 1px solid currentColor;
  }
  .col :global(p) { margin: 0 0 var(--para-gap, 1.1em); }
  .col :global(h1), .col :global(h2), .col :global(h3),
  .col :global(h4), .col :global(h5), .col :global(h6) { margin: 1.6em 0 0.6em; font-weight: 700; line-height: 1.3; }
  .col :global(blockquote) { margin: 0 0 1.1em; padding-left: 1em; border-left: 2px solid currentColor; opacity: 0.8; }
  .col :global(ul), .col :global(ol) { margin: 0 0 1.1em 1.4em; }
  .col :global(hr) { border: none; border-top: 1px solid currentColor; opacity: 0.3; margin: 2em auto; width: 40%; }
  .notice { font-family: var(--font-ui); font-size: var(--text-sm); color: var(--text-muted); line-height: 1.6; }
  .notice > :global(p) { margin: 0 0 0.6em; }
  .notice-title { color: var(--text-secondary); font-weight: var(--weight-medium); }
  .appending { text-align: center; opacity: 0.6; }
  .notice-btn {
    margin-top: 0.4em; padding: 4px 12px; border-radius: var(--radius-sm); border: 1px solid var(--border-strong, currentColor);
    background: transparent; color: var(--text-primary); font: inherit; cursor: pointer;
  }

  .reading-guide {
    --rg-border: color-mix(in srgb, currentColor 22%, transparent);
    position: fixed;
    left: 0; right: 0; top: 50%;
    transform: translateY(-50%);
    background: color-mix(in srgb, currentColor 8%, transparent);
    border-top: 1px solid var(--rg-border);
    border-bottom: 1px solid var(--rg-border);
    pointer-events: none;
    mix-blend-mode: multiply;
  }
  .novel-dark .reading-guide { mix-blend-mode: screen; }

  .novel-paper { background: #f5f2e9; color: #2b2622; }
  .novel-sepia { background: #efe3c8; color: #4a3c28; }
  .novel-dark  { background: #14140f; color: #cbc6bd; }

  .icon-btn {
    position: relative;
    display: flex; align-items: center; justify-content: center; gap: 4px;
    height: 30px; min-width: 30px; padding: 0 6px; border-radius: var(--radius-md);
    color: var(--text-muted); background: none; border: none; cursor: pointer;
    transition: color var(--t-fast), background var(--t-fast);
  }
  .icon-btn:hover, .icon-btn.active { color: var(--text-primary); background: var(--bg-raised); }

</style>
