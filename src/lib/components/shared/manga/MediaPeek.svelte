<script lang="ts">
  // One panel for the whole app, placed beside whichever media item peekState points at, so a grid of thousands still has one.
  import { untrack } from "svelte";
  import { page } from "$app/state";
  import { peekState } from "#lib/state/peek.svelte.ts";
  import { progressOf } from "#lib/core/mediaInfo.ts";
  import { statusText, progressText, sortFactText, trackerFacts } from "#lib/components/shared/manga/mediaText.ts";
  import TrackerLogo from "#lib/components/tracking/TrackerLogo.svelte";
  import { t } from "#lib/i18n/index.svelte.ts";
  import { settingsState } from "#lib/state/settings.svelte.ts";

  const WIDTH  = 300;
  const GAP    = 12;
  const MARGIN = 8;

  let height = $state(0);

  const style = $derived(settingsState.settings.mediaPeekStyle ?? "themed");

  const m = $derived(peekState.manga);
  const progress = $derived(m ? progressOf(m) : null);
  const status   = $derived(m ? statusText(m.status) : null);
  const source   = $derived(m ? m.sourceName ?? m.source?.displayName ?? null : null);
  const trackers = $derived(m ? trackerFacts(m) : []);
  const dates    = $derived(m ? [
    m.lastReadAt ? sortFactText({ kind: "read", at: m.lastReadAt }) : null,
    m.addedAt ? sortFactText({ kind: "added", at: m.addedAt }) : null,
  ].filter(Boolean) : []);
  // Descriptions arrive as plain text, Markdown or HTML depending on the source; the panel only needs readable text.
  const description = $derived(m?.description ? m.description.replace(/<[^>]+>/g, " ").replace(/[*_#>`]+/g, "").replace(/\s+/g, " ").trim() : "");
  const genres = $derived((m?.genre ?? []).slice(0, 10));

  // Beside the item if there's room, otherwise below or above it, always kept on screen.
  const pos = $derived.by(() => {
    const r = peekState.anchor;
    if (!r) return null;
    const vw = window.innerWidth, vh = window.innerHeight, h = height || 240;
    const clampX = (x: number) => Math.max(MARGIN, Math.min(x, vw - WIDTH - MARGIN));
    const clampY = (y: number) => Math.max(MARGIN, Math.min(y, vh - h - MARGIN));
    if (r.right + GAP + WIDTH <= vw - MARGIN) return { left: r.right + GAP, top: clampY(r.top) };
    if (r.left - GAP - WIDTH >= MARGIN) return { left: r.left - GAP - WIDTH, top: clampY(r.top) };
    const below = r.bottom + GAP;
    return { left: clampX(r.right - WIDTH), top: below + h <= vh - MARGIN ? below : clampY(r.top - GAP - h) };
  });

  $effect(() => {
    if (!m) return;
    const hide = () => peekState.hide(true);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") hide(); };
    window.addEventListener("scroll", hide, true);
    window.addEventListener("wheel", hide, { passive: true });
    window.addEventListener("resize", hide);
    window.addEventListener("pointerdown", hide, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", hide, true);
      window.removeEventListener("wheel", hide);
      window.removeEventListener("resize", hide);
      window.removeEventListener("pointerdown", hide, true);
      window.removeEventListener("keydown", onKey);
    };
  });

  $effect(() => { page.url.pathname; untrack(() => peekState.hide()); });
</script>

{#if m && pos}
  <div class="peek peek-{style}" role="tooltip" style="left: {pos.left}px; top: {pos.top}px; width: {WIDTH}px" bind:offsetHeight={height}>
    <p class="peek-title">{m.title}</p>
    {#if status || source}
      <p class="peek-meta">{[status, source].filter(Boolean).join(" · ")}</p>
    {/if}

    {#if progress}
      <div class="peek-progress">
        <span>{progressText(progress)}</span>
        <span class="peek-bar"><span style="width: {(progress.read / progress.total) * 100}%"></span></span>
      </div>
    {/if}

    {#if dates.length}<p class="peek-meta">{dates.join(" · ")}</p>{/if}

    {#if trackers.length}
      <div class="peek-trackers">
        {#each trackers as tr (tr.key)}
          <span class="peek-tracker"><TrackerLogo trackerKey={tr.key} iconUrl={tr.iconUrl} size={13} />{tr.text}</span>
        {/each}
      </div>
    {/if}

    {#if genres.length}
      <div class="peek-genres">{#each genres as g}<span class="peek-genre">{g}</span>{/each}</div>
    {/if}

    {#if description}
      <p class="peek-desc">{description}</p>
    {:else if !genres.length && !progress}
      <p class="peek-empty">{t("mediaItem.noDetails")}</p>
    {/if}
  </div>
{/if}

<style>
  .peek {
    position: fixed; z-index: var(--z-dropdown); pointer-events: none;
    display: flex; flex-direction: column; gap: var(--sp-2);
    padding: var(--sp-3) var(--sp-4) var(--sp-4);
    background: var(--bg-raised); border: 1px solid var(--border-base); border-radius: var(--radius-lg);
    box-shadow: 0 12px 40px rgba(0,0,0,0.5);
    animation: peekIn 0.14s ease both;
  }
  .peek p { margin: 0; }
  .peek-title { font-size: var(--text-base); font-weight: var(--weight-medium); color: var(--text-primary); line-height: var(--leading-snug); }
  .peek-meta { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-muted); letter-spacing: var(--tracking-wide); }
  .peek-progress { display: flex; flex-direction: column; gap: 5px; font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-secondary); }
  .peek-bar { display: block; height: 4px; border-radius: 2px; overflow: hidden; background: var(--bg-overlay); }
  .peek-bar > span { display: block; height: 100%; background: var(--accent); }
  .peek-trackers { display: flex; flex-direction: column; gap: 4px; }
  .peek-tracker { display: flex; align-items: center; gap: 6px; font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-secondary); }
  .peek-genres { display: flex; flex-wrap: wrap; gap: 4px; }
  .peek-genre { font-family: var(--font-ui); font-size: 10px; padding: 2px 7px; border-radius: var(--radius-sm); }

  /* themed: the app's own surfaces and accent colours. */
  .peek-themed .peek-genre { background: var(--accent-muted); color: var(--accent-fg); border: 1px solid var(--accent-dim); }

  /* glass: dark and see-through, like the glass badges. */
  .peek-glass {
    background: rgba(8,8,8,0.72); border-color: rgba(255,255,255,0.14);
    -webkit-backdrop-filter: blur(14px) saturate(1.2); backdrop-filter: blur(14px) saturate(1.2);
  }
  .peek-glass .peek-title { color: rgba(255,255,255,0.95); }
  .peek-glass :is(.peek-meta, .peek-empty) { color: rgba(255,255,255,0.5); }
  .peek-glass :is(.peek-progress, .peek-tracker, .peek-desc) { color: rgba(255,255,255,0.78); }
  .peek-glass .peek-bar { background: rgba(255,255,255,0.15); }
  .peek-glass .peek-bar > span { background: rgba(255,255,255,0.85); }
  .peek-glass .peek-genre { background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.8); border: 1px solid rgba(255,255,255,0.16); }
  .peek-desc {
    font-size: var(--text-sm); color: var(--text-secondary); line-height: var(--leading-relaxed, 1.5);
    display: -webkit-box; -webkit-line-clamp: 7; line-clamp: 7; -webkit-box-orient: vertical; overflow: hidden;
  }
  .peek-empty { font-size: var(--text-xs); color: var(--text-faint); }
  @keyframes peekIn { from { opacity: 0; transform: translateY(4px) } to { opacity: 1; transform: none } }
</style>
