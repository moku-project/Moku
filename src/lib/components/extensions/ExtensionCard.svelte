<script lang="ts">
  import { CircleNotch, CaretRight, CaretDown, Books, GearSix } from "phosphor-svelte";
  import { contentTypeIcon } from "#lib/components/shared/contentTypes.ts";
  import ExtensionIcon from "#lib/components/extensions/ExtensionIcon.svelte";
  import SourceCheckStatus from "#lib/components/extensions/SourceCheckStatus.svelte";
  import type { SourceCheck } from "#lib/state/sourceChecks.svelte.ts";
  import type { Extension } from "#lib/server-adapters/types.ts";
  import { langBadge } from "#lib/core/lang.ts";
  import { pressOnKey } from "#lib/core/ui/pressable.ts";
  import { t } from "#lib/i18n/index.svelte.ts";


  type SourceEntry = { id: string; displayName: string };

  interface Props {
    base:         string;
    primary:      Extension;
    variants:     Extension[];
    expanded:     boolean;
    working:      Set<string>;
    anims:        boolean;
    sources:      SourceEntry[];
    libraryCount: number;
    checks:       Record<string, SourceCheck>;
    checking:     ReadonlySet<string>;
    onCheck:      (ext: Extension) => void;
    onToggle:     (base: string) => void;
    onMutate:     (pkgName: string, op: "install" | "update" | "uninstall") => void;
    onLibrary:    (pkgName: string, extensionName: string, iconUrl: string) => void;
    onSettings:   () => void;
  }

  let { base, primary, variants, expanded, working, anims, sources, libraryCount, checks, checking, onCheck, onToggle, onMutate, onLibrary, onSettings }: Props = $props();

  const clickable = $derived(primary.installed);

  const hasVariants = $derived(variants.length > 0);

  const CtIcon = $derived(contentTypeIcon(primary.contentType));
</script>

