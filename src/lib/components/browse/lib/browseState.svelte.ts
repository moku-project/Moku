// Browse results, paging and scroll live here rather than in the tabs, so opening a title and coming back shows them again without refetching.
import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
import { settingsState } from "#lib/state/settings.svelte.ts";
import { errorToast } from "#lib/state/notifications.svelte.ts";
import { shouldHideNsfw, shouldHideSource } from "#lib/core/contentFilter.ts";
import { dedupeMangaById, normalizeTitle } from "#lib/core/titles.ts";
import { sourceErrorInfo } from "#lib/core/sourceErrors.ts";
import { errorMessage } from "#lib/core/util.ts";
import { LANG_ALL } from "#lib/core/lang.ts";
import { SourcePager, type PagerState } from "#lib/core/paging/sourcePager.ts";
import type { GridAnchor } from "#lib/core/grid/layout.ts";
import { toBrowseManga, coverFirst, genreSourceSearch, storedToManga, matchesTagMode, matchesStatus, type TagMode } from "#lib/components/browse/lib/searchFilter.ts";
import type { Manga, Source } from "#lib/types/index.ts";
import { LOCAL_SOURCE_ID } from "#lib/types/extension.ts";
import type { ContentType } from "#lib/server-adapters/types.ts";
import { t } from "#lib/i18n/index.svelte.ts";

export type KeywordManga = Manga & { _sourceName?: string };

const idle = (): PagerState => ({ loading: false, loadingMore: false, hasMore: false });
const sourcesKey = (sources: Source[]) => sources.map((s) => s.id).join();
// Filtered as read, not as fetched, so a content filter change applies to results kept from before it.
const visible = <T extends Manga>(list: T[]): T[] => list.filter((m) => !shouldHideNsfw(m, settingsState.settings));

// Nothing renders from these, so they stay plain.
export const browseScroll: Record<"popular" | "keyword" | "source" | "tag", GridAnchor> = { popular: null, keyword: null, source: null, tag: null };

const POPULAR_CEILING = 3000;
const POPULAR_PAGES   = 3;

class PopularResults {
  raw    = $state<Manga[]>([]);
  paging = $state<PagerState>(idle());
  results   = $derived(coverFirst(visible(this.raw)));
  loading   = $derived(this.paging.loading || this.paging.loadingMore);
  exhausted = $derived(!this.paging.hasMore || this.raw.length >= POPULAR_CEILING);
  #seenIds    = new Set<string>();
  #seenTitles = new Set<string>();
  #contentType: string | null = null;

  #pager = new SourcePager<Source, Manga>({
    fetch: async (src, page, signal) => {
      const r = await tsunagu.popularManga(src.id, page, signal);
      return { items: r.results.map((x) => toBrowseManga(x, src.id, undefined, src.contentType)), hasNextPage: r.hasNextPage };
    },
    key: (m) => m.id,
    onItems: (incoming) => this.#push(incoming),
    onChange: (s) => { this.paging = s; },
    firstPages: POPULAR_PAGES,
    morePages:  POPULAR_PAGES,
  });

  #push(incoming: Manga[]) {
    if (this.raw.length >= POPULAR_CEILING) return;
    const toAdd: Manga[] = [];
    for (const m of incoming) {
      if (this.#seenIds.has(m.id)) continue;
      const key = normalizeTitle(m.title);
      if (key && this.#seenTitles.has(key)) continue;
      this.#seenIds.add(m.id);
      if (key) this.#seenTitles.add(key);
      toAdd.push(m);
    }
    if (toAdd.length) this.raw = [...this.raw, ...toAdd];
  }

  // A content type change while away still drops the old results.
  syncContentType(contentType: string) {
    if (this.#contentType !== null && this.#contentType !== contentType) {
      this.#pager.cancel();
      this.raw = [];
      browseScroll.popular = null;
    }
    this.#contentType = contentType;
  }

  start(sources: Source[]) {
    if (this.raw.length > 0 || this.paging.loading) return;
    this.#seenIds.clear();
    this.#seenTitles.clear();
    void this.#pager.start(sources);
  }

  more() {
    if (!this.exhausted) void this.#pager.more();
  }

  reset() {
    this.#pager.cancel();
    this.raw = [];
    this.#contentType = null;
  }
}

class KeywordResults {
  localQuery    = $state("");
  selectedLangs = $state<Set<string>>(new Set());
  items   = $state<KeywordManga[]>([]);
  shown   = $derived(visible(this.items));
  started = $state(false);
  paging  = $state<PagerState>(idle());
  langsKey = "";
  #query      = "";
  #sourcesKey = "";

