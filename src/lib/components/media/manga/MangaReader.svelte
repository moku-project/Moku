<script lang="ts">
  import { onMount, untrack, tick }        from "svelte";
  import { readerState, PAGE_STYLES, TRANSITIONS, ZOOM_MIN } from "#lib/state/mangaReader.svelte.ts";
  import type { PageStyle }                              from "#lib/state/mangaReader.svelte.ts";
  import { settingsState, updateSettings } from "#lib/state/settings.svelte.ts";
  import { app, appState }                 from "#lib/state/app.svelte.ts";
  import { DEFAULT_KEYBINDS }              from "#lib/core/keybinds/defaultBinds.ts";
  import { fetchPages, resolveUrl, preloadImage, measureAspect, measureNear, getCachedAspect, buildPageGroups } from "#lib/components/media/manga/lib/pageLoader.ts";
  import { cancelMeasureQueue }    from "#lib/core/cache/pageCache.ts";
  import { createReaderKeyHandlers }                         from "#lib/components/media/manga/lib/readerKeybinds.ts";
  import { getTapZoneAction }                                 from "#lib/components/media/manga/lib/tapZones.ts";
  import { markChapterRead, getMangaPrefs, toggleBookmark }  from "#lib/components/media/manga/lib/chapterActions.ts";
  import { goForward, goBack, jumpToPage }                   from "#lib/components/media/manga/lib/navigation.ts";
  import { clampZoom, captureZoomAnchor, restoreZoomAnchor } from "#lib/components/media/manga/lib/zoomHelpers.ts";
  import { clampInspectPan, queryInspectImage } from "#lib/components/media/manga/lib/inspectGestures.ts";
  import { loadChapter, scheduleResumeDismiss, teardownReader, getNextPrefetchUrls } from "#lib/components/media/manga/lib/chapterLoader.ts";
  import { historyState }                                    from "#lib/state/history.svelte.ts";
  import { setPreviewManga, seriesState, seriesKey, seriesAliases } from "#lib/state/series.svelte.ts";
  import { tsunagu }                                         from "#lib/server-adapters/tsunagu/index.ts";
  import { baseUrl }                                         from "#lib/server-adapters/tsunagu/gql.ts";
  import { setReading }                                      from "#lib/core/discord.ts";
  import { cancelQueuedFetches, preloadBlobUrls } from "#lib/core/cache/imageCache.ts";
  import type { ReaderSettings }                             from "#lib/state/mangaReader.svelte.ts";
  import ReaderControls                                      from "#lib/components/media/manga/ReaderControls.svelte";
  import PageView                                            from "#lib/components/media/manga/PageView.svelte";
  import ReaderProgressBar                                   from "#lib/components/media/manga/ReaderProgressBar.svelte";
  import ReaderOverlay                                       from "#lib/components/media/manga/ReaderOverlay.svelte";
  import ReaderPresetPanel                                   from "#lib/components/media/manga/ReaderPresetPanel.svelte";

  const useBlob = false;

  const effectiveReaderSettings = $derived.by(() => {
    const mangaId  = readerState.activeManga?.id;
    const override = mangaId != null ? (settingsState.settings.mangaReaderSettings ?? {})[mangaId] : undefined;
    const merged = override ? { ...settingsState.settings, ...override } : settingsState.settings;
    const tapZoneLayout = override?.tapZoneLayout
      ?? (typeof override?.tapZones === "boolean"
        ? (override.tapZones ? "default" : "disabled")
        : (settingsState.settings.tapZoneLayout ?? (settingsState.settings.tapZones === false ? "disabled" : "default")));
    return {
      ...merged,
      tapZoneLayout,
      tapZoneInvert: override?.tapZoneInvert ?? settingsState.settings.tapZoneInvert ?? "none",
    };
  });

  const rtl            = $derived(effectiveReaderSettings.readingDirection === "rtl");
  const fit            = $derived((effectiveReaderSettings.fitMode ?? "width") as ReaderSettings["fitMode"]);
  const rawStyle       = $derived((effectiveReaderSettings.pageStyle ?? "auto") as typeof PAGE_STYLES[number]);
  const zoomMin        = $derived(effectiveReaderSettings.readerZoomMinFit ? 1 : ZOOM_MIN);
  const wideContainer  = $derived(readerState.containerWidth > 0 && readerState.containerHeight > 0 && readerState.containerWidth / readerState.containerHeight > 1.25);
  let layoutAspectRevision = $state(0);
  const autoDoubleFits = $derived.by(() => {
    void layoutAspectRevision;
    if (!readerState.containerWidth || !readerState.containerHeight || !readerState.pageUrls.length) return false;
    const firstPage = effectiveReaderSettings.offsetDoubleSpreads ? 1 : 0;
    const urls = readerState.pageUrls.slice(firstPage, firstPage + 2);
    const spreadAspect = urls.reduce((sum, url) => sum + (getCachedAspect(url) ?? 2 / 3), 0);
    if (!spreadAspect) return false;
    if (fit === "screen") return true;
    return readerState.containerWidth / spreadAspect <= readerState.containerHeight;
  });
  const style          = $derived(
    rawStyle === "auto"
      ? !wideContainer ? "longstrip" : autoDoubleFits ? "double" : "single"
      : rawStyle === "strip" ? "longstrip"
      : effectiveReaderSettings.doublePage ? "double" : "single"
  );
  const transition     = $derived((effectiveReaderSettings.transition ?? "none") as typeof TRANSITIONS[number]);
  const zoom           = $derived(clampZoom(effectiveReaderSettings.readerZoom ?? 1.0, zoomMin));
  const markOnNext     = $derived(settingsState.settings.markReadOnNext ?? true);
  const tapToToggleBar = $derived(settingsState.settings.tapToToggleBar ?? false);
  const barPosition    = $derived((settingsState.settings.barPosition ?? "top") as "top" | "left" | "right");
  const isVerticalBar  = $derived(barPosition === "left" || barPosition === "right");
  const lastPage       = $derived(readerState.pageUrls.length);
  const effectiveWidth = $derived(readerState.containerWidth > 0 ? Math.round(readerState.containerWidth) : undefined);
  const effectiveHeight = $derived(readerState.containerHeight > 0 ? Math.round(readerState.containerHeight) : undefined);
  const zoomPct        = $derived(Math.round(zoom * 100));
  const pinchZoomEnabled = $derived(settingsState.settings.pinchZoom ?? false);
  const containerized  = $derived(settingsState.settings.readerContainerized ?? false);

  let visibleChapterId = $state<string | null>(null);

  const displayChapter = $derived(
    style === "longstrip" && visibleChapterId
      ? (readerState.activeChapterList.find(c => c.id === visibleChapterId) ?? readerState.activeChapter)
      : readerState.activeChapter
  );

  const currentBookmark = $derived(
    readerState.activeManga
      ? seriesState.findBookmark(seriesAliases(readerState.activeManga))
      : undefined
  );
  const currentGroup = $derived.by(() => {
    const group = style === "double" && readerState.pageGroups.length
      ? (readerState.pageGroups.find(g => g.includes(readerState.pageNumber)) ?? [readerState.pageNumber])
      : [readerState.pageNumber];
    return rtl ? [...group].reverse() : group;
  });

  const isBookmarked = $derived(
    !!currentBookmark &&
    currentBookmark.chapterId === displayChapter?.id &&
    (style === "double"
      ? currentGroup.includes(currentBookmark.pageNumber)
      : currentBookmark.pageNumber === readerState.pageNumber)
  );


  const showResumeBanner = $derived(
    readerState.resumeVisible && readerState.resumePage > 1 &&
    readerState.pageNumber === readerState.resumePage &&
    readerState.uiVisible
  );

  const adjacent = $derived.by(() => {
    const ref = displayChapter ?? readerState.activeChapter;
    if (!ref || !readerState.activeChapterList.length) return { prev: null, next: null, remaining: [] };
    const idx = readerState.activeChapterList.findIndex(c => c.id === ref.id);
    if (idx === -1) return { prev: null, next: null, remaining: [] };
    return {
      prev:      idx > 0                                        ? readerState.activeChapterList[idx - 1] : null,
      next:      idx < readerState.activeChapterList.length - 1 ? readerState.activeChapterList[idx + 1] : null,
      remaining: readerState.activeChapterList.slice(idx + 1),
    };
  });

  const visibleChunkLastPage = $derived.by(() => {
    if (style !== "longstrip") return lastPage;
    const chunks = pageViewRef?.getStripChunks() ?? [];
    const chId   = visibleChapterId ?? readerState.activeChapter?.id;
    return chunks.find(c => c.chapterId === chId)?.urls.length ?? lastPage;
  });

  const imgCls = $derived([
    "img",
    fit === "width"    && "fit-width",
    fit === "height"   && "fit-height",
    fit === "screen"   && "fit-screen",
    fit === "original" && "fit-original",
    effectiveReaderSettings.optimizeContrast && "optimize-contrast",
  ].filter(Boolean).join(" "));

  const sliderPage = $derived.by(() => {
    if (style === "double" && readerState.pageGroups.length)
      return readerState.pageGroups.findIndex(g => g.includes(readerState.pageNumber)) + 1;
    return readerState.pageNumber;
  });

  const sliderMax = $derived.by(() => {
    if (style === "double" && readerState.pageGroups.length) return readerState.pageGroups.length;
    if (style === "longstrip") return visibleChunkLastPage || 1;
    return lastPage || 1;
  });

  const perMangaEnabled = $derived(
    readerState.activeManga?.id != null &&
    !!(settingsState.settings.mangaReaderSettings ?? {})[readerState.activeManga.id]
  );

  let containerEl: HTMLDivElement | null = null;
  let pageViewRef: PageView;
  let zoomAnchor = { el: null as HTMLElement | null, ratioX: 0.5, ratioY: 0.5, viewportX: 0, viewportY: 0 };
  let hideTimer: ReturnType<typeof setTimeout> | null = null;
  let markedRead         = new Set<string>();
  let appending          = false;
  let abortCtrl          = { current: null as AbortController | null };
  let hasNavigated       = false;
  let startPosRef        = { current: "first" as "first" | "last" | "boundaryForward" | "boundaryBack" | "exact", exactPage: 1 };
  let tickTimer:     ReturnType<typeof setTimeout> | null = null;
  let progressTimer: ReturnType<typeof setTimeout> | null = null;

  $effect(() => {
    if (rawStyle !== "auto" || !wideContainer || !readerState.pageUrls.length) return;
    const firstPage = effectiveReaderSettings.offsetDoubleSpreads ? 1 : 0;
    const urls = readerState.pageUrls.slice(firstPage, firstPage + 2);
    let active = true;
    void Promise.all(urls.map(url => measureAspect(url, useBlob, 999, "spread"))).then(() => {
      if (active) layoutAspectRevision++;
    });
    return () => { active = false; };
  });

  function maybeMarkCurrentRead() {
    const ch = displayChapter ?? readerState.activeChapter;
    if (ch && markOnNext) markChapterRead(ch.id, markedRead);
  }

  function showUi() {
    readerState.uiVisible = true;
    if (hideTimer) clearTimeout(hideTimer);
    if (!tapToToggleBar) {
      hideTimer = setTimeout(() => {
        if (!readerState.holdUi) readerState.uiVisible = false;
      }, 3000);
    }
  }

  function toggleUiVisibility() {
    if (readerState.uiVisible) {
      if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
      readerState.uiVisible = false;
    } else {
      readerState.uiVisible = true;
    }
  }

  function handleTap(e: MouseEvent) {
    if (!containerEl) return;
    const rect = containerEl.getBoundingClientRect();
    if (rect.width <= 0) return;
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    const action = getTapZoneAction(
      effectiveReaderSettings.tapZoneLayout ?? "default",
      effectiveReaderSettings.tapZoneInvert ?? "none",
      x,
      y,
      rtl,
    );
    if (action === "previous") goPrev();
    else if (action === "next") goNext();
    else if (action === "menu" && !tapToToggleBar) toggleUiVisibility();
  }

  let verticalScrollRaf: number | null = null;
  let verticalScrollDirection: -1 | 1 | null = null;
  let verticalScrollLastFrame = 0;

  function stopVerticalScroll() {
    if (verticalScrollRaf !== null) cancelAnimationFrame(verticalScrollRaf);
    verticalScrollRaf = null;
    verticalScrollLastFrame = 0;
    if (verticalScrollDirection !== null) pageViewRef.endManualScroll();
    verticalScrollDirection = null;
  }

  function startVerticalScroll(direction: -1 | 1, repeat: boolean) {
    if (style !== "longstrip") {
      moveVertical(direction, false);
      return;
    }
    if (repeat || !containerEl || verticalScrollDirection === direction) return;

    stopVerticalScroll();
    verticalScrollDirection = direction;
    pageViewRef.beginManualScroll();
    const tickScroll = (time: number) => {
      if (verticalScrollDirection !== direction || style !== "longstrip" || !containerEl) {
        stopVerticalScroll();
        return;
      }
      if (verticalScrollLastFrame !== 0) {
        const speed = Math.max(160, containerEl.clientHeight * 0.75);
        containerEl.scrollTop += direction * speed * (time - verticalScrollLastFrame) / 1000;
      }
      verticalScrollLastFrame = time;
      verticalScrollRaf = requestAnimationFrame(tickScroll);
    };
    verticalScrollRaf = requestAnimationFrame(tickScroll);
  }

  function moveVertical(direction: -1 | 1, byPage: boolean) {
    if (style !== "longstrip") {
      if (direction < 0) goPrev(); else goNext();
      return;
    }

    if (!containerEl) return;
    pageViewRef.pauseAutoScroll();
    const distance = Math.max(40, containerEl.clientHeight * (byPage ? 0.85 : 0.12));
    containerEl.scrollBy({ top: direction * distance, behavior: "smooth" });
  }

  function handleWheel(e: WheelEvent) {
    if (!e.ctrlKey) return;
    e.preventDefault();
    setReaderZoom(zoom + (e.deltaY < 0 ? 0.05 : -0.05), e.clientX, e.clientY);
  }

  function setReaderZoom(value: number, clientX?: number, clientY?: number) {
    const next = clampZoom(value, zoomMin);
    if (next === zoom) return;
    if (style === "longstrip") {
      captureZoomAnchor(containerEl, style, zoomAnchor, clientX, clientY);
      applySettings({ readerZoom: next });
      restoreZoomAnchor(containerEl, zoomAnchor);
      return;
    }

    const container = containerEl;
    const target = queryInspectImage(container);
    if (container && target && zoom > 0) {
      const rect = target.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      const centerX = rect.left + rect.width / 2 - readerState.inspectPanX;
      const centerY = rect.top + rect.height / 2 - readerState.inspectPanY;
      const anchorX = clientX ?? containerRect.left + container.clientWidth / 2;
      const anchorY = clientY ?? containerRect.top + container.clientHeight / 2;
      const relativeX = anchorX - centerX;
      const relativeY = anchorY - centerY;
      const ratio = next / zoom;
      const [panX, panY] = clampInspectPan(
        target,
        container,
        next,
        relativeX + (readerState.inspectPanX - relativeX) * ratio,
        relativeY + (readerState.inspectPanY - relativeY) * ratio,
      );
      readerState.inspectPanX = panX;
      readerState.inspectPanY = panY;
    }
    if (next <= 1) readerState.resetInspect();
    applySettings({ readerZoom: next });
  }

  const startAtLast          = () => { startPosRef.current = "last"; };
  const startBoundaryForward = () => { startPosRef.current = "boundaryForward"; };
  const startBoundaryBack    = () => { startPosRef.current = "boundaryBack"; };

  function crossBoundary(dir: 1 | -1, targetPage: number) {
    const ch = dir === 1 ? adjacent.next : adjacent.prev;
    if (!ch) return;
    startPosRef.current   = "exact";
    startPosRef.exactPage = targetPage;
    readerState.openReader(ch, readerState.activeManga);
  }

  function primedJump(page: number) {
    if (useBlob && style !== "longstrip") {
      cancelQueuedFetches();
      const urls = readerState.pageUrls;
      const lo   = Math.max(0, page - 2);
      const hi   = Math.min(urls.length, page + 4);
      preloadBlobUrls(urls.slice(lo, hi), 999);
    }
    jumpToPage(
      page,
      style,
      lastPage,
      style === "longstrip" ? (idx) => pageViewRef.scrollToFlatIndex(idx) : null,
      visibleChapterId ?? readerState.activeChapter?.id ?? "",
      pageViewRef?.getStripChunks() ?? [],
    );
  }

  // Progress-bar slots are group indices in "double" style, but jumpToPage expects a
  // real page number to resolve the group from — convert before jumping.
  function jumpSlot(slot: number) {
    const page = style === "double" && readerState.pageGroups[slot - 1]
      ? readerState.pageGroups[slot - 1][0]
      : slot;
    primedJump(page);
  }

  const playPeel = (dir: 1 | -1) => pageViewRef?.playPeel(dir) ?? Promise.resolve(false);

  const goNext = $derived(rtl
    ? () => goBack(style, transition, adjacent, startAtLast, startBoundaryBack, playPeel)
    : () => goForward(style, transition, adjacent, lastPage, maybeMarkCurrentRead, startAtLast, startBoundaryForward, playPeel));
  const goPrev = $derived(rtl
    ? () => goForward(style, transition, adjacent, lastPage, maybeMarkCurrentRead, startAtLast, startBoundaryForward, playPeel)
    : () => goBack(style, transition, adjacent, startAtLast, startBoundaryBack, playPeel));

  function handleSwipe(forward: boolean) {
    if (forward) goNext(); else goPrev();
  }

  function retryChapter() {
    const ch = readerState.activeChapter, manga = readerState.activeManga;
    if (!ch || !manga) return;
    loadChapter(manga.id, ch.id, useBlob, abortCtrl, startPosRef, markedRead, style === "double", effectiveReaderSettings.offsetDoubleSpreads ?? false, adjacent);
  }

  function handleCloseReader() {
    readerState.closeReader();
  }

  const readerKeys = createReaderKeyHandlers({
    goNext:           () => goNext(),
    goPrev:           () => goPrev(),
    closeReader:      () => handleCloseReader(),
    goToPage:         (p) => primedJump(p),
    scrollKeyDown:    startVerticalScroll,
    stopVerticalScroll,
    moveVertical,
    lastPage:         () => lastPage,
    adjustZoom:       (d) => setReaderZoom(zoom + d),
    resetZoom:        () => setReaderZoom(1.0),
    cycleStyle:       () => { const idx = PAGE_STYLES.indexOf(rawStyle); applySettings({ pageStyle: PAGE_STYLES[(idx + 1) % PAGE_STYLES.length] as PageStyle }); },
    toggleDirection:  () => applySettings({ readingDirection: rtl ? "ltr" : "rtl" }),
    openSettings:     () => { app.setSettingsOpen(true); },
    toggleBookmark:   () => toggleBookmark(displayChapter, readerState.pageNumber),
    toggleAutoScroll: () => { if (style === "longstrip") updateSettings({ autoScroll: !(settingsState.settings.autoScroll ?? false) }); },
    chapterNext: () => {
      const ch = rtl ? adjacent.prev : adjacent.next;
      if (ch) { maybeMarkCurrentRead(); readerState.openReader(ch, readerState.activeManga); }
    },
    chapterPrev: () => {
      const ch = rtl ? adjacent.next : adjacent.prev;
      if (ch) readerState.openReader(ch, readerState.activeManga);
    },
    closePopovers: () => readerState.closeAllPopovers(),
    getKeybinds:   () => ({ ...DEFAULT_KEYBINDS, ...settingsState.settings.keybinds }),
  });

  let tapZonePreviewVisible = $state(false);
  let tapZonePreviewHovered = false;
  let tapZonePreviewTimer: ReturnType<typeof setTimeout> | null = null;
  let tapZoneHoverDelayTimer: ReturnType<typeof setTimeout> | null = null;
  let tapZonePointerInside = false;
  let tapZoneFocusInside = false;
  let previousTapZoneConfig: string | null = null;
  const TAP_ZONE_CHANGE_PREVIEW_MS = 900;
  const TAP_ZONE_HOVER_DELAY_MS = 350;
  const TAP_ZONE_HOVER_EXIT_MS = 250;

  function showTapZonePreview() {
    tapZonePreviewVisible = true;
    if (tapZonePreviewTimer) clearTimeout(tapZonePreviewTimer);
    tapZonePreviewTimer = tapZonePreviewHovered
      ? null
      : setTimeout(() => { tapZonePreviewVisible = false; tapZonePreviewTimer = null; }, TAP_ZONE_CHANGE_PREVIEW_MS);
  }

  function setTapZonePreviewHovered(source: "pointer" | "focus", hovered: boolean) {
    if (source === "pointer") tapZonePointerInside = hovered;
    else tapZoneFocusInside = hovered;

    if (tapZonePointerInside || tapZoneFocusInside) {
      if (tapZonePreviewHovered || tapZoneHoverDelayTimer) return;
      tapZoneHoverDelayTimer = setTimeout(() => {
        tapZoneHoverDelayTimer = null;
        if (!tapZonePointerInside && !tapZoneFocusInside) return;
        tapZonePreviewHovered = true;
        tapZonePreviewVisible = true;
        if (tapZonePreviewTimer) clearTimeout(tapZonePreviewTimer);
        tapZonePreviewTimer = null;
      }, TAP_ZONE_HOVER_DELAY_MS);
      return;
    }

    if (tapZoneHoverDelayTimer) clearTimeout(tapZoneHoverDelayTimer);
    tapZoneHoverDelayTimer = null;
    if (!tapZonePreviewHovered) return;
    tapZonePreviewHovered = false;
    if (tapZonePreviewTimer) clearTimeout(tapZonePreviewTimer);
    tapZonePreviewTimer = setTimeout(() => {
      tapZonePreviewVisible = false;
      tapZonePreviewTimer = null;
    }, TAP_ZONE_HOVER_EXIT_MS);
  }

  $effect(() => {
    const config = `${effectiveReaderSettings.tapZoneLayout ?? "default"}:${effectiveReaderSettings.tapZoneInvert ?? "none"}`;
    if (previousTapZoneConfig !== null && previousTapZoneConfig !== config) showTapZonePreview();
    previousTapZoneConfig = config;
  });

  function bindContainer(el: HTMLDivElement) { containerEl = el; }

  function captureCurrentReaderSettings(): ReaderSettings {
    return {
      pageStyle:           rawStyle as PageStyle,
      doublePage:          effectiveReaderSettings.doublePage ?? false,
      transition,
      fitMode:             fit,
      readingDirection:    (effectiveReaderSettings.readingDirection ?? "ltr") as ReaderSettings["readingDirection"],
      readerZoom:          zoom,
      readerZoomMinFit:    effectiveReaderSettings.readerZoomMinFit ?? false,
      tapZoneLayout:       effectiveReaderSettings.tapZoneLayout ?? "default",
      tapZoneInvert:       effectiveReaderSettings.tapZoneInvert ?? "none",
      pageGap:             effectiveReaderSettings.pageGap ?? true,
      optimizeContrast:    effectiveReaderSettings.optimizeContrast ?? false,
      offsetDoubleSpreads: effectiveReaderSettings.offsetDoubleSpreads ?? false,
    };
  }

  function applySettings(patch: Partial<ReaderSettings>) {
    const mangaId = readerState.activeManga?.id;
    if (mangaId != null && (settingsState.settings.mangaReaderSettings ?? {})[mangaId]) {
      readerState.setMangaReaderSettings(mangaId, { ...(settingsState.settings.mangaReaderSettings ?? {})[mangaId]!, ...patch });
    } else {
      updateSettings(patch);
    }
  }

  function handleTogglePerManga() {
    const mangaId = readerState.activeManga?.id;
    if (mangaId == null) return;
    if ((settingsState.settings.mangaReaderSettings ?? {})[mangaId]) {
      readerState.clearMangaReaderSettings(mangaId);
    } else {
      readerState.setMangaReaderSettings(mangaId, captureCurrentReaderSettings());
    }
  }

  function handleSavePreset(name: string) {
    readerState.saveReaderPreset(name, captureCurrentReaderSettings());
  }

  function handleApplyPreset(settings: ReaderSettings) {
    const normalized = {
      ...settings,
      tapZoneLayout: settings.tapZoneLayout ?? (settings.tapZones === false ? "disabled" : "default"),
      tapZoneInvert: settings.tapZoneInvert ?? "none",
    };
    const mangaId = readerState.activeManga?.id;
    if (mangaId != null && (settingsState.settings.mangaReaderSettings ?? {})[mangaId]) {
      readerState.setMangaReaderSettings(mangaId, normalized);
    } else {
      updateSettings(normalized);
    }
  }


  $effect(() => {
    const ch = readerState.activeChapter;
    if (ch) {
      untrack(() => {
        hasNavigated = false;
        const manga = readerState.activeManga;
        if (!manga) return;
        historyState.openSession(
          manga.id, manga.title, manga.thumbnailUrl,
          ch.id, ch.name, readerState.pageNumber,
        );
        loadChapter(manga.id, ch.id, useBlob, abortCtrl, startPosRef, markedRead, style === "double", effectiveReaderSettings.offsetDoubleSpreads ?? false, adjacent);
      });
    }
  });

  $effect(() => {
    const ch    = displayChapter;
    const manga = readerState.activeManga;
    const idle  = appState.idleSplash;
    if (ch && manga && !idle) {
      untrack(() => setReading(manga, ch).catch(() => {}));
    }
  });

  $effect(() => {
    const page   = readerState.pageNumber;
    const chId   = style === "longstrip"
      ? (visibleChapterId ?? readerState.activeChapter?.id)
      : readerState.activeChapter?.id;
    const chName = style === "longstrip"
      ? (readerState.activeChapterList.find(c => c.id === chId)?.name ?? readerState.activeChapter?.name ?? "")
      : (readerState.activeChapter?.name ?? "");

    if (!chId || !readerState.activeManga) return;

    if (tickTimer) clearTimeout(tickTimer);
    tickTimer = setTimeout(() => {
      historyState.tickSession(chId, chName, page);
      tickTimer = null;
    }, 2_000);

    return () => {
      if (tickTimer) { clearTimeout(tickTimer); tickTimer = null; }
    };
  });

  $effect(() => {
    if (style === "longstrip" && readerState.pageUrls.length && readerState.activeChapter) {
      const ch       = readerState.activeChapter;
      const urls     = readerState.pageUrls;
      const resumeTo = untrack(() => readerState.resumePage);
      visibleChapterId = ch.id;
      appending        = false;
      pageViewRef.loadStrip(ch.id, ch.name, urls, resumeTo);
    }
  });

  $effect(() => {
    const chId = visibleChapterId;
    if (!chId || style !== "longstrip") return;
    if (chId === readerState.activeChapter?.id) return;
    untrack(() => {
      readerState.resumePage    = 0;
      readerState.resumeVisible = false;
      const prefs = getMangaPrefs();
      if (prefs.downloadAhead > 0) {
        const list = readerState.activeChapterList;
        const idx  = list.findIndex(c => c.id === chId);
        if (idx >= 0) {
          const toQueue = list.slice(idx + 1, idx + 1 + prefs.downloadAhead)
            .filter(c => !c.downloaded && !c.read)
            .map(c => c.id);
          const realMediaId = readerState.activeManga?.mediaId ?? readerState.activeManga?.libraryEntryId ?? '';
          if (toQueue.length && realMediaId) tsunagu.enqueueDownloads(realMediaId, toQueue).catch(console.error);
        }
      }
    });
  });

  $effect(() => {
    if (style === "double" && readerState.pageUrls.length) {
      const snap = readerState.pageUrls;
      readerState.pageGroups = buildPageGroups(snap, effectiveReaderSettings.offsetDoubleSpreads ?? false);
      // Nearest pages first, so the spread you're on pairs up before the rest of the chapter.
      const at = Math.max(0, untrack(() => readerState.pageNumber) - 1);
      const byDistance = snap.map((url, i) => [Math.abs(i - at), url] as const).sort((a, b) => a[0] - b[0]);
      // The page list changed, so whatever the last list queued is no longer needed.
      cancelMeasureQueue("spread");
      for (const [d, url] of byDistance) void measureAspect(url, useBlob, -d, "spread");
    } else {
      readerState.pageGroups = [];
    }
  });

  // Spread measuring was queued nearest the page the chapter opened on; follow the reader as it moves.
  $effect(() => {
    if (style !== "double") return;
    const urls = readerState.pageUrls;
    const at   = readerState.pageNumber - 1;
    untrack(() => measureNear(urls, at));
  });

  $effect(() => {
    const ahead   = settingsState.settings.preloadPages ?? 3;
    const current = readerState.pageUrls[readerState.pageNumber - 1];
    const pageNum = readerState.pageNumber;
    const urls    = readerState.pageUrls;
    // Set when the next chapter's page list arrives, so a reader already on the last pages preloads into
    // it then rather than on the next page turn.
    const nextReady = readerState.boundaryNextSrc;
    if (!current) return;
    const t = setTimeout(() => {
      // The pages after this one; near the end the window runs on into the next chapter's first pages, so
      // turning into it doesn't wait on the source, as the long strip already does.
      const upcoming = urls.slice(pageNum, pageNum + ahead);
      if (upcoming.length < ahead && nextReady) {
        upcoming.push(...(getNextPrefetchUrls() ?? []).slice(0, ahead - upcoming.length));
      }
      const behind = urls[pageNum - 2];
      if (useBlob) {
        import("#lib/core/cache/imageCache.ts").then(({ getBlobUrl, preloadBlobUrls }) => {
          getBlobUrl(current, 999);
          preloadBlobUrls(upcoming, ahead);
          if (behind) preloadBlobUrls([behind], 0);
        });
      } else {
        for (const url of upcoming) preloadImage(url, useBlob);
        if (behind) preloadImage(behind, useBlob);
      }
    }, 150);
    return () => clearTimeout(t);
  });

  $effect(() => {
    if (readerState.holdUi) {
      readerState.uiVisible = true;
      if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
    } else if (!tapToToggleBar) {
      // holdUi just released (e.g. a settings popover closed) - restart the
      // hide countdown instead of leaving the bar stuck visible forever.
      showUi();
    }
  });

  $effect(() => {
    if (tapToToggleBar) {
      if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
      readerState.uiVisible = true;
    }
  });

  let pendingProgress: (() => void) | null = null;
  function flushProgress() {
    if (progressTimer) { clearTimeout(progressTimer); progressTimer = null; }
    const send = pendingProgress;
    pendingProgress = null;
    send?.();
  }

  $effect(() => {
    const ch    = displayChapter ?? readerState.activeChapter;
    const manga = readerState.activeManga;
    // Longstrip strings chapters together; count pages of the one on screen.
    const total = visibleChunkLastPage;
    if (ch && total && manga) {
      const { id: chapterId, name: chapterName } = ch;
      const { id: mediaId, title: mangaTitle, thumbnailUrl: thumb } = manga;
      const pageNum = readerState.pageNumber;
      const atLast  = pageNum === total;
      if (pageNum > 1) hasNavigated = true;
      untrack(() => {
        if (!hasNavigated) return;
        if (style === "longstrip" && visibleChapterId && chapterId !== visibleChapterId) return;
        if (settingsState.settings.autoBookmark ?? true) {
          seriesState.setBookmark(
            { mangaId: seriesKey(manga), mangaTitle, thumbnailUrl: thumb, chapterId, chapterName, pageNumber: pageNum },
            seriesAliases(manga),
          );
        }
        if (style !== "longstrip" && (settingsState.settings.autoMarkRead ?? true) && atLast) markChapterRead(chapterId, markedRead);

        if (markedRead.has(chapterId)) {
          if (progressTimer) { clearTimeout(progressTimer); progressTimer = null; }
          pendingProgress = null;
        } else if (pageNum > 1) {
          if (progressTimer) clearTimeout(progressTimer);
          pendingProgress = () => {
            tsunagu.updateReadingProgress({
              libraryEntryId: mediaId,
              chapterId,
              progress: Math.min(1, pageNum / total),
              completed: atLast,
              page: pageNum,
            }).catch(console.error);
          };
          progressTimer = setTimeout(flushProgress, 2_000);
        }
      });
    }
  });

  $effect(() => {
    function onFsChange() { readerState.isFullscreen = !!document.fullscreenElement; }
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  });

  onMount(() => {
    showUi();
    pageViewRef.focusViewer();
    window.addEventListener("keydown", readerKeys.onKeyDown);
    window.addEventListener("keyup", readerKeys.onKeyUp);
    window.addEventListener("blur", readerKeys.onBlur);
    window.addEventListener("mousemove", pageViewRef.onInspectMouseMove);
    window.addEventListener("mouseup",  pageViewRef.onInspectMouseUp);
    window.addEventListener("pointermove", pageViewRef.onPointerMove);
    window.addEventListener("pointerup",   pageViewRef.onPointerUp);

    readerState.isFullscreen = !!document.fullscreenElement;

    let roTimer: ReturnType<typeof setTimeout> | null = null;
    const ro = new ResizeObserver(entries => {
      const w = entries[0].contentRect.width;
      const h = entries[0].contentRect.height;
      if (roTimer) clearTimeout(roTimer);
      roTimer = setTimeout(() => { readerState.containerWidth = w; readerState.containerHeight = h; roTimer = null; }, 50);
    });
    if (containerEl) ro.observe(containerEl);

    return () => {
      historyState.closeSession();
      abortCtrl.current?.abort();
      if (hideTimer) clearTimeout(hideTimer);
      if (roTimer) clearTimeout(roTimer);
      if (tapZonePreviewTimer) clearTimeout(tapZonePreviewTimer);
      if (tapZoneHoverDelayTimer) clearTimeout(tapZoneHoverDelayTimer);
      stopVerticalScroll();
      flushProgress();
      window.removeEventListener("keydown", readerKeys.onKeyDown);
      window.removeEventListener("keyup", readerKeys.onKeyUp);
      window.removeEventListener("blur", readerKeys.onBlur);
      window.removeEventListener("mousemove", pageViewRef.onInspectMouseMove);
      window.removeEventListener("mouseup",  pageViewRef.onInspectMouseUp);
      window.removeEventListener("pointermove", pageViewRef.onPointerMove);
      window.removeEventListener("pointerup",   pageViewRef.onPointerUp);
      ro.disconnect();
      teardownReader();
    };
  });