<div class="group">
  {#snippet settingsBtn()}
    <button class="settings-btn" title={t("extensions.library.settings")} aria-label={t("extensions.library.settings")}
      onclick={(e) => { e.stopPropagation(); onSettings(); }}>
      <GearSix size={14} weight="bold" />
    </button>
  {/snippet}

  {#snippet rowBody()}
    <ExtensionIcon src={primary.iconUrl} alt={primary.name} class="icon" />
    <div class="info">
      <span class="name">{base}</span>
      <span class="meta">
        <span class="type-tag" title={primary.contentType}>
          <CtIcon size={10} weight="regular" />
        </span>
        <span class="lang-tag">{langBadge(primary.lang)}</span>
        {#if primary.installed}
          <span class="lib-badge" class:lib-badge-empty={libraryCount === 0}>
            <Books size={10} weight={libraryCount > 0 ? "fill" : "regular"} />
            {libraryCount > 0 ? libraryCount : 0}
            
          </span>
        {/if}
        v{primary.version}
        {#if primary.installed}
          <SourceCheckStatus check={checks[primary.id]} running={checking.has(primary.id)} onCheck={() => onCheck(primary)} />
        {/if}
      </span>
    </div>

    {#if working.has(primary.packageName)}
      <CircleNotch size={14} weight="light" class="anim-spin" style="color:var(--text-faint)" />
    {:else if primary.needsUpdate}
      <div class="row-actions">
        {@render settingsBtn()}
        <button class="action-btn"     onclick={(e) => { e.stopPropagation(); onMutate(primary.packageName, "update"); }}>{t("common.update")}</button>
        <button class="action-btn-dim" onclick={(e) => { e.stopPropagation(); onMutate(primary.packageName, "uninstall"); }}>{t("common.remove")}</button>
      </div>
    {:else if primary.installed}
      <div class="row-actions">
        {@render settingsBtn()}
        <button class="action-btn-dim" onclick={(e) => { e.stopPropagation(); onMutate(primary.packageName, "uninstall"); }}>{t("common.remove")}</button>
      </div>
    {:else}
      <button class="action-btn" onclick={() => onMutate(primary.packageName, "install")}>{t("common.install")}</button>
    {/if}

    {#if hasVariants}
      <button class="expand-btn" onclick={(e) => { e.stopPropagation(); onToggle(base); }} title={t("extensions.card.languages", { count: variants.length + 1 })}>
        {#if expanded}<CaretDown size={12} weight="light" />{:else}<CaretRight size={12} weight="light" />{/if}
        <span class="expand-count">{variants.length + 1}</span>
      </button>
    {/if}
  {/snippet}

  {#if clickable}
    <div class="row row-clickable" role="button" tabindex="0" onclick={() => onLibrary(primary.packageName, base, primary.iconUrl ?? '')} onkeydown={pressOnKey}>
      {@render rowBody()}
    </div>
  {:else}
    <div class="row">{@render rowBody()}</div>
  {/if}

  {#if expanded && hasVariants}
    <div class="variants" class:variants-anim={anims}>
      {#each variants as v}
        <div class="variant-row">
          <span class="lang-tag">{langBadge(v.lang)}</span>
          <span class="variant-name">{v.name}</span>
          <span class="variant-version">v{v.version}</span>
          {#if v.needsUpdate}<span class="update-badge-small">↑</span>{/if}
          {#if v.installed}
            <SourceCheckStatus check={checks[v.id]} running={checking.has(v.id)} onCheck={() => onCheck(v)} />
          {/if}
          <div class="variant-actions">
            {#if working.has(v.packageName)}
              <CircleNotch size={14} weight="light" class="anim-spin" style="color:var(--text-faint)" />
            {:else if v.needsUpdate}
              <button class="action-btn" onclick={() => onMutate(v.packageName, "update")}>{t("common.update")}</button>
            {:else if v.installed}
              <button class="action-btn-dim" onclick={() => onMutate(v.packageName, "uninstall")}>{t("common.remove")}</button>
            {:else}
              <button class="action-btn" onclick={() => onMutate(v.packageName, "install")}>{t("common.install")}</button>
            {/if}
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>

<style>
  .group { display: flex; flex-direction: column; }
  .row { display: flex; align-items: center; gap: var(--sp-3); padding: 8px var(--sp-3); border-radius: var(--radius-md); border: 2px solid transparent; transition: background var(--t-fast), border-color var(--t-fast); width: 100%; text-align: left; background: none; }
  .row:hover { background: var(--bg-raised); border-color: var(--edge-dim); }
  .row-clickable { cursor: pointer; }
  :where(.row) :global(.icon) { width: 32px; height: 32px; border-radius: var(--radius-md); object-fit: cover; flex-shrink: 0; background: var(--bg-raised); }
  .info { flex: 1; display: flex; flex-direction: column; gap: 2px; overflow: hidden; min-width: 0; }
  .name { font-size: var(--text-base); font-weight: var(--weight-medium); color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .meta { display: flex; align-items: center; gap: var(--sp-2); font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }
  .lang-tag { background: var(--bg-overlay); border: 2px solid var(--edge-dim); border-radius: var(--radius-sm); padding: 1px 5px; font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-muted); letter-spacing: var(--tracking-wider); }
  .type-tag { display: inline-flex; align-items: center; justify-content: center; background: var(--bg-overlay); border: 2px solid var(--edge-dim); border-radius: var(--radius-sm); padding: 2px 4px; color: var(--text-faint); flex-shrink: 0; }
  .lib-badge { display: inline-flex; align-items: center; gap: 4px; font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); padding: 2px 7px; border-radius: var(--radius-sm); border: 2px solid var(--edge-accent-dim); background: var(--accent-muted); color: var(--accent-fg); flex-shrink: 0; }
  .lib-badge-empty { border-color: var(--edge-dim); background: var(--bg-overlay); color: var(--text-faint); }
  .update-badge-small { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--accent-fg); flex-shrink: 0; }
  .row-actions { display: flex; align-items: center; gap: var(--sp-1); flex-shrink: 0; }
  .settings-btn { display: flex; align-items: center; justify-content: center; width: 26px; height: 26px; border-radius: var(--radius-md); color: var(--text-faint); transition: color var(--t-base), background var(--t-base); }
  .settings-btn:hover { color: var(--text-primary); background: var(--bg-overlay); }
  .action-btn { font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); padding: 4px 10px; border-radius: var(--radius-md); background: var(--accent-muted); color: var(--accent-fg); border: 2px solid var(--edge-accent-dim); cursor: pointer; flex-shrink: 0; transition: filter var(--t-base); }
  .action-btn:hover { filter: brightness(1.1); }
  .action-btn-dim { font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); padding: 4px 10px; border-radius: var(--radius-md); background: none; color: var(--text-faint); border: 2px solid var(--edge-dim); cursor: pointer; flex-shrink: 0; transition: color var(--t-base), border-color var(--t-base); }
  .action-btn-dim:hover { color: var(--color-error); border-color: var(--edge-error); }
  .expand-btn { display: flex; align-items: center; gap: 3px; padding: 4px 6px; border-radius: var(--radius-sm); color: var(--text-faint); flex-shrink: 0; transition: color var(--t-base), background var(--t-base); }
  .expand-btn:hover { color: var(--text-muted); background: var(--bg-overlay); }
  .expand-count { font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); }
  .variants { display: flex; flex-direction: column; gap: 1px; margin: 1px 0 2px calc(32px + var(--sp-3) + var(--sp-3)); padding-left: var(--sp-3); border-left: 1px solid var(--border-dim); }
  .variants-anim { animation: slideDown 0.18s var(--ease-out) backwards; }
  @keyframes slideDown { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }
  .variant-row { display: flex; align-items: center; gap: var(--sp-2); padding: 5px var(--sp-2); border-radius: var(--radius-md); transition: background var(--t-fast); }
  .variant-row:hover { background: var(--bg-raised); }
  .variant-name { flex: 1; font-size: var(--text-sm); color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .variant-version { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); flex-shrink: 0; }
  .variant-actions { display: flex; align-items: center; gap: var(--sp-1); flex-shrink: 0; }
</style>