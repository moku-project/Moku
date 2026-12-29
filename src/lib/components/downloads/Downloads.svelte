<script lang="ts">
  import { onMount } from "svelte";
  import { Play, Pause, Trash, CircleNotch, ArrowClockwise, Bell, BellSlash, Repeat, Warning, DownloadSimple, ClockCounterClockwise } from "phosphor-svelte";
  import { ArrowLineUp, ArrowLineDown, X, CaretUp, CaretDown } from "phosphor-svelte";
  import DownloadQueue   from "#lib/components/downloads/DownloadQueue.svelte";
  import DownloadHistory from "#lib/components/downloads/DownloadHistory.svelte";
  import { downloadStore } from "#lib/state/downloads.svelte.ts";
  import { formatEta }  from "#lib/core/downloadQueue.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import type { SelectKeys } from "#lib/core/selection.ts";

  let tab: "queue" | "history" = $state("queue");

  const PAGE = 30;
  let shown = $derived.by(() => { tab; return PAGE; });
  // The list's height when the last page was added; until it changes that page hasn't rendered, or there was nothing more.
  const heightAtPage = new WeakMap<HTMLElement, number>();
  function onContentScroll(e: Event) {
    const el = e.currentTarget as HTMLElement;
    if (el.scrollHeight - el.scrollTop - el.clientHeight >= 600) return;
    if (heightAtPage.get(el) === el.scrollHeight) return;
    heightAtPage.set(el, el.scrollHeight);
    shown += PAGE;
    if (tab === "history") downloadStore.showMoreHistory();
  }

  onMount(() => {
    downloadStore.drawerOpen = true;
    void downloadStore.poll();
    return () => downloadStore.closeDrawer();
  });

  let selectAnchor = $state<string | null>(null);
  let moveBy       = $state(1);

  const selectedErrorCount = $derived(
    downloadStore.queue.filter(i => downloadStore.selected.has(i.chapter.id) && i.status === "FAILED").length,
  );

  function handleSelect(chapterId: string, e: SelectKeys) {
    const ctrl = e.ctrlKey || e.metaKey;
    if (e.shiftKey && selectAnchor !== null) {
      downloadStore.selectRange(selectAnchor, chapterId);
    } else if (ctrl) {
      downloadStore.toggleSelect(chapterId);
      selectAnchor = chapterId;
    } else {
      if (downloadStore.selected.has(chapterId) && downloadStore.selected.size === 1) {
        downloadStore.clearSelection();
        selectAnchor = null;
      } else {
        downloadStore.selectOnly(chapterId);
        selectAnchor = chapterId;
      }
    }
  }

  function handleClickOff() {
    if (downloadStore.selected.size > 0) { downloadStore.clearSelection(); selectAnchor = null; }
  }
</script>

