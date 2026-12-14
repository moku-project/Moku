<script lang="ts">
  import { httpUrl } from "#lib/core/util.ts";
  import { onMount, onDestroy, untrack } from "svelte";
  import {
    X, BookmarkSimple, ArrowSquareOut, Play, CircleNotch,
    Books, CaretDown, FolderSimplePlus, Folder, LinkSimpleHorizontalBreak, Image,
  } from "phosphor-svelte";
  import Thumbnail        from "#lib/components/shared/manga/Thumbnail.svelte";
  import ExtensionIcon    from "#lib/components/extensions/ExtensionIcon.svelte";
  import CoverPickerPanel from "#lib/components/series/panels/CoverPickerPanel.svelte";
  import SeriesLinkPanel  from "#lib/components/shared/manga/SeriesLinkPanel.svelte";
  import { pickResume, chaptersAscending } from "#lib/core/chapterList.ts";
  import { tsunagu }      from "#lib/server-adapters/tsunagu/index.ts";
  import { goto }         from "$app/navigation";
  import { cache, CACHE_KEYS } from "#lib/core/cache/queryCache.ts";
  import { resolvedCover }     from "#lib/core/cover/coverResolver.ts";
  import { renderMarkdown, externalLinks } from "#lib/core/markdown.ts";
  import { autoLinkLibrary }   from "#lib/core/cover/autoLink.ts";
  import { errorMessage }      from "#lib/core/runBulk.ts";
  import { settingsState }     from "#lib/state/settings.svelte.ts";
  import { libraryState, loadLibrary, isInLibrary, foldersOf, setInLibrary, setInFolder, createFolder } from "#lib/state/library.svelte.ts";
  import { linksOf }           from "#lib/state/links.ts";
  import { addToast }          from "#lib/state/notifications.svelte.ts";
  import { downloadStore }     from "#lib/state/downloads.svelte.ts";
  import { seriesState, seriesHref, loadSeries } from "#lib/state/series.svelte.ts";
  import { confirmLibraryRemoval } from "#lib/components/shared/manga/lib/confirmRemoval.ts";
  import type { Manga } from "#lib/types/index.ts";
  import type { Folder as TsunaguFolder } from "#lib/server-adapters/types.ts";
  import ModalBlur from '#lib/components/shared/ui/ModalBlur.svelte';
  import { t, type MessageKey } from "#lib/i18n/index.svelte.ts";

  const STATUS_LABELS: Record<string, MessageKey> = {
    ONGOING:             "series.status.ongoing",
    COMPLETED:           "series.status.completed",
    HIATUS:              "series.status.hiatus",
    ON_HIATUS:           "series.status.onHiatus",
    CANCELLED:           "series.status.cancelled",
    PUBLISHING_FINISHED: "series.status.publishingFinished",
    UNKNOWN:             "common.unknown",
  };

  let manga: Manga | null         = $state(null);
  let loadingDetail               = $state(false);
  let togglingLib                 = $state(false);
  let descExpanded                = $state(false);
  let folderOpen                  = $state(false);
  let newFolderName               = $state("");
  let creatingFolder              = $state(false);
  let queueingAll                 = $state(false);
  let fetchError: MessageKey | null = $state(null);
  let folderRef: HTMLDivElement   = $state() as HTMLDivElement;

  let linkPickerOpen           = $state(false);
  let loadingLinkList          = $state(false);
  let coverPickerOpen          = $state(false);

  const displayManga    = $derived(manga ?? seriesState.previewManga);
  const mangaId         = $derived(seriesState.previewManga?.id ?? null);
  const linkedIds       = $derived(mangaId ? linksOf(mangaId) : []);
  const hasCoverOverride = $derived(!!(mangaId && seriesState.prefsFor(mangaId).coverUrl));
  const chapters        = $derived(mangaId != null ? seriesState.chaptersFor(mangaId) : []);
  const loadingChapters = $derived(mangaId != null ? seriesState.isLoadingChapters(mangaId) : false);
  const totalCount      = $derived(chapters.length);
  const readCount       = $derived(chapters.filter((c) => c.read).length);
  const unreadCount     = $derived(totalCount - readCount);
  const downloadedCount = $derived(chapters.filter((c) => c.downloaded).length);
  const bookmarkCount   = $derived(chapters.filter((c) => c.bookmarked).length);
  const inLibrary       = $derived(displayManga ? isInLibrary(displayManga) : false);
  const mangaFolders    = $derived(mangaId ? foldersOf(mangaId) : []);
  const scanlators      = $derived(
    [...new Set(chapters.map((c) => c.scanlator).filter((s): s is string => !!s?.trim()))],
  );
  const uploadDates = $derived(
    chapters
      .map((c) => (c.uploadDate ? new Date(c.uploadDate).getTime() : null))
      .filter((d): d is number => d !== null && !isNaN(d)),
  );
  const firstUpload  = $derived(uploadDates.length ? new Date(Math.min(...uploadDates)) : null);
  const lastUpload   = $derived(uploadDates.length ? new Date(Math.max(...uploadDates)) : null);
  const statusLabel  = $derived(
    displayManga?.status
      ? (STATUS_LABELS[displayManga.status] ? t(STATUS_LABELS[displayManga.status]) : displayManga.status.charAt(0) + displayManga.status.slice(1).toLowerCase())
      : null,
  );

  const continueChapter = $derived.by(() => {
    const r = pickResume(chaptersAscending(chapters), mangaId ? seriesState.findBookmark(mangaId) : null);
    return r && { ch: r.chapter, type: r.type, resumePage: r.resumePage };
  });

  const isAnime  = $derived(displayManga?.contentType === "ANIME");

  const continueLabel = $derived.by(() => {
    if (!continueChapter) return "";
    const { ch, type, resumePage } = continueChapter;
    const ref     = ch.chapterNumber >= 0
      ? t(isAnime ? "series.header.episodeRef" : "series.header.chapterRef", { number: ch.chapterNumber })
      : (ch.name || t(isAnime ? "shared.preview.episodeFallback" : "series.header.chapterFallback"));
    if (type === "reread") return isAnime ? t("series.header.watchAgain") : t("series.header.readAgain");
    if (type === "start")  return t("shared.preview.startAt", { ref });
    return resumePage ? t("shared.preview.continueAtPage", { ref, page: resumePage }) : t("series.header.continueAt", { ref });
  });

  let openedFor: string | null = null;

  function close() {
    openedFor = null;
    seriesState.previewManga = null;
    manga = null; descExpanded = false;
    folderOpen = false; creatingFolder = false; newFolderName = ""; fetchError = null;
  }

  function formatDate(d: Date) {
    return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  async function ensureLibraryList() {
    if (libraryState.items.length) return;
    loadingLinkList = true;
    try { await loadLibrary(); }
    finally { loadingLinkList = false; }
  }

  function openLinkPicker() {
    linkPickerOpen = true;
    void ensureLibraryList();
  }

  function openCoverPicker() {
    coverPickerOpen = true;
    void ensureLibraryList();
  }

  $effect(() => {
    const focal = seriesState.previewManga;
    if (!focal) return;
    untrack(() => {
      void loadDetail(focal);
      if (settingsState.settings.autoLinkOnOpen) void autoLink(focal);
    });
  });

  async function autoLink(focal: Manga) {
    await ensureLibraryList();
    const n = await autoLinkLibrary(focal, libraryState.items);
    if (n > 0) addToast({ kind: "success", title: t("shared.preview.seriesLinked"), body: t("shared.preview.newLinksFound", { count: n }) });
  }

  async function loadDetail(focal: Manga) {
    openedFor = focal.id;
    manga = focal;
    descExpanded = false; fetchError = null;
    loadingDetail = true;
    try {
      const full = await loadSeries(focal);
      if (openedFor !== focal.id) return;
      manga = { ...full, contentType: full.contentType ?? focal.contentType };
    } catch (e) {
      if (openedFor !== focal.id) return;
      console.error("preview: load failed", e);
      fetchError = "shared.preview.detailsFailed";
    } finally {
      if (openedFor === focal.id) loadingDetail = false;
    }
  }

  async function toggleLibrary() {
    if (!manga || togglingLib) return;
    const next = !inLibrary;
    if (!next && !confirmLibraryRemoval(mangaFolders)) return;
    togglingLib = true;
    try {
      await setInLibrary(manga.id, next);
      addToast({ kind: "success", title: next ? t("series.detail.addedToLibrary") : t("series.detail.removedFromLibrary") });
    } catch (e) {
      addToast({ kind: "error", title: t("shared.preview.failed"), body: errorMessage(e) });
    } finally {
      togglingLib = false;
    }
  }

  async function downloadAll() {
    const ids = chapters.filter((c) => !c.downloaded && !c.read).map((c) => c.id);
    if (!ids.length || !mangaId) return;
    queueingAll = true;
    try {
      if (await downloadStore.enqueueMany(ids, mangaId)) addToast({ kind: "download", title: t("shared.preview.downloading"), body: t(isAnime ? "shared.preview.episodesQueued" : "shared.preview.chaptersQueued", { count: ids.length }) });
    } finally {
      queueingAll = false;
    }
  }

  function openSeriesDetail() {
    if (!displayManga) return;
    goto(seriesHref(displayManga));
    close();
  }

  function handleRead() {
    if (!continueChapter || !displayManga) return;
    const { ch, type, resumePage } = continueChapter;
    if (type === "continue" && resumePage && resumePage > 1) {
      seriesState.setBookmark({
        mangaId:      displayManga.id,
        mangaTitle:   displayManga.title,
        thumbnailUrl: displayManga.thumbnailUrl,
        chapterId:    ch.id,
        chapterName:  ch.name,
        pageNumber:   resumePage,
      });
    }
    seriesState.openReaderForChapter(ch, displayManga);
    close();
  }

  async function toggleFolder(folder: TsunaguFolder) {
    if (!mangaId) return;
    try {
      await setInFolder(mangaId, folder.id, !mangaFolders.some((f) => f.id === folder.id));
    } catch (e) {
      addToast({ kind: "error", title: t("series.detail.folderFailed"), body: errorMessage(e) });
    }
  }

  async function handleFolderCreate() {
    const name = newFolderName.trim();
    if (!name || !mangaId) return;
    try {
      const folder = await createFolder(name);
      await setInFolder(mangaId, folder.id, true);
    } catch (e) {
      addToast({ kind: "error", title: t("series.detail.folderFailed"), body: errorMessage(e) });
    }
    newFolderName = ""; creatingFolder = false;
  }

  function handleFolderOutside(e: MouseEvent) {
    if (folderRef && !folderRef.contains(e.target as Node)) {
      folderOpen = false; creatingFolder = false; newFolderName = "";
    }
  }

  $effect(() => {
    if (folderOpen) {
      setTimeout(() => document.addEventListener("mousedown", handleFolderOutside), 0);
      return () => document.removeEventListener("mousedown", handleFolderOutside);
    }
  });

  function focusAction(node: HTMLElement) { node.focus(); }

  function onKey(e: KeyboardEvent) { if (e.key === "Escape") close(); }
  onMount(() => window.addEventListener("keydown", onKey));
  onDestroy(() => window.removeEventListener("keydown", onKey));
</script>

{#if seriesState.previewManga}
<ModalBlur blur={4} dim={0.72} />
<div
  class="backdrop"
  role="button"
  tabindex="-1"
  aria-label={t("shared.preview.closeLabel")}
  onclick={(e) => { if (e.target === e.currentTarget) close(); }}
  onkeydown={(e) => { if (e.key === "Escape") close(); }}
>
  <div class="modal" role="dialog" aria-label={t("shared.preview.dialogLabel")}>

    <div class="cover-col">
      <div class="cover-wrap">
        <Thumbnail src={resolvedCover(seriesState.previewManga.id, seriesState.previewManga.thumbnailUrl)} alt={displayManga?.title} class="cover" contentType={displayManga?.contentType ?? seriesState.previewManga.contentType} />
        {#if loadingDetail}
          <div class="cover-spinner">
            <CircleNotch size={18} weight="light" class="anim-spin" />
          </div>
        {/if}
      </div>

      <div class="cover-actions">
        <button
          class="action-btn"
          class:active={inLibrary}
          onclick={toggleLibrary}
          disabled={togglingLib || loadingDetail}
        >
          <span class="action-icon">
            <BookmarkSimple size={13} weight={inLibrary ? "fill" : "light"} />
          </span>
          <span class="action-label">
            {togglingLib ? "…" : inLibrary ? t("series.header.inLibrary") : t("series.header.addToLibrary")}
          </span>
        </button>

        <button class="action-btn" onclick={openSeriesDetail}>
          <span class="action-icon"><Books size={13} weight="light" /></span>
          <span class="action-label">{t("shared.preview.seriesDetail")}</span>
        </button>

        <div class="folder-wrap" bind:this={folderRef}>
          <button
            class="action-btn"
            class:active={mangaFolders.length > 0}
            onclick={() => folderOpen = !folderOpen}
          >
            <span class="action-icon">
              <FolderSimplePlus size={13} weight={mangaFolders.length > 0 ? "fill" : "light"} />
            </span>
            <span class="action-label">
              {mangaFolders.length > 0 ? mangaFolders.map((f) => f.name).join(", ") : t("shared.preview.addToFolder")}
            </span>
          </button>

          {#if folderOpen}
            <div class="folder-menu">
              {#if libraryState.loading}
                <p class="folder-empty">{t("common.loading")}</p>
              {:else if libraryState.folders.length === 0 && !creatingFolder}
                <p class="folder-empty">{t("series.actions.noFolders")}</p>
              {/if}
              {#if libraryState.folders.length > 0}
                <div class="folder-list">
                  {#each libraryState.folders as folder}
                    {@const isIn = mangaFolders.some((f) => f.id === folder.id)}
                    <button class="folder-item" class:folder-item-on={isIn} onclick={() => toggleFolder(folder)}>
                      <Folder size={12} weight={isIn ? "fill" : "light"} />
                      {isIn ? "✓ " : ""}{folder.name}
                    </button>
                  {/each}
                </div>
              {/if}
              <div class="folder-divider"></div>
              {#if creatingFolder}
                <div class="folder-create-row">
                  <input
                    class="folder-input"
                    placeholder={t("series.actions.folderNamePlaceholder")}
                    bind:value={newFolderName}
                    onkeydown={(e) => {
                      if (e.key === "Enter")  handleFolderCreate();
                      if (e.key === "Escape") { creatingFolder = false; newFolderName = ""; }
                    }}
                    use:focusAction
                  />
                  <button class="folder-ok" onclick={handleFolderCreate} disabled={!newFolderName.trim()}>
                    {t("common.add")}
                  </button>
                </div>
              {:else}
                <button class="folder-new" onclick={() => creatingFolder = true}>{t("series.actions.newFolder")}</button>
              {/if}
            </div>
          {/if}
        </div>

        <button
          class="action-btn"
          class:active={linkedIds.length > 0}
          onclick={openLinkPicker}
        >
          <span class="action-icon">
            <LinkSimpleHorizontalBreak size={13} weight={linkedIds.length > 0 ? "fill" : "light"} />
          </span>
          <span class="action-label">
            {linkedIds.length > 0 ? t("series.header.seriesLinkCount", { count: linkedIds.length }) : t("series.header.seriesLink")}
          </span>
        </button>

        <button
          class="action-btn"
          class:active={hasCoverOverride}
          onclick={openCoverPicker}
        >
          <span class="action-icon">
            <Image size={13} weight={hasCoverOverride ? "fill" : "light"} />
          </span>
          <span class="action-label">{t("series.header.coverImage")}</span>
        </button>
      </div>
    </div>

    <div class="content">
      <div class="content-header">
        <div class="title-block">
          <h2 class="title">{displayManga?.title}</h2>
          {#if loadingDetail}
            <div class="sk-byline"></div>
          {:else if displayManga?.author || displayManga?.artist}
            <p class="byline">
              {[displayManga?.author, displayManga?.artist]
                .filter(Boolean)
                .filter((v, i, a) => a.indexOf(v) === i)
                .join(" · ")}
            </p>
          {/if}
        </div>
        <button class="close-btn" onclick={close}><X size={15} weight="light" /></button>
      </div>

      <div class="content-body">
        {#if fetchError}
          <div class="error-banner">{t(fetchError)}</div>
        {/if}

        {#if loadingDetail}
          <div class="sk-row">
            <div class="sk-badge"></div>
            <div class="sk-badge" style="width:72px"></div>
          </div>
        {:else}
          <div class="badges">
            {#if statusLabel}
              <span class="badge" class:badge-green={displayManga?.status === "ONGOING"}>{statusLabel}</span>
            {/if}
            {#if displayManga?.sourceName || displayManga?.source}
              <span class="badge badge-src">
                {#if displayManga?.source?.iconUrl}
                  <ExtensionIcon src={displayManga.source.iconUrl} alt="" size={11} class="badge-src-icon" />
                {/if}
                {displayManga?.sourceName ?? displayManga?.source?.displayName}
              </span>
            {/if}
            {#if inLibrary}
              <span class="badge badge-accent">{t("series.header.inLibrary")}</span>
            {/if}
            {#if !loadingChapters && unreadCount > 0}
              <span class="badge badge-unread">{t("shared.preview.unreadCount", { count: unreadCount })}</span>
            {/if}
            {#if !loadingChapters && bookmarkCount > 0}
              <span class="badge">{t("shared.preview.bookmarkedCount", { count: bookmarkCount })}</span>
            {/if}
          </div>
        {/if}

        <div class="chapter-box">
          {#if loadingChapters}
            <div class="chapter-loading">
              <CircleNotch size={13} weight="light" class="anim-spin" style="color:var(--text-faint)" />
              <span class="chapter-loading-label">{t(isAnime ? "shared.preview.loadingEpisodes" : "shared.preview.loadingChapters")}</span>
            </div>
          {:else if totalCount > 0}
            <div class="chapter-meta">
              <span class="chapter-label">
                {t(isAnime ? "shared.preview.episodeCount" : "shared.preview.chapterCount", { count: totalCount })}
                {readCount > 0 ? ` · ${t(isAnime ? "shared.preview.watchedCount" : "shared.preview.readCount", { count: readCount })}` : ""}
                {unreadCount > 0 && readCount > 0 ? ` · ${t("shared.preview.leftCount", { count: unreadCount })}` : ""}
                {downloadedCount > 0 ? ` · ${t("shared.preview.downloadedShort", { count: downloadedCount })}` : ""}
              </span>
              {#if unreadCount > 0}
                <button class="dl-all-btn" onclick={downloadAll} disabled={queueingAll}>
                  {#if queueingAll}<CircleNotch size={11} weight="light" class="anim-spin" />{/if}
                  {queueingAll ? t("shared.preview.queuing") : t("shared.preview.downloadUnread")}
                </button>
              {/if}
            </div>
            {#if readCount > 0}
              <div class="progress-track">
                <div class="progress-fill" style="transform:scaleX({((readCount / totalCount) * 100) / 100})"></div>
              </div>
            {/if}
            {#if continueChapter}
              <button class="read-btn" onclick={handleRead}>
                <Play size={12} weight="fill" />{continueLabel}
              </button>
            {/if}
          {:else if !loadingDetail && !loadingChapters}
            <span class="chapter-label" style="color:var(--text-faint)">{t(isAnime ? "shared.preview.noEpisodes" : "shared.preview.noChapters")}</span>
          {/if}
        </div>

        {#if loadingDetail}
          <div class="sk-desc">
            <div class="sk-line" style="width:100%"></div>
            <div class="sk-line" style="width:88%"></div>
            <div class="sk-line" style="width:70%"></div>
          </div>
        {:else if displayManga?.description}
          <div class="desc-block">
            <div class="desc md" class:desc-open={descExpanded} use:externalLinks>{@html renderMarkdown(displayManga.description)}</div>
            {#if displayManga.description.length > 220}
              <button class="desc-toggle" onclick={() => descExpanded = !descExpanded}>
                {descExpanded ? t("series.header.showLess") : t("shared.preview.showMore")}
                <CaretDown
                  size={10}
                  weight="light"
                  style="transform:{descExpanded ? 'rotate(180deg)' : 'none'};transition:transform 0.15s ease"
                />
              </button>
            {/if}
          </div>
        {/if}

        {#if !loadingDetail && displayManga?.tags?.length}
          <div class="genres">
            {#each displayManga.tags as g}
              <button
                class="genre-tag"
                onclick={() => { close(); goto(`/browse?genre=${encodeURIComponent(g)}`); }}
              >{g}</button>
            {/each}
          </div>
        {/if}

        {#if !loadingDetail}
          <div class="meta-table">
            <div class="meta-grid">
              <div class="meta-col">
                <div class="meta-row">
                  <span class="meta-key">{t("series.tracker.status")}</span>
                  <span class="meta-val">{statusLabel ?? t("shared.preview.notAvailable")}</span>
                </div>
                <div class="meta-row">
                  <span class="meta-key">{t("shared.preview.source")}</span>
                  <span class="meta-val">{displayManga?.sourceName ?? displayManga?.source?.displayName ?? t("shared.preview.unknownSource")}</span>
                </div>
                <div class="meta-row">
                  <span class="meta-key">{t("shared.preview.link")}</span>
                  {#if httpUrl(displayManga?.realUrl)}
                    <a href={httpUrl(displayManga?.realUrl)} target="_blank" rel="noreferrer" class="meta-link">
                      {t("common.open")} <ArrowSquareOut size={11} weight="light" />
                    </a>
                  {:else}
                    <span class="meta-val">{t("shared.preview.notAvailable")}</span>
                  {/if}
                </div>
              </div>
              <div class="meta-col">
                <div class="meta-row">
                  <span class="meta-key">{t("shared.preview.author")}</span>
                  <span class="meta-val">{displayManga?.author ?? t("shared.preview.notAvailable")}</span>
                </div>
                <div class="meta-row">
                  <span class="meta-key">{t("shared.preview.artist")}</span>
                  <span class="meta-val">
                    {displayManga?.artist && displayManga.artist !== displayManga.author
                      ? displayManga.artist
                      : (displayManga?.author ?? t("shared.preview.notAvailable"))}
                  </span>
                </div>
                <div class="meta-row">
                  <span class="meta-key">{t("shared.preview.scanlator")}</span>
                  <span class="meta-val">
                    {!loadingChapters && scanlators.length > 0 ? scanlators[0] : t("shared.preview.notAvailable")}
                  </span>
                </div>
              </div>
            </div>
          </div>
        {/if}
      </div>
    </div>

  </div>
</div>
{/if}

{#if linkPickerOpen && seriesState.previewManga}
  <SeriesLinkPanel
    manga={displayManga ?? seriesState.previewManga}
    allManga={libraryState.items}
    onClose={() => { linkPickerOpen = false; }}
  />
{/if}

{#if coverPickerOpen && seriesState.previewManga}
  <CoverPickerPanel
    manga={displayManga ?? seriesState.previewManga}
    allManga={libraryState.items}
    onApplied={() => { if (mangaId) cache.clear(CACHE_KEYS.MANGA(mangaId)); void loadLibrary(true); }}
    onClose={() => { coverPickerOpen = false; }}
  />
{/if}

<style>
  .backdrop {
    position: fixed; inset: 0;
    z-index: var(--z-modal);
    display: flex; align-items: center; justify-content: center;
    animation: fadeIn 0.12s ease both;
  }
  .modal {
    width: min(800px, calc(100vw - 48px));
    height: min(560px, calc(100vh - 80px));
    display: flex;
    flex-direction: row;
    background: var(--bg-surface);
    border: 1px solid var(--border-base);
    border-radius: var(--radius-xl);
    overflow: hidden;
    box-shadow: 0 0 0 1px var(--border-dim), 0 24px 64px rgba(0,0,0,0.6);
    animation: scaleIn 0.16s ease both;
  }

  .cover-col {
    width: 190px; flex-shrink: 0;
    background: var(--bg-raised);
    border-right: 1px solid var(--border-dim);
    display: flex; flex-direction: column;
    padding: var(--sp-5) var(--sp-4) var(--sp-4);
    gap: var(--sp-3);
    overflow: hidden;
  }
  .cover-wrap { position: relative; width: 100%; aspect-ratio: 2/3; }
  :where(.cover-wrap) :global(.cover) {
    width: 100%; aspect-ratio: 2/3;
    object-fit: cover;
    border-radius: var(--radius-md);
    border: 1px solid var(--border-dim);
    display: block;
  }
  .cover-spinner {
    position: absolute; inset: 0;
    display: flex; align-items: center; justify-content: center;
    background: rgba(0,0,0,0.35);
    border-radius: var(--radius-md);
    color: var(--text-faint);
  }
  .cover-actions { display: flex; flex-direction: column; gap: var(--sp-2); }

  .action-btn {
    display: flex; align-items: center; gap: var(--sp-2);
    width: 100%; padding: 7px var(--sp-3);
    border-radius: var(--radius-md);
    font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide);
    border: 1px solid var(--border-strong); background: none; color: var(--text-muted);
    cursor: pointer; text-align: left;
    transition: color var(--t-base), border-color var(--t-base), background var(--t-base);
  }
  .action-btn:hover:not(:disabled) { color: var(--accent-fg); border-color: var(--accent); background: var(--accent-muted); }
  .action-btn:disabled             { opacity: 0.4; cursor: default; }
  .action-btn.active               { background: var(--accent-muted); border-color: var(--accent-dim); color: var(--accent-fg); }
  .action-icon  { display: flex; align-items: center; justify-content: center; width: 16px; flex-shrink: 0; }
  .action-label { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }

  .folder-wrap { position: relative; width: 100%; }
  .folder-menu {
    position: absolute; top: calc(100% + 4px); left: 0; right: 0;
    background: var(--bg-raised);
    border: 1px solid var(--border-base); border-radius: var(--radius-md);
    padding: var(--sp-1);
    display: flex; flex-direction: column; gap: 1px;
    box-shadow: 0 8px 24px rgba(0,0,0,0.5);
    z-index: 10;
    animation: scaleIn 0.1s ease both;
    transform-origin: top center;
  }
  .folder-empty { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); padding: var(--sp-2) var(--sp-3); }
  .folder-list {
    display: flex; flex-direction: column; gap: 1px;
    max-height: 220px; overflow-y: auto;
    scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent;
  }
  .folder-item {
    display: flex; align-items: center; gap: var(--sp-2);
    padding: 6px var(--sp-3); border-radius: var(--radius-sm);
    font-family: var(--font-ui); font-size: var(--text-xs);
    color: var(--text-muted); background: none; border: none;
    cursor: pointer; text-align: left;
    transition: background var(--t-fast), color var(--t-fast);
  }
  .folder-item:hover          { background: var(--bg-overlay); color: var(--text-primary); }
  .folder-item.folder-item-on { color: var(--accent-fg); }
  .folder-divider     { height: 1px; background: var(--border-dim); margin: var(--sp-1) 0; }
  .folder-create-row  { display: flex; gap: var(--sp-1); padding: var(--sp-1); }
  .folder-input {
    flex: 1; min-width: 0;
    background: var(--bg-overlay);
    border: 1px solid var(--border-strong); border-radius: var(--radius-sm);
    padding: 4px 8px; color: var(--text-secondary);
    font-family: var(--font-ui); font-size: var(--text-xs);
    outline: none;
  }
  .folder-input:focus { border-color: var(--border-focus); }
  .folder-ok {
    font-family: var(--font-ui); font-size: var(--text-xs);
    padding: 4px 8px; border-radius: var(--radius-sm);
    border: 1px solid var(--border-strong); background: none; color: var(--text-muted);
    cursor: pointer; flex-shrink: 0;
    transition: color var(--t-base);
  }
  .folder-ok:disabled             { opacity: 0.4; cursor: default; }
  .folder-ok:not(:disabled):hover { color: var(--accent-fg); border-color: var(--accent); }
  .folder-new {
    padding: 6px var(--sp-3); border-radius: var(--radius-sm);
    font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint);
    background: none; border: none; cursor: pointer; text-align: left; width: 100%;
    transition: color var(--t-fast);
  }
  .folder-new:hover { color: var(--accent-fg); }

  .content {
    flex: 1; min-width: 0;
    display: flex; flex-direction: column;
    overflow: hidden;
  }
  .content-header {
    display: flex; align-items: flex-start; justify-content: space-between;
    gap: var(--sp-4); padding: var(--sp-5) var(--sp-6) var(--sp-4);
    border-bottom: 1px solid var(--border-dim);
    flex-shrink: 0;
  }
  .title-block { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: var(--sp-1); }
  .title   { font-size: var(--text-lg); font-weight: var(--weight-medium); color: var(--text-primary); letter-spacing: var(--tracking-tight); line-height: var(--leading-tight); }
  .byline  { font-size: var(--text-sm); color: var(--text-muted); line-height: var(--leading-snug); }
  .sk-byline { height: 14px; width: 55%; background: var(--bg-overlay); border-radius: var(--radius-sm); animation: pulse 1.4s ease infinite; }
  .close-btn {
    display: flex; align-items: center; justify-content: center;
    width: 28px; height: 28px; flex-shrink: 0;
    border-radius: var(--radius-sm); color: var(--text-faint);
    background: none; border: none; cursor: pointer;
    transition: color var(--t-base), background var(--t-base);
  }
  .close-btn:hover { color: var(--text-muted); background: var(--bg-raised); }

  .content-body {
    flex: 1; min-height: 0;
    overflow-y: auto;
    padding: var(--sp-5) var(--sp-6);
    display: flex; flex-direction: column; gap: var(--sp-4);
    scrollbar-width: none;
  }
  .content-body::-webkit-scrollbar { display: none; }

  .error-banner {
    font-family: var(--font-ui); font-size: var(--text-xs);
    color: #f59e0b; background: rgba(245,158,11,0.1);
    border: 1px solid rgba(245,158,11,0.25); border-radius: var(--radius-sm);
    padding: 6px var(--sp-3);
  }
  .sk-row   { display: flex; gap: var(--sp-2); align-items: center; }
  .sk-badge { height: 20px; width: 54px; background: var(--bg-overlay); border-radius: var(--radius-sm); animation: pulse 1.4s ease infinite; }
  .sk-desc  { display: flex; flex-direction: column; gap: 8px; padding: var(--sp-2) 0; }
  .sk-line  { height: 13px; background: var(--bg-overlay); border-radius: var(--radius-sm); animation: pulse 1.4s ease infinite; }

  .badges { display: flex; flex-wrap: wrap; gap: var(--sp-2); }
  .badge  {
    font-family: var(--font-ui); font-size: var(--text-2xs);
    letter-spacing: var(--tracking-wide); text-transform: uppercase;
    padding: 3px 8px; border-radius: var(--radius-sm);
    border: 1px solid var(--border-dim); background: var(--bg-raised); color: var(--text-faint);
  }
  .badge-src { display: inline-flex; align-items: center; gap: 4px; text-transform: none; letter-spacing: var(--tracking-normal); }
  :where(.badge-src) :global(.badge-src-icon) { width: 11px; height: 11px; border-radius: 2px; object-fit: contain; }
  .badge-green  { background: rgba(34,197,94,0.12);  border-color: rgba(34,197,94,0.3);  color: #22c55e; }
  .badge-accent { background: var(--accent-muted);   border-color: var(--accent-dim);    color: var(--accent-fg); }
  .badge-unread { background: rgba(245,158,11,0.12); border-color: rgba(245,158,11,0.3); color: #f59e0b; }

  .chapter-box           { display: flex; flex-direction: column; gap: var(--sp-3); padding: var(--sp-4); background: var(--bg-raised); border: 1px solid var(--border-dim); border-radius: var(--radius-md); }
  .chapter-loading       { display: flex; align-items: center; gap: var(--sp-2); }
  .chapter-loading-label { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }
  .chapter-meta          { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-3); }
  .chapter-label         { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-muted); letter-spacing: var(--tracking-wide); }
  .dl-all-btn {
    display: flex; align-items: center; gap: var(--sp-1); flex-shrink: 0;
    font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide);
    padding: 3px 10px; border-radius: var(--radius-sm);
    border: 1px solid var(--border-dim); background: none; color: var(--text-faint);
    cursor: pointer;
    transition: color var(--t-base), border-color var(--t-base);
  }
  .dl-all-btn:hover:not(:disabled) { color: var(--text-muted); border-color: var(--border-strong); }
  .dl-all-btn:disabled             { opacity: 0.5; cursor: default; }
  .progress-track { height: 3px; background: var(--bg-overlay); border-radius: var(--radius-full); overflow: hidden; }
  .progress-fill  { height: 100%; background: var(--accent); border-radius: var(--radius-full); transform-origin: left center; transition: transform 0.3s ease; }
  .read-btn {
    display: flex; align-items: center; gap: var(--sp-2); align-self: flex-start;
    padding: 8px var(--sp-4); border-radius: var(--radius-md);
    font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide);
    background: var(--accent-muted); border: 1px solid var(--accent-dim); color: var(--accent-fg);
    cursor: pointer;
    transition: filter var(--t-base);
  }
  .read-btn:hover { filter: brightness(1.1); }

  .desc-block { display: flex; flex-direction: column; gap: var(--sp-2); border-top: 1px solid var(--border-dim); padding-top: var(--sp-3); }
  .desc       { font-size: var(--text-sm); color: var(--text-muted); line-height: var(--leading-base); display: -webkit-box; -webkit-line-clamp: 5; line-clamp: 5; -webkit-box-orient: vertical; overflow: hidden; }
  .desc.desc-open { display: block; -webkit-line-clamp: unset; line-clamp: unset; overflow: visible; }
  .desc-toggle {
    display: flex; align-items: center; gap: var(--sp-1); align-self: flex-start;
    font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint);
    background: none; border: none; cursor: pointer; padding: 0;
    transition: color var(--t-base);
  }
  .desc-toggle:hover { color: var(--accent-fg); }

  .genres    { display: flex; flex-wrap: wrap; gap: var(--sp-1); }
  .genre-tag {
    font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide);
    padding: 3px 8px; border-radius: var(--radius-sm);
    border: 1px solid var(--border-dim); background: var(--bg-raised); color: var(--text-faint);
    cursor: pointer;
    transition: color var(--t-base), border-color var(--t-base), background var(--t-base);
  }
  .genre-tag:hover { color: var(--accent-fg); border-color: var(--accent-dim); background: var(--accent-muted); }

  .meta-table { display: flex; flex-direction: column; gap: 1px; border-top: 1px solid var(--border-dim); padding-top: var(--sp-3); }
  .meta-grid  { display: grid; grid-template-columns: 1fr 1fr; gap: 0 var(--sp-4); }
  .meta-col   { display: flex; flex-direction: column; }
  .meta-row   { display: flex; align-items: baseline; gap: var(--sp-3); padding: 5px 0; }
  .meta-key   { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); text-transform: uppercase; min-width: 56px; flex-shrink: 0; }
  .meta-val   { font-size: var(--text-sm); color: var(--text-secondary); line-height: var(--leading-snug); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .meta-link  { display: inline-flex; align-items: center; gap: 4px; font-size: var(--text-sm); color: var(--accent-fg); text-decoration: none; transition: opacity var(--t-base); }
  .meta-link:hover { opacity: 0.75; }

  @keyframes pulse     { 0%, 100% { opacity: 0.4 } 50% { opacity: 0.8 } }
  @keyframes fadeIn    { from { opacity: 0 }                         to { opacity: 1 }              }
  @keyframes scaleIn   { from { opacity: 0; transform: scale(0.97) } to { opacity: 1; transform: scale(1) } }
</style>