  #pager = new SourcePager<Source, Manga>({
    fetch: async (src, page, signal) => {
      const r = await tsunagu.search(src.id, this.#query, page, undefined, signal);
      return { items: r.results.map((x) => toBrowseManga(x, src.id, src.id, src.contentType)), hasNextPage: r.hasNextPage };
    },
    key: (m) => m.id,
    onItems: (items, src) => {
      this.items = [...this.items, ...items.map((m) => ({ ...m, _sourceName: src.displayName }))];
    },
    onChange: (s) => { this.paging = s; },
    concurrency: Infinity,
  });

  // True when the results shown are already for this query over these sources.
  searchedFor(q: string, allSources: Source[]): boolean {
    return this.started && this.#query === q.trim() && this.#sourcesKey === sourcesKey(allSources);
  }

  search(q: string, visible: Source[], allSources: Source[]) {
    const trimmed = q.trim();
    if (!trimmed || !visible.length) return;
    this.#query = trimmed;
    this.#sourcesKey = sourcesKey(allSources);
    this.items = [];
    this.started = true;
    browseScroll.keyword = null;
    void this.#pager.start(visible);
  }

  more() { void this.#pager.more(); }

  clear() {
    this.#pager.cancel();
    this.#query = "";
    this.items = [];
    this.started = false;
    browseScroll.keyword = null;
  }

  reset() {
    this.clear();
    this.localQuery = "";
    this.langsKey = "";
  }
}

type SourceRequest = { type: "POPULAR" | "SEARCH"; q: string };

class SourceResults {
  selectedLang = $state(LANG_ALL);
  activeSource = $state<Source | null>(null);
  found        = $state<Manga[]>([]);
  results      = $derived(visible(this.found));
  query        = $state("");
  submitted    = $state("");
  error        = $state<string | null>(null);
  moreFailed   = $state(false);
  paging       = $state<PagerState>(idle());
  loading      = $derived(this.paging.loading || this.paging.loadingMore);
  langInitialized = false;
  // The route's source last opened, so coming back to it keeps whatever source was picked since.
  preselected: string | null = null;
  #request: SourceRequest = { type: "POPULAR", q: "" };

  #pager = new SourcePager<Source, Manga>({
    fetch: async (src, page, signal) => {
      const { type, q } = this.#request;
      const result = src.id === LOCAL_SOURCE_ID
        ? await tsunagu.localSourceSearch(type === "SEARCH" ? q : "", page, signal)
        : type === "SEARCH" && q
          ? await tsunagu.search(src.id, q, page, undefined, signal)
          : await tsunagu.popularManga(src.id, page, signal);
      return { items: result.results.map((r) => toBrowseManga(r, src.id, src.id, src.contentType)), hasNextPage: result.hasNextPage };
    },
    key: (m) => m.id,
    onItems: (items) => {
      this.found = coverFirst(dedupeMangaById([...this.found, ...items]));
    },
    onChange: (s) => { this.paging = s; },
    onError: (e, _src, page) => {
      if (page > 1) this.moreFailed = true;
      else this.error = browseErrorText(e);
    },
  });

  fetch(src: Source, type: SourceRequest["type"], q = "") {
    this.#request = { type, q };
    this.found = [];
    this.error = null;
    this.moreFailed = false;
    browseScroll.source = null;
    void this.#pager.start([src]);
  }

  more() {
    if (!this.moreFailed) { void this.#pager.more(); return; }
    this.moreFailed = false;
    void this.#pager.retry();
  }

  select(src: Source) {
    this.activeSource = src;
    this.query = "";
    this.submitted = "";
    this.fetch(src, "POPULAR");
  }

  search() {
    const q = this.query.trim();
    if (!this.activeSource || !q) return;
    this.submitted = q;
    this.fetch(this.activeSource, "SEARCH", q);
  }

  clearSearch() {
    this.query = "";
    this.submitted = "";
    if (this.activeSource) this.fetch(this.activeSource, "POPULAR");
  }

  retry() {
    if (this.activeSource) this.fetch(this.activeSource, this.submitted ? "SEARCH" : "POPULAR", this.submitted);
  }

  deselect() {
    this.#pager.cancel();
    this.activeSource = null;
    this.query = "";
    this.submitted = "";
    this.found = [];
  }

  reset() {
    this.deselect();
    this.error = null;
    this.moreFailed = false;
    this.preselected = null;
    this.langInitialized = false;
  }
}

function browseErrorText(e: unknown): string | null {
  const info = sourceErrorInfo(e);
  if (info?.code === "SOURCE_NOT_FOUND") return null;
  if (info) return info.cloudflare ? t("browse.source.cloudflareError") : t("browse.source.errorDetail", { label: info.label, message: info.message });
  return /connection reset|socket|timeout|timed out|ECONN|unreachable|handshake/i.test(errorMessage(e))
    ? t("browse.source.unreachable")
    : (e instanceof Error ? e.message : t("browse.source.loadFailed"));
}

const TAG_SEARCH_LIMIT = 300;
const TAG_PAGES        = 2;
const STORED_PAGE      = 100;

