<script lang="ts" module>
  import type { Component } from "svelte";
  import type { Progress } from "#lib/core/mediaInfo.ts";
  import type { TrackerFact } from "#lib/components/shared/manga/mediaText.ts";

  // Shown on hover or focus: across the bottom of the cover in card and overlay, on the second line of a row.
  export interface MediaFacts {
    progress?: Progress | null;
    // Short lines such as when it was last read.
    lines?:    string[];
    tracker?:  TrackerFact | null;
  }

  // Buttons shown on hover or focus, in the bottom corner of the cover or at the end of a row. They sit beside the item's own button, never inside it, so each is its own keyboard stop.
  export interface MediaAction {
    id:       string;
    label:    string;
    icon:     Component<{ size?: number; weight?: "fill" | "bold" | "regular" }>;
    // The main thing to do, drawn in the accent colour and placed last, nearest the corner.
    primary?: boolean;
    // The key that does the same on the focused item, shown in the tooltip.
    shortcut?: string;
    run:      () => void;
  }
</script>

<script lang="ts">
  import { CheckSquare, ImageSquare, BookOpenText, FilmSlate, Check } from "phosphor-svelte";
  import { resolvedCover } from "#lib/core/cover/coverResolver.ts";
  import type { MediaBadge } from "#lib/core/mediaInfo.ts";
  import { progressText } from "#lib/components/shared/manga/mediaText.ts";
  import { peekState } from "#lib/state/peek.svelte.ts";
  import { cellTabIndex, getGridCell, openMenuOn } from "#lib/components/shared/ui/gridCell.ts";
  import { matchesKeybind } from "#lib/core/keybinds/keybindEngine.ts";
  import { DEFAULT_KEYBINDS } from "#lib/core/keybinds/defaultBinds.ts";
  import { settingsState } from "#lib/state/settings.svelte.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import Thumbnail from "#lib/components/shared/manga/Thumbnail.svelte";
  import TrackerLogo from "#lib/components/tracking/TrackerLogo.svelte";
  import type { Manga } from "#lib/types/index.ts";

  type Layout = "card" | "overlay" | "row";

  interface Props {
    manga:          Manga;
    // card: title under the cover. overlay: title over the bottom of the cover. row: a list row with a small cover.
    layout?:        Layout;
    // A second line under the title, such as the source's name.
    subtitle?:      string | null;
    badges?:        MediaBadge[];
    facts?:         MediaFacts | null;
    actions?:       MediaAction[];
    // Open the shared preview panel after a short hover, or with I on the focused item.
    peek?:          boolean;
    // contain shows the whole cover instead of cropping it to fill.
    fit?:           "cover" | "contain";
    selectMode?:    boolean;
    selected?:      boolean;
    // Width the cover is requested at; defaults to what the layout shows.
    coverWidth?:    number;
    eager?:         boolean;
    onclick:        (e: MouseEvent) => void;
    oncontextmenu?: (e: MouseEvent) => void;
    // The continue reading key on the focused item.
    oncontinue?:    () => void;
  }
  let {
    manga, layout = "card", subtitle = null, badges = [], facts = null, actions = [], peek = true,
    fit = "cover", selectMode = false, selected = false, coverWidth, eager = false, onclick, oncontextmenu, oncontinue,
  }: Props = $props();

  let root: HTMLElement;
  // Inside a VirtualGrid only the active item is a tab stop and the arrow keys move between items.
  const cell = getGridCell();

  const start    = $derived(badges.filter((b) => b.place === "start"));
  const end      = $derived(badges.filter((b) => b.place === "end"));
  const width    = $derived(coverWidth ?? (layout === "row" ? 40 : 290));
  const primary  = $derived(selectMode ? undefined : actions.find((a) => a.primary));
  const others   = $derived(selectMode ? [] : actions.filter((a) => !a.primary));
  const factText = $derived([facts?.progress ? progressText(facts.progress) : null, ...(facts?.lines ?? [])].filter(Boolean).join(" · "));
  const canPeek  = $derived(peek && !selectMode);
  const badgeStyle = $derived(settingsState.settings.mediaBadgeStyle ?? "glass");

  function enter(e: PointerEvent) {
    if (canPeek && e.pointerType === "mouse") peekState.hoverStart(manga, root);
  }
  function leave() { peekState.hoverEnd(root); }
  function press(e: MouseEvent) { peekState.hide(true); onclick(e); }
  const binds = $derived({ ...DEFAULT_KEYBINDS, ...settingsState.settings.keybinds });
  // A bind of a single letter also matches with Caps Lock or Shift turning it upper case, but not when Shift extends a selection.
  const bound = (e: KeyboardEvent, bind: string) => matchesKeybind(e, bind) || (bind.length === 1 && !e.shiftKey && e.key.toLowerCase() === bind && !e.ctrlKey && !e.altKey && !e.metaKey);
  function key(e: KeyboardEvent) {
    if (canPeek && bound(e, binds.libraryPreview)) { e.preventDefault(); peekState.toggle(manga, root); }
    else if (oncontinue && !selectMode && bound(e, binds.libraryContinue)) { e.preventDefault(); peekState.hide(true); oncontinue(); }
    else if (oncontextmenu && bound(e, binds.libraryMenu)) { e.preventDefault(); peekState.hide(true); openMenuOn(e.currentTarget as Element); }
    else if (e.key === "Escape" && peekState.isFor(root)) { e.preventDefault(); peekState.hide(); }
  }
  function focusOut(e: FocusEvent) {
    if (!root.contains(e.relatedTarget as Node | null) && peekState.isFor(root)) peekState.hide();
  }

  $effect(() => () => { if (peekState.isFor(root)) peekState.hide(); });
  $effect(() => { if (!canPeek && peekState.isFor(root)) peekState.hide(); });
