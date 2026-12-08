<script lang="ts">
  import { onMount } from "svelte";
  import { X, ArrowUp, ArrowDown, Plus, Warning, CircleNotch } from "phosphor-svelte";
  import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
  import ExtensionIcon from "#lib/components/extensions/ExtensionIcon.svelte";
  import Thumbnail from "#lib/components/shared/manga/Thumbnail.svelte";
  import { addToast } from "#lib/state/notifications.svelte.ts";
  import type { Extension, MediaSource } from "#lib/server-adapters/types.ts";
  import { t } from "#lib/i18n/index.svelte.ts";

  let { mediaId, title, sources, onChanged, onAddSource, onSplit, onClose }: {
    mediaId:     string;
    title:       string;
    sources:     MediaSource[];
    /** A source changed; the title's chapters and details need reloading. */
    onChanged:   () => void | Promise<void>;
    onAddSource: () => void;
    /** A source became a title of its own. */
    onSplit:     (newMediaId: string) => void;
    onClose:     () => void;
  } = $props();

  let icons     = $state<Record<string, string | null>>({});
  let busy      = $state<string | null>(null);
  let confirm   = $state<{ id: string; action: "remove" | "split" } | null>(null);

  onMount(() => {
    tsunagu.installedExtensions()
      .then((exts: Extension[]) => { icons = Object.fromEntries(exts.map(e => [e.packageName ?? e.id, e.iconUrl ?? null])); })
      .catch(() => {});
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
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
          <li class="source-row" class:source-active={s.active}>
            <Thumbnail src={s.coverUrl} alt={s.title || title} class="source-cover" />
            <div class="source-info">
              <span class="source-name">
                <ExtensionIcon src={icons[s.packageName] ?? null} alt={s.extensionName} class="source-icon" size={14} />
                {s.kind === "local" ? t("series.sources.localLibrary") : s.extensionName}
                {#if s.active}<span class="tag tag-active">{t("series.sources.active")}</span>
                {:else}<span class="tag">{t("series.sources.fallback", { n: i })}</span>{/if}
              </span>
              <span class="source-meta">
                {t("series.sources.chapters", { count: s.chapterCount })}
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
                <button class="act act-danger" onclick={() => confirm?.action === "remove" ? run(s.id, () => tsunagu.removeMediaSource(s.id)) : split(s)}>
                  {confirm.action === "remove" ? t("series.sources.remove") : t("series.sources.split")}
                </button>
                <button class="act" onclick={() => confirm = null}>{t("common.cancel")}</button>
              </div>
            {:else}
              <div class="actions">
                {#if !s.active}
                  <button class="act" disabled={!!busy || !s.available} onclick={() => run(s.id, () => tsunagu.setActiveMediaSource(s.id))}>{t("series.sources.makeActive")}</button>
                {/if}
                <button class="icon" disabled={!!busy || i === 0} onclick={() => move(i, -1)} aria-label={t("series.sources.moveUp")} title={t("series.sources.moveUp")}><ArrowUp size={12} /></button>
                <button class="icon" disabled={!!busy || i === sources.length - 1} onclick={() => move(i, 1)} aria-label={t("series.sources.moveDown")} title={t("series.sources.moveDown")}><ArrowDown size={12} /></button>
                {#if sources.length > 1}
                  <button class="act" disabled={!!busy} onclick={() => confirm = { id: s.id, action: "split" }}>{t("series.sources.split")}</button>
                  <button class="act act-danger" disabled={!!busy} onclick={() => confirm = { id: s.id, action: "remove" }}>{t("series.sources.remove")}</button>
                {/if}
              </div>
            {/if}
          </li>
        {/each}
      </ol>
    </div>

    <div class="footer">
      <button class="add-btn" disabled={!!busy} onclick={onAddSource}><Plus size={12} weight="bold" /> {t("series.sources.add")}</button>
    </div>
  </div>
</div>

<style>
  .backdrop {
    position: fixed; inset: 0; z-index: var(--z-modal);
    background: rgba(0,0,0,0.6);
    display: flex; align-items: center; justify-content: center;
    animation: fadeIn 0.1s ease both;
  }
  .modal {
    display: flex; flex-direction: column;
    width: 560px; max-width: calc(100vw - var(--sp-6));
    max-height: 85vh;
    background: var(--bg-surface); border: 1px solid var(--border-base);
    border-radius: var(--radius-xl); overflow: hidden;
    box-shadow: 0 0 0 1px var(--border-dim), 0 24px 64px rgba(0,0,0,0.6);
    animation: scaleIn 0.15s ease both;
  }
  .content-header { display: flex; align-items: center; gap: var(--sp-3); padding: var(--sp-4) var(--sp-5); border-bottom: 1px solid var(--border-dim); }
  .title-block { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
  .title { font-size: var(--text-sm); color: var(--text-primary); }
  .subtitle { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .close-btn { background: none; border: none; color: var(--text-faint); cursor: pointer; padding: 4px; border-radius: var(--radius-sm); display: flex; }
  .close-btn:hover { color: var(--text-primary); background: var(--bg-raised); }
  .content-body { flex: 1; overflow-y: auto; padding: var(--sp-4) var(--sp-5); display: flex; flex-direction: column; gap: var(--sp-3); }
  .hint { margin: 0; font-size: var(--text-xs); color: var(--text-faint); line-height: var(--leading-base); }
  .source-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: var(--sp-2); }
  .source-row { display: flex; align-items: center; gap: var(--sp-3); padding: var(--sp-2) var(--sp-3); border: 1px solid var(--border-dim); border-radius: var(--radius-md); background: var(--bg-raised); }
  .source-active { border-color: var(--accent-dim); }
  :where(.source-row) :global(.source-icon) { border-radius: var(--radius-sm); flex-shrink: 0; }
  :where(.source-row) :global(.source-cover) { width: 36px; height: 52px; object-fit: cover; border-radius: var(--radius-sm); flex-shrink: 0; background: var(--bg-surface); }
  .source-info { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
  .source-name { font-size: var(--text-xs); color: var(--text-secondary); display: flex; align-items: center; gap: var(--sp-2); }
  .source-meta { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .source-warn { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--warning, var(--text-muted)); display: flex; align-items: center; gap: 4px; }
  .tag { font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); padding: 1px 6px; border-radius: var(--radius-full); border: 1px solid var(--border-dim); color: var(--text-faint); }
  .tag-active { background: var(--accent-muted); border-color: var(--accent-dim); color: var(--accent-fg); }
  .actions, .confirm { display: flex; align-items: center; gap: 4px; flex-shrink: 0; }
  .confirm-text { font-size: var(--text-2xs); color: var(--text-muted); max-width: 180px; line-height: var(--leading-snug); }
  .act { font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); padding: 3px 8px; border-radius: var(--radius-sm); border: 1px solid var(--border-dim); background: none; color: var(--text-muted); cursor: pointer; white-space: nowrap; }
  .act:hover:not(:disabled) { color: var(--text-primary); border-color: var(--border-strong); }
  .act-danger:hover:not(:disabled) { color: var(--color-error, #e5484d); border-color: var(--color-error, #e5484d); }
  .icon { display: flex; padding: 4px; border-radius: var(--radius-sm); border: 1px solid var(--border-dim); background: none; color: var(--text-muted); cursor: pointer; }
  .act:disabled, .icon:disabled, .add-btn:disabled { opacity: 0.4; cursor: default; }
  .footer { display: flex; justify-content: flex-end; padding: var(--sp-3) var(--sp-5); border-top: 1px solid var(--border-dim); }
  .add-btn { display: flex; align-items: center; gap: var(--sp-1); font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); padding: 6px 14px; border-radius: var(--radius-md); background: var(--accent-muted); color: var(--accent-fg); border: 1px solid var(--accent-dim); cursor: pointer; }
</style>