<div class="root">
  <div class="header">
    <span class="heading">{t("nav.downloads")}</span>

    <div class="tabs">
      <button class="tab" class:active={tab === "queue"} onclick={() => tab = "queue"}>
        <DownloadSimple size={11} weight="bold" />
        {t("downloads.tabQueue")}{#if downloadStore.queue.length}<span class="tab-count">{downloadStore.queue.length}</span>{/if}
      </button>
      <button class="tab" class:active={tab === "history"} onclick={() => tab = "history"}>
        <ClockCounterClockwise size={11} weight="bold" />
        {t("downloads.tabHistory")}{#if downloadStore.completed.length}<span class="tab-count">{downloadStore.completed.length}{downloadStore.historyCapped ? "+" : ""}</span>{/if}
      </button>
    </div>

    <div class="header-right">
      {#if downloadStore.storageWarning}
        <div class="storage-warning" title={t("downloads.storageWarning")}>
          <Warning size={14} weight="fill" />
        </div>
      {/if}
      <button
        class="icon-btn"
        class:active={downloadStore.autoRetryEnabled}
        onclick={() => downloadStore.toggleAutoRetry()}
        title={downloadStore.autoRetryEnabled ? t("downloads.disableAutoRetry") : t("downloads.enableAutoRetry")}
      >
        <Repeat size={14} weight="regular" />
      </button>
      {#if downloadStore.hasErrored}
        <button
          class="icon-btn"
          onclick={() => downloadStore.retryAllErrored()}
          disabled={downloadStore.batchWorking}
          title={t("downloads.retryAllErrored")}
        >
          {#if downloadStore.batchWorking}
            <CircleNotch size={14} weight="light" class="anim-spin" />
          {:else}
            <ArrowClockwise size={14} weight="bold" />
          {/if}
        </button>
      {/if}
      <button
        class="icon-btn"
        class:active={downloadStore.toastsEnabled}
        onclick={() => downloadStore.toggleToasts()}
        title={downloadStore.toastsEnabled ? t("downloads.muteNotifications") : t("downloads.unmuteNotifications")}
      >
        {#if downloadStore.toastsEnabled}
          <Bell size={14} weight="regular" />
        {:else}
          <BellSlash size={14} weight="regular" />
        {/if}
      </button>
      <button
        class="icon-btn"
        class:loading={downloadStore.togglingPlay}
        onclick={() => downloadStore.togglePlay()}
        disabled={downloadStore.togglingPlay || (downloadStore.queue.length === 0 && !downloadStore.isRunning)}
        title={downloadStore.isRunning ? t("downloads.pause") : t("downloads.resume")}
      >
        {#if downloadStore.togglingPlay}<CircleNotch size={14} weight="light" class="anim-spin" />
        {:else if downloadStore.isRunning}<Pause size={14} weight="fill" />
        {:else}<Play size={14} weight="fill" />{/if}
      </button>
      <button
        class="icon-btn"
        class:loading={downloadStore.clearing}
        onclick={() => tab === "queue" ? downloadStore.clear() : downloadStore.clearCompleted()}
        disabled={downloadStore.clearing || (tab === "queue" ? downloadStore.queue.length === 0 : downloadStore.completed.length === 0)}
        title={tab === "queue" ? t("downloads.clearQueue") : t("downloads.clearHistory")}
      >
        {#if downloadStore.clearing}<CircleNotch size={14} weight="light" class="anim-spin" />
        {:else}<Trash size={14} weight="regular" />{/if}
      </button>
    </div>
  </div>

  {#if tab === "queue"}
  <div class="bar-wrap">
    <div class="status-bar" role="none">
      <div class="status-dot" class:active={downloadStore.isBusy}></div>
      <span class="status-text">
        {downloadStore.togglingPlay
          ? (downloadStore.isRunning ? t("downloads.statusPausing") : t("downloads.statusStarting"))
          : !downloadStore.isRunning ? t("downloads.statusPaused") : downloadStore.isBusy ? t("downloads.statusDownloading") : t("downloads.statusIdle")}
      </span>

      {#if downloadStore.selected.size > 0}
        <div class="sel-controls">
          <button class="sel-action-btn" disabled={downloadStore.batchWorking} onclick={(e) => { e.stopPropagation(); downloadStore.reorderSelectedToEdge("top"); }} title={t("downloads.moveToTop")}>
            <ArrowLineUp size={12} weight="bold" />
          </button>
          <div class="move-step" onclick={(e) => e.stopPropagation()} onkeydown={(e) => e.stopPropagation()} role="none">
            <button class="sel-action-btn" disabled={downloadStore.batchWorking} onclick={(e) => { e.stopPropagation(); downloadStore.reorderSelected("up", moveBy); }} title={t("downloads.moveUp")}>
              <CaretUp size={12} weight="bold" />
            </button>
            <input
              class="move-input"
              type="number"
              min="1"
              bind:value={moveBy}
              onclick={(e) => e.stopPropagation()}
              onkeydown={(e) => e.stopPropagation()}
            />
            <button class="sel-action-btn" disabled={downloadStore.batchWorking} onclick={(e) => { e.stopPropagation(); downloadStore.reorderSelected("down", moveBy); }} title={t("downloads.moveDown")}>
              <CaretDown size={12} weight="bold" />
            </button>
          </div>
          <button class="sel-action-btn" disabled={downloadStore.batchWorking} onclick={(e) => { e.stopPropagation(); downloadStore.reorderSelectedToEdge("bottom"); }} title={t("downloads.moveToBottom")}>
            <ArrowLineDown size={12} weight="bold" />
          </button>
          {#if selectedErrorCount > 0}
            <button class="sel-action-btn" disabled={downloadStore.batchWorking} onclick={(e) => { e.stopPropagation(); downloadStore.retrySelected(); }} title={t("downloads.retryErrors")}>
              <ArrowClockwise size={12} weight="bold" />
            </button>
          {/if}
          <button class="sel-action-btn sel-action-danger" disabled={downloadStore.batchWorking} onclick={(e) => { e.stopPropagation(); downloadStore.dequeueSelected(); }} title={t("downloads.removeSelected")}>
            <X size={12} weight="bold" />
          </button>
        </div>
        <div class="bar-sep"></div>
        <span class="status-count">{t("downloads.selectedCount", { count: downloadStore.selected.size })}</span>
      {:else}
        <div class="status-right">
          {#if downloadStore.isRunning && downloadStore.eta !== null && downloadStore.eta > 0}
            <span class="status-eta">{formatEta(downloadStore.eta)}</span>
            <span class="bar-sep"></span>
          {/if}
          <span class="status-count">{t("downloads.chapterCount", { count: downloadStore.queue.length })}</span>
        </div>
      {/if}
    </div>
  </div>

  <div class="content" role="none" onscroll={onContentScroll} onclick={handleClickOff} onkeydown={(e) => e.key === "Escape" && handleClickOff()}>
    <DownloadQueue
      queue={downloadStore.queue}
      loading={downloadStore.loading}
      isRunning={downloadStore.isRunning}
      dequeueing={downloadStore.dequeueing}
      selected={downloadStore.selected}
      limit={shown}
      onRemove={(id: string) => downloadStore.dequeue(id)}
      onRetry={(id: string) => downloadStore.retryOne(id)}
      onSelect={handleSelect}
    />
  </div>
  {:else}
  <div class="content content-padded" onscroll={onContentScroll}>
    <DownloadHistory completed={downloadStore.completed} loading={downloadStore.loading} limit={shown} />
  </div>
  {/if}
</div>

<style>
  .root { display: flex; flex-direction: column; height: 100%; overflow: hidden; animation: screenIn 0.24s var(--ease-out) backwards; }

  .header       { position: relative; z-index: var(--z-header); display: flex; align-items: center; gap: var(--sp-4); padding: var(--sp-4) var(--sp-6); border-bottom: 1px solid var(--border-dim); flex-shrink: 0; min-width: 0; }
  .heading      { font-family: var(--font-ui); font-size: var(--text-xs); font-weight: var(--weight-medium); color: var(--text-faint); letter-spacing: var(--tracking-wider); text-transform: uppercase; flex-shrink: 0; }
  .header-right { display: flex; align-items: center; gap: var(--sp-2); margin-left: auto; flex-shrink: 0; }

  .storage-warning {
    display: flex; align-items: center; justify-content: center;
    width: 30px; height: 30px;
    border-radius: var(--radius-md);
    border: 2px solid color-mix(in srgb, var(--color-warning) 24%, transparent);
    background: color-mix(in srgb, var(--color-warning) 10%, transparent);
    color: var(--color-warning);
    flex-shrink: 0;
  }

  .tabs {
    display: flex; gap: 2px;
    background: var(--bg-raised); border: 2px solid var(--edge-dim);
    border-radius: var(--radius-md); padding: 2px;
  }
  .tab {
    display: flex; align-items: center; gap: 5px;
    font-family: var(--font-ui); font-size: var(--text-2xs);
    letter-spacing: var(--tracking-wide); text-transform: uppercase;
    padding: 4px 10px; border-radius: var(--radius-sm);
    color: var(--text-faint); white-space: nowrap;
    border: 2px solid transparent; background: none; cursor: pointer;
    transition: background var(--t-base), color var(--t-base), border-color var(--t-base);
  }
  .tab:hover { color: var(--text-muted); }
  .tab.active { background: var(--accent-muted); color: var(--accent-fg); border-color: var(--edge-accent-dim); }
  .tab-count { font-size: var(--text-2xs); color: var(--text-faint); }
  .tab.active .tab-count { color: var(--accent-fg); opacity: 0.8; }

  .bar-wrap   { padding: var(--sp-4) var(--sp-6); flex-shrink: 0; }
  .status-bar { display: flex; align-items: center; gap: var(--sp-3); padding: var(--sp-3) var(--sp-4); background: var(--bg-surface); border: 2px solid var(--edge-strong); border-radius: var(--radius-md); box-shadow: 0 1px 4px rgba(0,0,0,0.25); cursor: default; }
  .status-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--text-faint); flex-shrink: 0; transition: background var(--t-base); }
  .status-dot.active { background: var(--accent); animation: pulse 1.6s ease infinite; }
  .status-text { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-muted); flex: 1; letter-spacing: var(--tracking-wide); }
  .status-right { display: flex; align-items: center; gap: var(--sp-2); margin-left: auto; }
  .status-eta   { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--accent-fg); letter-spacing: var(--tracking-wide); }
  .status-count { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }

  .sel-controls   { display: flex; align-items: center; gap: var(--sp-2); }
  .bar-sep        { width: 1px; height: 12px; background: var(--border-dim); flex-shrink: 0; }
  .sel-action-btn { display: flex; align-items: center; gap: 4px; font-family: var(--font-ui); font-size: var(--text-xs); padding: 3px 8px; border-radius: var(--radius-sm); border: 2px solid var(--edge-dim); background: var(--bg-overlay); color: var(--text-muted); cursor: pointer; transition: color var(--t-base), border-color var(--t-base), background var(--t-base); white-space: nowrap; }
  .sel-action-btn:hover:not(:disabled) { color: var(--text-primary); border-color: var(--edge-strong); }
  .sel-action-btn:disabled { opacity: 0.35; cursor: not-allowed; }
  .sel-action-danger:hover:not(:disabled) { color: var(--color-error); border-color: color-mix(in srgb, var(--color-error) 40%, transparent); background: color-mix(in srgb, var(--color-error) 8%, transparent); }

  .content { flex: 1; overflow-y: auto; padding: 0 var(--sp-6) var(--sp-6); display: flex; flex-direction: column; gap: var(--sp-4); }
  .content-padded { padding-top: var(--sp-4); }

  .icon-btn { display: flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: var(--radius-md); border: 2px solid var(--edge-dim); background: var(--bg-raised); color: var(--text-faint); cursor: pointer; flex-shrink: 0; transition: color var(--t-base), border-color var(--t-base), background var(--t-base); }
  .icon-btn:hover:not(:disabled):not(.active) { color: var(--text-primary); border-color: var(--edge-strong); }
  .icon-btn.active:hover:not(:disabled) { border-color: var(--edge-accent); background: var(--accent-muted); }
  .icon-btn:disabled { opacity: 0.3; cursor: default; }
  .icon-btn.loading { border-color: var(--edge-accent-dim); color: var(--accent-fg); background: var(--accent-muted); }
  .icon-btn.active  { border-color: var(--edge-accent-dim); color: var(--accent-fg); background: var(--accent-muted); }

  .move-step { display: flex; align-items: center; border: 2px solid var(--edge-dim); border-radius: var(--radius-sm); overflow: hidden; }
  .move-step .sel-action-btn { border: none; border-radius: 0; background: none; padding: 3px 6px; }
  .move-step .sel-action-btn:hover:not(:disabled) { background: var(--bg-overlay); border-color: transparent; }
  .move-input { width: 28px; background: none; border: none; border-left: 1px solid var(--border-dim); border-right: 1px solid var(--border-dim); color: var(--text-muted); font-family: var(--font-ui); font-size: var(--text-xs); text-align: center; padding: 2px 0; outline: none; -moz-appearance: textfield; appearance: textfield; }
  .move-input::-webkit-outer-spin-button, .move-input::-webkit-inner-spin-button { -webkit-appearance: none; }
  .move-input:focus { color: var(--text-primary); }

  @keyframes pulse  { 0%, 100% { opacity: 1 } 50% { opacity: 0.4 } }
</style>