</script>

{#snippet badge(b: MediaBadge)}
  {#if b.kind === "type"}
    <span class="mi-badge mi-badge-type" class:mi-hover={b.hover} title={b.contentType}>
      {#if b.contentType === "ANIME"}<FilmSlate size={12} weight="fill" />
      {:else if b.contentType === "NOVEL"}<BookOpenText size={12} weight="fill" />
      {:else}<ImageSquare size={12} weight="fill" />{/if}
    </span>
  {:else if b.kind === "unread"}
    <span class="mi-badge mi-badge-unread" class:mi-hover={b.hover} title={t("mediaItem.unreadCount", { count: b.count ?? 0 })}>{b.count}</span>
  {:else if b.kind === "caughtUp"}
    <span class="mi-badge mi-badge-icon" class:mi-hover={b.hover} title={t("mediaItem.caughtUp")}><Check size={10} weight="bold" /></span>
  {:else if b.kind === "completed"}
    <span class="mi-badge" class:mi-hover={b.hover}>{t("mediaItem.completed")}</span>
  {:else if b.kind === "downloads"}
    <span class="mi-badge" class:mi-hover={b.hover} title={t("mediaItem.downloaded", { count: b.count ?? 0 })}>↓ {b.count}</span>
  {:else if b.kind === "saved"}
    <span class="mi-badge mi-badge-saved" class:mi-hover={b.hover}>{t("browse.common.saved")}</span>
  {/if}
{/snippet}

{#snippet check(size: number)}
  <div class="mi-check" class:checked={selected}>
    {#if selected}<CheckSquare {size} weight="fill" />{:else}<div class="mi-check-empty"></div>{/if}
  </div>
{/snippet}

{#snippet actionButton(a: MediaAction, size: number)}
  <button type="button" class="mi-action" class:mi-action-primary={a.primary} tabindex={cell ? -1 : undefined} title={a.shortcut ? `${a.label} (${a.shortcut})` : a.label} aria-label={a.label} aria-keyshortcuts={a.shortcut} onclick={() => { peekState.hide(true); a.run(); }}>
    <a.icon {size} weight={a.primary ? "fill" : "bold"} />
  </button>
{/snippet}

<div
  bind:this={root}
  role="group"
  aria-label={manga.title}
  data-id={manga.id}
  class="mi mi-{layout} badges-{badgeStyle}"
  class:selected
  class:select-mode={selectMode}
  class:has-actions={!!primary || others.length > 0}
  onpointerenter={enter}
  onpointerleave={leave}
  onfocusout={focusOut}
  {oncontextmenu}
>
  {#if layout === "row"}
    <button type="button" class="mi-main" data-grid-focus tabindex={cellTabIndex(cell)} onclick={press} onkeydown={key}>
      <span class="mi-thumb" class:contain={fit === "contain"}>
        <Thumbnail src={resolvedCover(manga.id, manga.thumbnailUrl)} fallbackSrc={manga.metadata?.coverUrl} alt="" class="mi-img" {width} id={manga.id} contentType={manga.contentType} loading={eager ? "eager" : undefined} />
      </span>
      <span class="mi-info">
        <span class="mi-title">{manga.title}</span>
        {#if subtitle || factText || facts?.tracker}
          <span class="mi-sub">
            {#if facts?.tracker}<span class="mi-track"><TrackerLogo trackerKey={facts.tracker.key} iconUrl={facts.tracker.iconUrl} size={12} />{facts.tracker.text}</span>{/if}
            {[subtitle, factText].filter(Boolean).join(" · ")}
          </span>
        {/if}
      </span>
      {#if badges.length}<span class="mi-inline">{#each badges as b (b.kind)}{@render badge(b)}{/each}</span>{/if}
      {#if selectMode}<span class="mi-row-select" aria-hidden="true">{@render check(18)}</span>{/if}
    </button>
    {#if primary || others.length}
      <div class="mi-actions">
        {#if primary}{@render actionButton(primary, 14)}{/if}
        {#each others as a (a.id)}{@render actionButton(a, 14)}{/each}
      </div>
    {/if}
  {:else}
    <button type="button" class="mi-main" data-grid-focus tabindex={cellTabIndex(cell)} onclick={press} onkeydown={key}>
      <span class="mi-cover" class:contain={fit === "contain"}>
        <Thumbnail src={resolvedCover(manga.id, manga.thumbnailUrl)} fallbackSrc={manga.metadata?.coverUrl} alt="" class="mi-img" {width} id={manga.id} contentType={manga.contentType} loading={eager ? "eager" : undefined} />
        {#if start.length}<span class="mi-corner mi-start">{#each start as b (b.kind)}{@render badge(b)}{/each}</span>{/if}
        {#if end.length}<span class="mi-corner mi-end">{#each end as b (b.kind)}{@render badge(b)}{/each}</span>{/if}
        {#if layout === "overlay"}
          <span class="mi-gradient"></span>
          <span class="mi-caption">
            <span class="mi-title">{manga.title}</span>
            {#if subtitle}<span class="mi-sub">{subtitle}</span>{/if}
          </span>
        {:else if !selectMode && (factText || facts?.tracker)}
          <span class="mi-facts">
            {#if facts?.tracker}<span class="mi-track"><TrackerLogo trackerKey={facts.tracker.key} iconUrl={facts.tracker.iconUrl} size={12} /><span>{facts.tracker.text}</span></span>{/if}
            {#each facts?.lines ?? [] as line}<span class="mi-fact">{line}</span>{/each}
            {#if facts?.progress}
              <span class="mi-fact">{progressText(facts.progress)}</span>
              <span class="mi-bar"><span style="width: {(facts.progress.read / facts.progress.total) * 100}%"></span></span>
            {/if}
          </span>
        {/if}
        {#if selectMode}<span class="mi-select" aria-hidden="true">{@render check(20)}</span>{/if}
      </span>
      {#if layout === "card"}
        <span class="mi-title">{manga.title}</span>
        {#if subtitle}<span class="mi-sub">{subtitle}</span>{/if}
      {/if}
    </button>
    {#if primary || others.length}
      <div class="mi-actions">
        {#each others as a (a.id)}{@render actionButton(a, 13)}{/each}
        {#if primary}{@render actionButton(primary, 14)}{/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .mi { position: relative; min-width: 0; }
  .mi-main {
    display: flex; width: 100%; min-width: 0; padding: 0; margin: 0;
    background: none; border: none; color: inherit; font: inherit; text-align: left; cursor: pointer;
  }
  .mi-main:focus-visible { outline: none; }
  .select-mode .mi-main { cursor: default; }

  /* What hover reveals, keyboard focus reveals too. Hover waits for scrolling to stop, so items passing under the pointer don't each react. */
  .mi-hover, .mi-facts, .mi-actions { opacity: 0; transition: opacity 0.16s ease; }
  /* The layer over the cover never takes clicks itself, or it would swallow clicks on the cover; only its buttons do, once shown. */
  .mi-actions, .mi-action { pointer-events: none; }
  :global(.vg:not(.vg-scrolling)) .mi:not(.select-mode):hover :is(.mi-hover, .mi-facts, .mi-actions),
  .mi:not(.select-mode):focus-within :is(.mi-hover, .mi-facts, .mi-actions) { opacity: 1; }
  :global(.vg:not(.vg-scrolling)) .mi:not(.select-mode):hover .mi-action,
  .mi:not(.select-mode):focus-within .mi-action { pointer-events: auto; }

  /* Card and overlay */
  .mi-card > .mi-main, .mi-overlay > .mi-main { flex-direction: column; }
  .mi-cover {
    position: relative; display: block; width: 100%; aspect-ratio: 2/3; overflow: hidden;
    border-radius: var(--radius-md); background: var(--bg-raised); border: 1px solid var(--border-dim);
    transition: transform 0.18s cubic-bezier(0.16,1,0.3,1), border-color var(--t-base), box-shadow 0.18s cubic-bezier(0.16,1,0.3,1);
  }
  .mi-cover :global(.mi-img) { width: 100%; height: 100%; object-fit: cover; display: block; transition: filter var(--t-base); }
  .contain :global(.mi-img) { object-fit: contain; }
  :global(.vg:not(.vg-scrolling)) .mi:not(.select-mode, .mi-row):hover .mi-cover,
  .mi:not(.select-mode, .mi-row):focus-within .mi-cover { transform: translateY(-3px); border-color: var(--border-strong); box-shadow: 0 6px 20px rgba(0,0,0,0.35); }
  .mi-main:focus-visible .mi-cover { outline: 2px solid var(--accent); outline-offset: 2px; }
  :global(.vg:not(.vg-scrolling)) .mi-card:not(.select-mode):hover > .mi-main > .mi-title { color: var(--text-primary); }
  .mi-card.selected .mi-cover, .mi-overlay.selected .mi-cover { outline: 2px solid var(--accent); outline-offset: 2px; }
  .mi-card.selected > .mi-main > .mi-title { color: var(--accent-fg); }

  /* Two lines tall even for a one-line title, so every row of cards is the same height. */
  .mi-card > .mi-main > .mi-title {
    margin-top: var(--sp-2); font-size: var(--text-sm); color: var(--text-secondary); line-height: var(--leading-snug);
    display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; height: 2lh;
    transition: color var(--t-base);
  }
  .mi-card > .mi-main > .mi-sub { margin-top: 2px; }
  .mi-sub { display: block; font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .mi-gradient { position: absolute; inset: 0; z-index: 1; background: linear-gradient(to top, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.15) 50%, transparent 72%); pointer-events: none; }
  .mi-caption { position: absolute; bottom: 0; left: 0; right: 0; z-index: 2; padding: var(--sp-2); pointer-events: none; }
  .mi-caption .mi-title { font-size: var(--text-xs); font-weight: var(--weight-medium); color: rgba(255,255,255,0.92); line-height: var(--leading-snug); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; text-shadow: 0 1px 4px rgba(0,0,0,0.7); }
  .mi-caption .mi-sub { margin-top: 1px; font-size: 9px; color: rgba(255,255,255,0.45); }

  /* Facts across the bottom of the cover */
  .mi-facts {
    position: absolute; left: 0; right: 0; bottom: 0; z-index: 2;
    display: flex; flex-direction: column; gap: 2px; padding: 28px 7px 0;
    background: linear-gradient(to top, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.6) 55%, transparent 100%);
    font-family: var(--font-ui); font-size: 9.5px; font-weight: 600; letter-spacing: 0.03em; color: rgba(255,255,255,0.92);
    pointer-events: none;
  }
  .mi-fact, .mi-track { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .mi-track { display: flex; align-items: center; gap: 5px; min-width: 0; }
  .mi-track > span { overflow: hidden; text-overflow: ellipsis; }
  .has-actions .mi-facts { padding-right: 44px; }
  .has-actions .mi-bar { margin-right: -44px; }
  .mi-bar { display: block; height: 3px; margin: 4px -7px 0; background: rgba(255,255,255,0.18); }
  .mi-bar > span { display: block; height: 100%; background: var(--accent); }

  /* Actions in the bottom corner of the cover, inside the strip the facts already darken, so they hide no more of the art */
  .mi-card > .mi-actions, .mi-overlay > .mi-actions {
    position: absolute; top: 0; left: 0; right: 0; aspect-ratio: 2/3; z-index: 3;
    display: flex; align-items: flex-end; justify-content: flex-end; gap: 6px; padding: 0 6px 10px 0;
    transition: opacity 0.16s ease, transform 0.18s cubic-bezier(0.16,1,0.3,1);
  }
  :global(.vg:not(.vg-scrolling)) .mi:not(.select-mode, .mi-row):hover > .mi-actions,
  .mi:not(.select-mode, .mi-row):focus-within > .mi-actions { transform: translateY(-3px); }
  .mi-action {
    display: flex; align-items: center; justify-content: center; width: 30px; height: 30px; padding: 0;
    border-radius: 50%; border: 1px solid rgba(255,255,255,0.22); cursor: pointer;
    color: #fff; background: rgba(0,0,0,0.62); box-shadow: 0 2px 10px rgba(0,0,0,0.45);
    transition: transform var(--t-fast), background var(--t-fast);
  }
  .mi-action-primary { border-color: var(--accent-dim); background: var(--accent-muted); color: var(--accent-fg); }
  .mi-action:hover { transform: scale(1.08); filter: brightness(1.18); }
  .mi-action:focus-visible { outline: 2px solid var(--accent-fg); outline-offset: 2px; }

  /* Badges */
  .mi-corner { position: absolute; top: 5px; z-index: 3; display: flex; flex-direction: column; gap: 4px; pointer-events: none; }
  .mi-start { left: 5px; align-items: flex-start; }
  .mi-end { right: 5px; align-items: flex-end; }
  .mi-badge { font-family: var(--font-ui); font-size: 9.5px; font-weight: 700; letter-spacing: 0.04em; line-height: 1; padding: 3px 7px; border-radius: var(--radius-sm); white-space: nowrap; box-shadow: 0 1px 6px rgba(0,0,0,0.5); }
  /* Every badge takes the style picked in settings: glass reads on any cover, themed uses the accent colours. */
  .badges-glass .mi-badge  { background: rgba(0,0,0,0.62); color: rgba(255,255,255,0.9); border: 1px solid rgba(255,255,255,0.2); }
  .badges-themed .mi-badge { background: var(--accent-muted); color: var(--accent-fg); border: 1px solid var(--accent-dim); }
  .mi-badge-icon { display: flex; align-items: center; justify-content: center; padding: 2px 4px; }
  .mi-badge-unread { min-width: 18px; text-align: center; padding: 3px 5px; }
  .mi-badge-saved { font-size: 9px; font-weight: 400; letter-spacing: var(--tracking-wide); padding: 1px 5px; box-shadow: none; }
  .mi-badge-type {
    display: flex; align-items: center; justify-content: center; width: 20px; height: 20px; padding: 0; box-shadow: none;
  }

  /* Select mode: the checkbox takes the top right corner, so the badges there step aside. */
  .select-mode .mi-end { display: none; }
  .mi-select { position: absolute; inset: 0; z-index: 4; background: rgba(0,0,0,0.18); display: flex; align-items: flex-start; justify-content: flex-end; padding: 6px; pointer-events: none; }
  .mi-check { color: var(--text-faint); opacity: 0.7; transition: color var(--t-base), opacity var(--t-base); }
  .mi-check.checked { color: var(--accent-fg); opacity: 1; }
  .mi-check-empty { width: 20px; height: 20px; border-radius: 4px; border: 2px solid var(--text-faint); background: rgba(0,0,0,0.3); }

  /* Row */
  .mi-row {
    display: flex; align-items: center; gap: var(--sp-2); padding-right: var(--sp-3);
    background: var(--bg-raised); border: 1px solid var(--border-dim); border-radius: var(--radius-md);
    transition: border-color var(--t-fast), background var(--t-fast);
  }
  .mi-row > .mi-main { flex: 1; align-items: center; gap: var(--sp-3); padding: var(--sp-3); border-radius: var(--radius-md); }
  .mi-row > .mi-main:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  :global(.vg:not(.vg-scrolling)) .mi-row:not(.select-mode):hover { border-color: var(--border-strong); background: var(--bg-elevated); }
  .mi-row.selected { background: color-mix(in srgb, var(--accent) 8%, transparent); border-color: var(--accent-dim); }
  .mi-row.selected .mi-title { color: var(--accent-fg); }
  .mi-thumb { width: 36px; height: 54px; border-radius: var(--radius-sm); overflow: hidden; background: var(--bg-overlay); flex-shrink: 0; border: 1px solid var(--border-dim); }
  .mi-thumb :global(.mi-img) { width: 100%; height: 100%; object-fit: cover; }
  .mi-info { flex: 1; display: flex; flex-direction: column; gap: 4px; overflow: hidden; min-width: 0; }
  .mi-row .mi-title { font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: color var(--t-base); }
  .mi-row .mi-sub { display: flex; align-items: center; gap: 8px; font-size: var(--text-xs); color: var(--text-muted); }
  .mi-row .mi-track { flex-shrink: 0; gap: 4px; }
  .mi-inline { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
  .mi-row .mi-badge { box-shadow: none; }
  .mi-row .mi-hover { opacity: 1; }
  .mi-row-select { flex-shrink: 0; display: flex; align-items: center; }
  .mi-row > .mi-actions { display: flex; align-items: center; gap: var(--sp-1); flex-shrink: 0; }
  .mi-row .mi-action { width: 28px; height: 28px; box-shadow: none; }
</style>
