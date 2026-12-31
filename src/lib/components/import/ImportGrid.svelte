<script lang="ts" generics="F extends string">
  import { untrack } from "svelte";
  import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
  import { errorToast } from "#lib/state/notifications.svelte.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import type { ImportItem, ImportOutcome, ImportPlan } from "#lib/server-adapters/types.ts";
  import Thumbnail from "#lib/components/shared/manga/Thumbnail.svelte";
  import type { ImportTag } from "./plans.ts";

  type Tab = { id: F | null; label: string; count: number };

  interface Props {
    jobId: string;
    by: "plan" | "outcome";
    tabs: Tab[];
    tag: (item: ImportItem) => ImportTag;
    // Changes whenever the items may have changed, so the grid reloads.
    version: string | number;
  }
  let { jobId, by, tabs, tag, version }: Props = $props();

  const PAGE = 60;

  let filter  = $state<F | null>(null);
  let items   = $state<ImportItem[]>([]);
  let total   = $state(0);
  let loading = $state(false);

  $effect(() => {
    void version;
    const f = filter;
    untrack(() => load(f, true));
  });

  async function load(f: F | null, reset: boolean) {
    loading = true;
    try {
      const page = await tsunagu.importItems(jobId, {
        plan: by === "plan" ? (f as ImportPlan | null) ?? undefined : undefined,
        outcome: by === "outcome" ? (f as ImportOutcome | null) ?? undefined : undefined,
        offset: reset ? 0 : items.length,
        limit: reset ? Math.max(PAGE, items.length) : PAGE,
      });
      if (f !== filter) return;
      items = reset ? page.items : [...items, ...page.items];
      total = page.total;
    } catch (e) {
      errorToast(t("import.review.itemsFailed"), e);
    } finally {
      loading = false;
    }
  }
</script>

<div class="tabs" role="tablist">
  {#each tabs.filter(tb => tb.id === null || tb.count > 0) as tb (tb.id)}
    <button class="tab" class:on={filter === tb.id} role="tab" aria-selected={filter === tb.id} onclick={() => (filter = tb.id)}>
      {tb.label}<span class="count">{tb.count}</span>
    </button>
  {/each}
</div>

<ul class="grid">
  {#each items as it (it.index)}
    {@const tg = tag(it)}
    <li class="cell" class:dim={tg?.tone === "bad"}>
      <div class="art">
        <Thumbnail src={it.coverUrl} contentType={it.contentType} class="cover-img" width={112} />
      </div>
      <span class="name" title={it.title}>{it.title}</span>
      {#if tg}<span class="tag tag-{tg.tone}">{tg.text}</span>{/if}
    </li>
  {/each}
</ul>

{#if items.length < total}
  <button class="more" disabled={loading} onclick={() => load(filter, false)}>
    {loading ? t("common.loading") : t("import.review.more", { count: total - items.length })}
  </button>
{/if}

<style>
  .tabs { display: flex; flex-wrap: wrap; gap: 4px; }
  .tab { display: inline-flex; align-items: center; gap: 8px; height: 28px; padding: 0 12px; border: 1px solid transparent; border-radius: var(--radius-md); background: none; color: var(--text-muted); font-family: var(--font-sans); font-size: var(--text-sm); cursor: pointer; transition: color var(--t-base), background var(--t-base), border-color var(--t-base); }
  .tab:hover { color: var(--text-primary); }
  .tab.on { color: var(--text-primary); background: var(--bg-raised); border-color: var(--edge-dim); }
  .count { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); font-variant-numeric: tabular-nums; }

  .grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(100px, 1fr)); gap: 20px 12px; }
  .cell { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
  .art { display: grid; aspect-ratio: 2 / 3; border-radius: var(--radius-md); overflow: hidden; background: var(--bg-raised); box-shadow: inset 0 0 0 1px var(--edge-dim); margin-bottom: 4px; }
  .art :global(.cover-img) { width: 100%; height: 100%; object-fit: cover; }
  .cell.dim .art { opacity: 0.4; }
  .name { font-size: var(--text-sm); line-height: var(--leading-snug); color: var(--text-secondary); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .tag { font-size: var(--text-xs); line-height: var(--leading-snug); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tag-quiet { color: var(--text-faint); }
  .tag-warn { color: var(--color-warning); }
  .tag-bad { color: var(--color-error); }

  .more { align-self: center; height: 32px; padding: 0 16px; border-radius: var(--radius-md); border: 1px solid var(--edge-dim); background: none; color: var(--text-muted); font-size: var(--text-sm); cursor: pointer; transition: color var(--t-base), border-color var(--t-base); }
  .more:hover:not(:disabled) { color: var(--text-primary); border-color: var(--edge-strong); }
</style>
