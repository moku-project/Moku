<script lang="ts">
  import { onMount } from "svelte";
  import { X, ArrowUp, ArrowDown, Plus, Warning, CircleNotch, DotsThree, ArrowsSplit, Trash } from "phosphor-svelte";
  import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
  import ExtensionIcon from "#lib/components/extensions/ExtensionIcon.svelte";
  import Thumbnail from "#lib/components/shared/manga/Thumbnail.svelte";
  import ContextMenu from "#lib/components/shared/ui/ContextMenu.svelte";
  import { addToast } from "#lib/state/notifications.svelte.ts";
  import type { Extension, MediaSource } from "#lib/server-adapters/types.ts";
  import { t } from "#lib/i18n/index.svelte.ts";

  let { mediaId, title, sources, onChanged, onAddSource, onSplit, onClose }: {
    mediaId:     string;
    title:       string;
    sources:     MediaSource[];
    onChanged:   () => void | Promise<void>;
    onAddSource: () => void;
    onSplit:     (newMediaId: string) => void;
    onClose:     () => void;
  } = $props();

  let icons     = $state<Record<string, string | null>>({});
  let busy      = $state<string | null>(null);
  let confirm   = $state<{ id: string; action: "remove" | "split" } | null>(null);
  let menu      = $state<{ x: number; y: number; source: MediaSource } | null>(null);

  onMount(() => {
    tsunagu.installedExtensions()
      .then((exts: Extension[]) => { icons = Object.fromEntries(exts.map(e => [e.packageName ?? e.id, e.iconUrl ?? null])); })
      .catch(() => {});
    // An open menu takes Escape first, so one press doesn't close both.
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !menu) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function run(id: string, fn: () => Promise<unknown>) {
    busy = id;
    try {
      await fn();
      await onChanged();
    } catch (e) {
      addToast({ kind: "error", title: t("series.sources.failed"), body: e instanceof Error ? e.message : String(e) });
    } finally {
      busy = null;
      confirm = null;
    }
  }

  function move(i: number, dir: -1 | 1) {
    const order = sources.map(s => s.id);
    const j = i + dir;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    void run(sources[i].id, () => tsunagu.reorderMediaSources(mediaId, order));
  }

  function split(s: MediaSource) {
    busy = s.id;
    tsunagu.splitMediaSource(s.id)
      .then((id) => { onSplit(id); return onChanged(); })
      .catch((e) => addToast({ kind: "error", title: t("series.sources.failed"), body: e instanceof Error ? e.message : String(e) }))
      .finally(() => { busy = null; confirm = null; });
  }

  function onBackdrop(e: MouseEvent) {
    if (e.target === e.currentTarget) onClose();
  }

  function openMenu(e: MouseEvent, source: MediaSource) {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    menu = { x: r.left, y: r.bottom + 4, source };
  }
</script>

<div class="backdrop" role="presentation" tabindex="-1" onmousedown={onBackdrop}>
  <div class="modal" role="dialog" aria-modal="true" aria-label={t("series.sources.title")}>
    <div class="content-header">
      <div class="title-block">
        <span class="title">{t("series.sources.title")}</span>
        <span class="subtitle">{title}</span>
      </div>
      <button class="close-btn" onclick={onClose} aria-label={t("common.close")}>
        <X size={16} weight="light" />
      </button>
    </div>

    <div class="content-body">
      <p class="hint">{t("series.sources.hint")}</p>

      <ol class="source-list">
        {#each sources as s, i (s.id)}
          <li class="source-row">
            <Thumbnail src={s.coverUrl} alt={s.title || title} class="source-cover" />
            <div class="source-info">
              <span class="source-name">
                <ExtensionIcon src={icons[s.packageName] ?? null} alt="" class="source-icon" size={14} />
                <span class="source-name-text">{s.kind === "local" ? t("series.sources.localLibrary") : s.extensionName}</span>
              </span>
              <span class="source-meta">
                <span class:status-active={s.active}>{s.active ? t("series.sources.active") : t("series.sources.fallback", { n: i })}</span>
                · {t("series.sources.chapters", { count: s.chapterCount })}
                {#if s.title && s.title !== title} · {s.title}{/if}
              </span>
              {#if !s.available && s.kind !== "local"}
                <span class="source-warn"><Warning size={11} weight="fill" /> {s.extensionRemovedAt ? t("series.sources.removed") : t("series.sources.notInstalled")}</span>
              {/if}
            </div>

            {#if busy === s.id}
              <CircleNotch size={14} weight="light" class="anim-spin" />
            {:else if confirm?.id === s.id}
              <div class="confirm">
                <span class="confirm-text">{confirm.action === "remove" ? t("series.sources.confirmRemove") : t("series.sources.confirmSplit")}</span>
                <button class="act" onclick={() => confirm = null}>{t("common.cancel")}</button>
                <button class="act act-danger" onclick={() => confirm?.action === "remove" ? run(s.id, () => tsunagu.removeMediaSource(s.id)) : split(s)}>
                  {confirm.action === "remove" ? t("series.sources.remove") : t("series.sources.split")}
                </button>
              </div>
            {:else if sources.length > 1}
              <div class="actions">
                {#if !s.active}
                  <button class="act" disabled={!!busy || !s.available} onclick={() => run(s.id, () => tsunagu.setActiveMediaSource(s.id))}>{t("series.sources.makeActive")}</button>
                {/if}
                <button class="icon" disabled={!!busy || i === 0} onclick={() => move(i, -1)} aria-label={t("series.sources.moveUp")} title={t("series.sources.moveUp")}><ArrowUp size={13} /></button>
                <button class="icon" disabled={!!busy || i === sources.length - 1} onclick={() => move(i, 1)} aria-label={t("series.sources.moveDown")} title={t("series.sources.moveDown")}><ArrowDown size={13} /></button>
                <button class="icon" disabled={!!busy} onclick={(e) => openMenu(e, s)} aria-label={t("common.more")} title={t("common.more")}><DotsThree size={15} weight="bold" /></button>
              </div>
            {/if}
          </li>
        {/each}
      </ol>
    </div>

    <div class="footer">
      <button class="add-btn" disabled={!!busy} onclick={onAddSource}><Plus size={12} /> {t("series.sources.add")}</button>
    </div>
  </div>
</div>

{#if menu}
  {@const s = menu.source}
  <ContextMenu x={menu.x} y={menu.y} onClose={() => menu = null} items={[
    { label: t("series.sources.split"), icon: ArrowsSplit, onClick: () => confirm = { id: s.id, action: "split" } },
    { label: t("series.sources.remove"), icon: Trash, danger: true, onClick: () => confirm = { id: s.id, action: "remove" } },
  ]} />
{/if}

<style>
  .backdrop {
    position: fixed; inset: 0; z-index: var(--z-modal);
    background: rgba(0,0,0,0.6);
    display: flex; align-items: center; justify-content: center;
    animation: fadeIn 0.1s ease both;
  }
  .modal {
    display: flex; flex-direction: column;
    width: 520px; max-width: calc(100% - var(--sp-6));
    max-height: calc(100% - var(--sp-8));
    background: var(--bg-surface); border: 1px solid var(--border-base);
    border-radius: var(--radius-xl); overflow: hidden;
    box-shadow: 0 24px 64px rgba(0,0,0,0.5);
    animation: scaleIn 0.15s ease both;
  }
  .content-header { display: flex; align-items: center; gap: var(--sp-3); padding: var(--sp-4) var(--sp-5); border-bottom: 1px solid var(--border-dim); }
  .title-block { display: flex; flex-direction: column; gap: 3px; flex: 1; min-width: 0; }
  .title { font-size: var(--text-base); font-weight: var(--weight-medium); color: var(--text-primary); }
  .subtitle { font-size: var(--text-xs); color: var(--text-faint); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .close-btn { background: none; border: none; color: var(--text-faint); cursor: pointer; padding: 4px; border-radius: var(--radius-sm); display: flex; }
  .close-btn:hover { color: var(--text-primary); background: var(--bg-raised); }

  .content-body { flex: 1; min-height: 0; overflow-y: auto; padding: var(--sp-4) var(--sp-5); display: flex; flex-direction: column; gap: var(--sp-4); }
  .hint { margin: 0; font-size: var(--text-xs); color: var(--text-faint); line-height: var(--leading-base); }

  .source-list { list-style: none; margin: 0; padding: 0; border: 1px solid var(--border-dim); border-radius: var(--radius-md); overflow: hidden; }
  .source-row { display: flex; align-items: center; flex-wrap: wrap; gap: var(--sp-3); padding: var(--sp-3); background: var(--bg-raised); }
  .source-row + .source-row { border-top: 1px solid var(--border-dim); }
  :where(.source-row) :global(.source-cover) { width: 34px; height: 50px; object-fit: cover; border-radius: var(--radius-sm); flex-shrink: 0; background: var(--bg-surface); }
  :where(.source-row) :global(.source-icon) { border-radius: 3px; flex-shrink: 0; object-fit: cover; }
  .source-info { display: flex; flex-direction: column; gap: 4px; flex: 1; min-width: 160px; }
  .source-name { display: flex; align-items: center; gap: var(--sp-2); min-width: 0; }
  .source-name-text { font-size: var(--text-sm); color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .source-meta { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .status-active { color: var(--accent-fg); }
  .source-warn { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--color-warning, #d97706); display: flex; align-items: center; gap: 4px; }

  .actions, .confirm { display: flex; align-items: center; gap: 2px; flex-shrink: 0; margin-left: auto; }
  .confirm { gap: var(--sp-2); }
  .confirm-text { font-size: var(--text-xs); color: var(--text-muted); max-width: 200px; line-height: var(--leading-snug); }
  .act { font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); padding: 4px 8px; border-radius: var(--radius-sm); border: none; background: none; color: var(--text-muted); cursor: pointer; white-space: nowrap; transition: color var(--t-fast), background var(--t-fast); }
  .act:hover:not(:disabled) { color: var(--text-primary); background: var(--bg-overlay); }
  .act-danger { color: var(--color-error); }
  .act-danger:hover:not(:disabled) { color: var(--color-error); background: var(--color-error-bg); }
  .icon { display: flex; align-items: center; justify-content: center; width: 26px; height: 26px; border-radius: var(--radius-sm); border: none; background: none; color: var(--text-faint); cursor: pointer; transition: color var(--t-fast), background var(--t-fast); }
  .icon:hover:not(:disabled) { color: var(--text-primary); background: var(--bg-overlay); }
  .icon:focus, .act:focus { outline: none; }
  .icon:focus-visible, .act:focus-visible { outline: 1px solid var(--border-strong); outline-offset: 1px; }
  .act:disabled, .icon:disabled, .add-btn:disabled { opacity: 0.35; cursor: default; }

  .footer { display: flex; justify-content: flex-end; padding: var(--sp-3) var(--sp-5); border-top: 1px solid var(--border-dim); }
  .add-btn { display: flex; align-items: center; gap: 6px; font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); padding: 6px 12px; border-radius: var(--radius-md); background: var(--accent-muted); color: var(--accent-fg); border: 1px solid var(--accent-dim); cursor: pointer; transition: filter var(--t-fast); }
  .add-btn:hover:not(:disabled) { filter: brightness(1.15); }
</style>
