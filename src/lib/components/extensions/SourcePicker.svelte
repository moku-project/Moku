<script lang="ts">
  import { ArrowRight, CircleNotch } from "phosphor-svelte";
  import ExtensionIcon from "#lib/components/extensions/ExtensionIcon.svelte";
  import { LANG_ALL, canonicalLang, langBadge } from "#lib/core/lang.ts";
  import { settingsState } from "#lib/state/settings.svelte.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import type { Source } from "#lib/types/index.ts";

  interface Props {
    sources:   Source[];
    loading:   boolean;
    emptyText: string;
    activeId?: string | null;
    onPick:    (source: Source) => void;
  }
  let { sources, loading, emptyText, activeId = null, onPick }: Props = $props();

  const preferred = $derived(canonicalLang(settingsState.settings.preferredExtensionLang));
  const langs = $derived.by(() => {
    const rank = (l: string) => l === preferred ? 0 : l === "en" ? 1 : 2;
    return [...new Set(sources.map(s => s.lang))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  });

  let picked = $state<string | null>(null);
  // Opens on the preferred language when there's a choice, and falls back the same way when the sources change under a pick.
  const lang = $derived(
    picked === LANG_ALL || (picked && langs.includes(picked)) ? picked
      : langs.length > 1 && langs.includes(preferred) ? preferred : LANG_ALL,
  );

  // Under All, a source in several languages is listed once, in the first of them.
  const visible = $derived.by(() => {
    if (lang !== LANG_ALL) return sources.filter(s => s.lang === lang);
    const byName = new Map<string, Source>();
    for (const s of sources) {
      const cur = byName.get(s.name);
      if (!cur || langs.indexOf(s.lang) < langs.indexOf(cur.lang)) byName.set(s.name, s);
    }
    return [...byName.values()];
  });

  let strip: HTMLDivElement | undefined = $state();
  let overflow = $state(false);

  $effect(() => {
    const el = strip;
    void langs.length;
    if (!el) { overflow = false; return; }
    const measure = () => { overflow = el.scrollWidth > el.clientWidth + 1; };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  });

  // Steps to the next chip cut off on that side.
  function scrollStrip(dir: -1 | 1) {
    if (!strip) return;
    const chips = Array.from(strip.children) as HTMLElement[];
    if (dir === 1) {
      const viewEnd = strip.scrollLeft + strip.clientWidth;
      const next = chips.find(c => c.offsetLeft + c.offsetWidth > viewEnd + 2);
      if (next) strip.scrollTo({ left: next.offsetLeft, behavior: "smooth" });
    } else {
      const prev = chips.findLast(c => c.offsetLeft < strip!.scrollLeft - 2);
      if (prev) strip.scrollTo({ left: prev.offsetLeft + prev.offsetWidth - strip.clientWidth, behavior: "smooth" });
    }
  }
</script>

{#if loading}
  <div class="centered"><CircleNotch size={16} weight="light" class="anim-spin" style="color:var(--text-faint)" /></div>
{:else if sources.length === 0}
  <div class="centered"><span class="hint">{emptyText}</span></div>
{:else}
  {#if langs.length > 1}
    <div class="lang-bar">
      {#if overflow}<button class="lang-nav" onclick={() => scrollStrip(-1)}>‹</button>{/if}
      <div class="lang-chips" bind:this={strip}>
        <button class="lang-chip" class:active={lang === LANG_ALL} onclick={() => picked = LANG_ALL}>{t("common.all")}</button>
        {#each langs as l (l)}
          <button class="lang-chip" class:active={lang === l} onclick={() => picked = l}>{langBadge(l)}</button>
        {/each}
      </div>
      {#if overflow}<button class="lang-nav" onclick={() => scrollStrip(1)}>›</button>{/if}
    </div>
  {/if}
  <div class="list">
    {#each visible as src (src.id)}
      <button class="row" class:active={activeId === src.id} onclick={() => onPick(src)}>
        <div class="icon"><ExtensionIcon src={src.iconUrl} alt={src.name} class="source-picker-icon" size={36} /></div>
        <div class="info">
          <span class="name">{src.displayName}</span>
          <span class="meta">{src.isNsfw ? t("extensions.migrate.sourceMetaNsfw", { lang: langBadge(src.lang) }) : langBadge(src.lang)}</span>
        </div>
        <ArrowRight size={13} weight="light" class="source-picker-arrow" />
      </button>
    {/each}
  </div>
{/if}

<style>
  .centered { flex: 1; display: flex; align-items: center; justify-content: center; padding: var(--sp-8); }
  .hint { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }

  .lang-bar { display: flex; align-items: center; gap: var(--sp-1); padding: var(--sp-2); border-bottom: 1px solid var(--border-dim); flex-shrink: 0; }
  .lang-nav { display: flex; align-items: center; justify-content: center; width: 22px; height: 22px; flex-shrink: 0; border-radius: var(--radius-sm); border: 1px solid var(--border-dim); background: none; color: var(--text-faint); font-size: 15px; line-height: 1; cursor: pointer; transition: color var(--t-base), background var(--t-base); }
  .lang-nav:hover { color: var(--text-muted); background: var(--bg-raised); }
  .lang-chips { display: flex; align-items: center; gap: var(--sp-1); flex: 1; min-width: 0; overflow-x: auto; scrollbar-width: none; }
  .lang-chips::-webkit-scrollbar { display: none; }
  .lang-chip { font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); padding: 3px 8px; border-radius: var(--radius-sm); border: 1px solid var(--border-dim); background: none; color: var(--text-faint); cursor: pointer; white-space: nowrap; flex-shrink: 0; transition: color var(--t-base), border-color var(--t-base), background var(--t-base); }
  .lang-chip:hover { color: var(--text-muted); background: var(--bg-raised); }
  .lang-chip.active { color: var(--accent-fg); border-color: var(--accent-dim); background: var(--accent-muted); }

  .list { flex: 1; overflow-y: auto; padding: var(--sp-2); display: flex; flex-direction: column; gap: 1px; }
  .row { display: flex; align-items: center; gap: var(--sp-3); padding: 8px var(--sp-3); border-radius: var(--radius-md); border: 1px solid transparent; background: none; text-align: left; width: 100%; cursor: pointer; transition: background var(--t-fast), border-color var(--t-fast); }
  .row:hover { background: var(--bg-raised); border-color: var(--border-dim); }
  .row.active { background: var(--accent-muted); border-color: var(--accent-dim); }
  .icon { width: 36px; height: 36px; border-radius: var(--radius-md); overflow: hidden; flex-shrink: 0; background: var(--bg-raised); border: 1px solid var(--border-dim); }
  :where(.icon) :global(.source-picker-icon) { width: 100%; height: 100%; object-fit: cover; }
  .info { flex: 1; display: flex; flex-direction: column; gap: 2px; overflow: hidden; }
  .name { font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .meta { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }
  :where(.row) :global(.source-picker-arrow) { color: var(--text-faint); opacity: 0; transition: opacity var(--t-base); flex-shrink: 0; }
  .row:hover :global(.source-picker-arrow) { opacity: 1; }
</style>