class TagResults {
  activeTags     = $state<string[]>([]);
  activeStatuses = $state<string[]>([]);
  tagMode        = $state<TagMode>("AND");
  stored         = $state<Manga[]>([]);
  storedHasMore  = $state(false);
  storedLoading  = $state(false);
  fanOut         = $state<Manga[]>([]);
  paging         = $state<PagerState>(idle());
  sourcesHaveMore = $derived(this.paging.hasMore && this.fanOut.length < TAG_SEARCH_LIMIT);
  hasMore         = $derived(this.storedHasMore || this.sourcesHaveMore);
  loading         = $derived(this.storedLoading && this.stored.length === 0 || this.paging.loading);
  shown           = $derived(visible(dedupeMangaById([...this.stored, ...this.fanOut])));
  #run = { tags: [] as string[], mode: "AND" as TagMode, statuses: [] as string[], contentType: undefined as ContentType | undefined };
  #runKey: string | null = null;
  #storedOffset = 0;
  #storedRun    = 0;
  #seenIds    = new Set<string>();
  #seenTitles = new Set<string>();
  #searchSource = genreSourceSearch();

  #pager = new SourcePager<Source, Manga>({
    fetch: (src, page, signal) => this.#searchSource(src, this.#run.tags, page, signal),
    key: (m) => m.id,
    onItems: (items) => {
      const { tags, mode, statuses } = this.#run;
      const toAdd: Manga[] = [];
      for (const m of items) {
        if (!matchesStatus(m, statuses)) continue;
        // The source filtered by these genres, so a title listing none is trusted.
        if ((m.genre ?? []).length > 0 && !matchesTagMode(m, tags, mode)) continue;
        if (this.#seenIds.has(m.id)) continue;
        const key = normalizeTitle(m.title);
        if (key && this.#seenTitles.has(key)) continue;
        this.#seenIds.add(m.id);
        if (key) this.#seenTitles.add(key);
        toAdd.push(m);
      }
      if (toAdd.length) this.fanOut = [...this.fanOut, ...toAdd].slice(0, TAG_SEARCH_LIMIT);
    },
    onChange: (s) => { this.paging = s; },
    firstPages: TAG_PAGES,
    morePages:  TAG_PAGES,
  });

  async #loadStored(offset: number) {
    const run = this.#storedRun;
    const { tags, mode, statuses, contentType } = this.#run;
    this.storedLoading = true;
    try {
      const page = await tsunagu.titlesByGenre({ genres: tags, matchAll: mode === "AND", statuses, contentType }, offset, STORED_PAGE);
      if (run !== this.#storedRun) return;
      const items = page.items.map(storedToManga);
      this.stored = offset === 0 ? items : [...this.stored, ...items];
      this.#storedOffset = offset + page.items.length;
      this.storedHasMore = page.hasMore;
    } catch (e) {
      if (run === this.#storedRun) { this.storedHasMore = false; errorToast(t("browse.tag.storedFailed"), e); }
    } finally {
      if (run === this.#storedRun) this.storedLoading = false;
    }
  }

  // Runs only when the filters or the sources changed since the last run, so a remount keeps what's shown.
  run(tags: string[], mode: TagMode, statuses: string[], contentType: ContentType | undefined, allSources: Source[]) {
    const key = JSON.stringify([tags, mode, statuses, contentType, allSources.length]);
    if (key === this.#runKey) return;
    this.#runKey = key;
    this.#storedRun++;
    this.stored = [];
    this.storedHasMore = false;
    this.storedLoading = false;
    this.fanOut = [];
    this.#seenIds = new Set();
    this.#seenTitles = new Set();
    this.#pager.cancel();
    browseScroll.tag = null;
    if (tags.length === 0 && statuses.length === 0) return;
    this.#run = { tags, mode, statuses, contentType };
    void this.#loadStored(0);
    // Only a genre narrows a source's search; statuses alone are answered from what's stored.
    if (tags.length) void this.#pager.start(allSources.filter((s) => !shouldHideSource(s, settingsState.settings)));
  }

  loadMore() {
    if (this.storedHasMore && !this.storedLoading) void this.#loadStored(this.#storedOffset);
    if (this.sourcesHaveMore) void this.#pager.more();
  }

  reset() {
    this.#runKey = null;
    this.#storedRun++;
    this.#pager.cancel();
    this.stored = [];
    this.storedHasMore = false;
    this.storedLoading = false;
    this.fanOut = [];
  }
}

export const browsePopular = new PopularResults();
export const browseKeyword = new KeywordResults();
export const browseSource  = new SourceResults();
export const browseTag     = new TagResults();

// Another server's results carry its ids, so nothing kept here survives a server switch.
export function resetBrowse() {
  browsePopular.reset();
  browseKeyword.reset();
  browseSource.reset();
  browseTag.reset();
  for (const k of Object.keys(browseScroll) as (keyof typeof browseScroll)[]) browseScroll[k] = null;
}