</script>

<div
  class="root"
  class:containerized
  class:ui-unzoom={!containerized}
  class:bar-left={barPosition === "left"}
  class:bar-right={barPosition === "right"}
  class:pinch-active={pinchZoomEnabled}
  role="presentation"
  onmousemove={(e) => {
    if (!tapToToggleBar) {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const w = rect.width;
      const h = rect.height;
      if (barPosition === "top" && (y < 60 || h - y < 60)) showUi();
      if (barPosition === "left" && x < 60) showUi();
      if (barPosition === "right" && w - x < 60) showUi();
    }
  }}
>
  <ReaderControls
    {displayChapter} {adjacent} {visibleChunkLastPage}
    {zoom} {zoomPct} {zoomMin} {rtl}
    isFullscreen={readerState.isFullscreen}
    {isBookmarked}
    uiVisible={readerState.uiVisible}
    {barPosition}
    progressBar={isVerticalBar ? progressBarSnippet : undefined}
    onSetZoom={setReaderZoom}
    onMaybeMarkRead={maybeMarkCurrentRead}
    onToggleBookmark={() => toggleBookmark(displayChapter, readerState.pageNumber)}
    onClampZoom={(z) => clampZoom(z, zoomMin)}
    onApplySettings={applySettings}
    onSettingsOpen={() => { app.setSettingsOpen(true); }}
    onOpenPreview={() => { if (readerState.activeManga) setPreviewManga(readerState.activeManga); }}
    onJumpToPage={(p) => primedJump(p)}
    {perMangaEnabled}
  />

  {#if readerState.presetOpen}
    <ReaderPresetPanel
      {fit} {style} {rawStyle} {transition} {rtl} {zoom} {zoomPct}
      tapZoneLayout={effectiveReaderSettings.tapZoneLayout ?? "default"}
      tapZoneInvert={effectiveReaderSettings.tapZoneInvert ?? "none"}
      {perMangaEnabled}
      {barPosition}
      onTogglePerManga={handleTogglePerManga}
      onApplySettings={applySettings}
      onSavePreset={handleSavePreset}
      onApplyPreset={handleApplyPreset}
      onUpdatePreset={(id, patch) => readerState.updateReaderPreset(id, patch)}
      onDeletePreset={(id) => readerState.deleteReaderPreset(id)}
      onTapZonesHover={setTapZonePreviewHovered}
      onSetZoom={setReaderZoom}
      onClampZoom={(z) => clampZoom(z, zoomMin)}
    />
  {/if}

  <ReaderOverlay
    {showResumeBanner}
    resumePage={readerState.resumePage}
    resumeFading={readerState.resumeFading}
    {adjacent}
    {barPosition}
    onDismissResume={() => { readerState.resumeVisible = false; readerState.resumeFading = false; }}
  />

  <PageView
    bind:this={pageViewRef}
    {style} {imgCls} {effectiveWidth} {effectiveHeight} fitMode={fit} {zoom}
    pageGap={effectiveReaderSettings.pageGap ?? true}
    offsetDoubleSpreads={effectiveReaderSettings.offsetDoubleSpreads ?? false}
    tapZoneLayout={effectiveReaderSettings.tapZoneLayout ?? "default"}
    tapZoneInvert={effectiveReaderSettings.tapZoneInvert ?? "none"}
    tapZonePreviewVisible={tapZonePreviewVisible}
    loading={readerState.loading}
    error={readerState.error}
    onRetry={retryChapter}
    pageReady={readerState.pageReady}
    pageGroups={readerState.pageGroups}
    {currentGroup}
    turning={readerState.turning}
    turnDir={readerState.turnDir}
    {transition}
    {rtl}
    {tapToToggleBar}
    {pinchZoomEnabled}
    {useBlob}
    {barPosition}
    onGetZoom={() => zoom}
    onSetZoom={setReaderZoom}
    resolveUrl={(url, priority) => resolveUrl(url, useBlob, priority)}
    onTap={handleTap}
    onWheel={handleWheel}
    onToggleUi={toggleUiVisibility}
    onSwipe={handleSwipe}
    {bindContainer}
    onPageChange={(p) => { readerState.pageNumber = p; }}
    onChapterChange={(id) => { visibleChapterId = id; }}
    onCenterIdxChange={(idx) => { pageViewRef?.notifyScrollCenter(idx); }}
    onMarkRead={(id) => { if (settingsState.settings.autoMarkRead ?? true) markChapterRead(id, markedRead) }}
    onCrossBoundary={crossBoundary}
    onAppend={() => {
      if (appending) return;
      const chunks    = pageViewRef?.getStripChunks() ?? [];
      if (!chunks.length) return;
      const lastChunk = chunks[chunks.length - 1];
      const list      = readerState.activeChapterList;
      const lastIdx   = list.findIndex(c => c.id === lastChunk.chapterId);
      if (lastIdx < 0 || lastIdx >= list.length - 1) return;
      const next = list[lastIdx + 1];
      if (!next || chunks.some(c => c.chapterId === next.id)) return;
      appending = true;
      const nextMediaId = readerState.activeManga?.mediaId ?? readerState.activeManga?.libraryEntryId ?? next.mangaId;
      const nextContentUrls = (count: number) =>
        Array.from({ length: count }, (_, i) =>
          `${baseUrl()}/content/${nextMediaId}/${next.id}/pages/${i + 1}`);
      const nextUrls =
        next.downloaded && next.pageCount && next.pageCount > 0
          ? Promise.resolve(nextContentUrls(next.pageCount))
          : next.pages && next.pages.length > 0
            ? Promise.resolve(next.pages)
            : next.pageCount && next.pageCount > 0
              ? Promise.resolve(nextContentUrls(next.pageCount))
              : fetchPages(nextMediaId, next.id, useBlob);
      nextUrls
        .then(urls => {
          urls.slice(0, 6).forEach(url => preloadImage(url, useBlob));
          return pageViewRef.appendStripChunk(next.id, next.name, urls);
        })
        .finally(() => { appending = false; });
    }}
  />

  {#snippet progressBarSnippet()}
    <ReaderProgressBar
      {style}
      loading={readerState.loading}
      {rtl} {sliderPage} {sliderMax} {lastPage}
      pageGroups={readerState.pageGroups}
      {adjacent}
      uiVisible={readerState.uiVisible}
      {barPosition}
      onGoPrev={goPrev}
      onGoNext={goNext}
      onJumpToPage={jumpSlot}
    />
  {/snippet}

  {#if !isVerticalBar}
    <ReaderProgressBar
      {style}
      loading={readerState.loading}
      {rtl} {sliderPage} {sliderMax} {lastPage}
      pageGroups={readerState.pageGroups}
      {adjacent}
      uiVisible={readerState.uiVisible}
      {barPosition}
      onGoPrev={goPrev}
      onGoNext={goNext}
      onJumpToPage={jumpSlot}
    />
  {/if}
</div>

<style>
  /* Reader controls and settings sit on the page itself, often white paper or a white manga page; see-through
     frost took on the page's colour and washed their text out. Nearly solid here, wherever the reader is. */
  .root { position: fixed; inset: 0; background: var(--bg-void); display: flex; flex-direction: column; z-index: var(--z-reader); transform: translateZ(0); will-change: transform; --frost-bg: color-mix(in srgb, var(--bg-surface) 94%, transparent); }
  .root.containerized { position: relative; inset: auto; flex: 1; height: 100%; z-index: 0; transform: none; will-change: auto; }

  .root :global(.viewer) { height: 100%; }

  .root.bar-left  :global(.viewer) { margin-left: 64px; }
  .root.bar-right :global(.viewer) { margin-right: 64px; }

  .root.pinch-active :global(.viewer) { touch-action: none; }
</style>
