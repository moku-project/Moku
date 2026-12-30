<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { CircleNotch, CaretUpDown, Check, ArrowCounterClockwise } from "phosphor-svelte";
  import Thumbnail from "#lib/components/shared/manga/Thumbnail.svelte";
  import Modal from "#lib/components/shared/ui/Modal.svelte";
  import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
  import { errorToast } from "#lib/state/notifications.svelte.ts";
  import { extensionsState } from "#lib/state/extensions.svelte.ts";
  import { t } from "#lib/i18n/index.svelte.ts";
  import { displayLang, langBadge } from "#lib/core/lang.ts";
  import type { SourcePreference } from "#lib/server-adapters/types.ts";
  import CloseButton from "#lib/components/shared/ui/CloseButton.svelte";

  export type SourceEntry = { id: string; displayName: string };
  type SourceRow = SourceEntry & { packageName?: string; enabled?: boolean; lang?: string };

  interface Props {
    packageName:   string;
    extensionName: string;
    iconUrl:       string;
    sources:       SourceEntry[];
    onClose:       () => void;
  }

  let { packageName, extensionName, iconUrl, sources, onClose }: Props = $props();

  let list        = $state<SourceRow[]>(untrack(() => sources));
  let listLoading = $state(true);
  let toggling    = $state<string | null>(null);
  let activeId    = $state<string | null>(null);
  let prefs        = $state<SourcePreference[]>([]);
  let loading      = $state(false);
  let loadError    = $state<string | null>(null);
  let saving       = $state<string | null>(null);
  let editKey      = $state<string | null>(null);
  let editValue    = $state("");
  let listOpen     = $state<string | null>(null);
  let closing      = $state(false);

  const activeSource = $derived(listLoading ? null : list.find((s) => s.id === activeId) ?? list[0] ?? null);
  const isLanguage   = (src: SourceRow) => src.packageName?.includes("#") ?? false;
  // Languages name the rows, unless two sources share one.
  const byLang       = $derived(new Set(list.map((s) => s.lang)).size === list.length && list.every((s) => s.lang));
  const rowLabel     = (src: SourceRow) => byLang ? displayLang(src.lang) : src.displayName;

  onMount(async () => {
    try {
      const found = await tsunagu.extensionSources(packageName);
      if (found.length) list = found.map((e) => ({ id: e.id, displayName: e.displayName, packageName: e.packageName, enabled: e.enabled, lang: e.lang }));
    } catch (e) {
      console.error(e);
    }
    listLoading = false;
  });

  async function setEnabled(src: SourceRow, enabled: boolean) {
    if (!src.packageName || toggling) return;
    toggling = src.id;
    try {
      src.enabled = (await tsunagu.setExtensionEnabled(src.packageName, enabled)).enabled;
      await extensionsState.load(true);
    } catch (e) {
      errorToast(t("extensions.sourceSettings.languageFailed"), e);
    } finally {
      toggling = null;
    }
  }

  $effect(() => {
    const src = activeSource;
    if (src) loadPrefs(src.id);
  });

  async function loadPrefs(extensionId: string) {
    loading   = true;
    loadError = null;
    prefs     = [];
    editKey   = null;
    listOpen  = null;
    try {
      prefs = await tsunagu.sourcePreferences(extensionId);
    } catch (e) {
      loadError = e instanceof Error ? e.message : t("extensions.sourceSettings.loadFailed");
    } finally {
      loading = false;
    }
  }

  async function send(key: string, value: string) {
    const src = activeSource;
    if (!src || saving) return;
    saving = key;
    try {
      prefs = await tsunagu.setSourcePreference(src.id, key, value);
    } catch (e) {
      errorToast(t("extensions.sourceSettings.saveFailed"), e);
    } finally {
      saving = null;
    }
  }

  function cleanSummary(p: SourcePreference): string | null {
    const s = (p.summary ?? "").trim();
    if (!s) return null;
    if (!s.includes("%s")) return s;
    return s.replace(/%s/g, listLabel(p, p.currentValue));
  }

  function listLabel(p: SourcePreference, val: string): string {
    const i = p.entryValues.indexOf(val);
    return i >= 0 ? (p.entries[i] ?? val) : val;
  }

  function parseMulti(val: string): string[] {
    try {
      const a = JSON.parse(val);
      return Array.isArray(a) ? a.map(String) : [];
    } catch {
      return [];
    }
  }

  function toggleMulti(p: SourcePreference, val: string) {
    const curr = parseMulti(p.currentValue);
    const next = curr.includes(val) ? curr.filter((v) => v !== val) : [...curr, val];
    send(p.key, JSON.stringify(next));
  }

  function openEdit(p: SourcePreference) {
    editKey   = p.key;
    editValue = p.currentValue ?? "";
  }
  function submitEdit(key: string) {
    send(key, editValue);
    editKey = null;
  }

  function resetPref(p: SourcePreference) {
    send(p.key, p.defaultValue ?? "");
  }
  function isDefault(p: SourcePreference): boolean {
    return (p.currentValue ?? "") === (p.defaultValue ?? "");
  }

  function dismiss() {
    closing = true;
    setTimeout(onClose, 200);
  }

  // Escape closes an open list before the modal.
  function onKeydown(e: KeyboardEvent) {
    if (e.key !== "Escape" || !listOpen) return;
    listOpen = null;
    e.stopPropagation();
  }
</script>

{#snippet prefText(pref: SourcePreference, summary: string | null)}
  <div class="pref-text">
    <span class="pref-title">{pref.title}</span>
    {#if summary}<span class="pref-summary">{summary}</span>{/if}
  </div>
{/snippet}

{#snippet prefHead(pref: SourcePreference, summary: string | null)}
  <div class="pref-head">
    {@render prefText(pref, summary)}
    {#if !isDefault(pref)}
      <button class="reset-btn" title={t("extensions.sourceSettings.resetToDefault")} onclick={() => resetPref(pref)}>
        <ArrowCounterClockwise size={11} weight="bold" />
      </button>
    {/if}
  </div>
{/snippet}

<Modal onClose={dismiss} leaving={closing}>
  <div class="modal" class:modal-wide={list.length > 1} class:modal-out={closing} role="dialog" aria-modal="true" aria-label={extensionName} tabindex="-1" onkeydown={onKeydown}>

    <div class="panel-header">
      <div class="ext-identity">
        {#if iconUrl}
          <Thumbnail src={iconUrl} alt={extensionName} class="ext-icon"
            onerror={(e) => ((e.target as HTMLImageElement).style.display = "none")} />
        {/if}
        <div class="ext-titles">
          <span class="ext-eyebrow">{t("extensions.sourceSettings.title")}</span>
          <span class="ext-name">{extensionName}</span>
        </div>
      </div>
      <CloseButton onclick={dismiss} />
    </div>

    <div class="body">
      {#if listLoading}
        <div class="center-state">
          <CircleNotch size={15} weight="light" class="anim-spin" style="color:var(--text-faint)" />
        </div>
      {:else}
      {#if list.length > 1}
        <nav class="rail" aria-label={t("extensions.sourceSettings.languages")}>
          <span class="rail-title">{t("extensions.sourceSettings.languages")}</span>
          {#each list as src (src.id)}
            {@const active = src.id === activeSource?.id}
            <div class="rail-row" class:rail-row-active={active}>
              <button class="rail-open" aria-current={active} onclick={() => activeId = src.id}>
                <span class="rail-name">{rowLabel(src)}</span>
                {#if src.lang}<span class="rail-lang">{langBadge(src.lang)}</span>{/if}
              </button>
              {#if isLanguage(src)}
                <button
                  class="toggle" class:toggle-on={src.enabled}
                  disabled={toggling !== null}
                  role="switch" aria-checked={src.enabled}
                  aria-label={t("extensions.sourceSettings.browseLanguage", { name: src.displayName })}
                  title={t("extensions.sourceSettings.browseLanguage", { name: src.displayName })}
                  onclick={() => setEnabled(src, !src.enabled)}
                >
                  {#if toggling === src.id}
                    <CircleNotch size={9} weight="light" class="anim-spin" />
                  {:else}
                    <span class="toggle-thumb"></span>
                  {/if}
                </button>
              {/if}
            </div>
          {/each}
          <p class="rail-hint">{t("extensions.sourceSettings.languagesHint")}</p>
        </nav>
      {/if}

      <div class="prefs-body">
        {#if loading}
          <div class="center-state">
            <CircleNotch size={15} weight="light" class="anim-spin" style="color:var(--text-faint)" />
          </div>
        {:else if loadError}
          <div class="center-state dim">{loadError}</div>
        {:else if prefs.length === 0}
          <div class="center-state dim">{t("extensions.sourceSettings.empty")}</div>
        {:else}
          <ul class="pref-list">
            {#each prefs as pref (pref.key)}
              {@const summary  = cleanSummary(pref)}
              {@const isSaving = saving === pref.key}

              {#if pref.type === "SWITCH"}
                {@const checked = pref.currentValue === "true"}
                <li class="pref-row">
                  {@render prefText(pref, summary)}
                  <button
                    class="toggle" class:toggle-on={checked}
                    disabled={isSaving}
                    role="switch" aria-checked={checked}
                    onclick={() => send(pref.key, String(!checked))}
                  >
                    {#if isSaving}
                      <CircleNotch size={9} weight="light" class="anim-spin" />
                    {:else}
                      <span class="toggle-thumb"></span>
                    {/if}
                  </button>
                </li>

              {:else if pref.type === "LIST"}
                <li class="pref-row pref-col">
                  {@render prefHead(pref, summary)}
                  <div class="select-wrap">
                    <button
                      class="select-btn" class:select-open={listOpen === pref.key}
                      disabled={isSaving}
                      onclick={() => listOpen = listOpen === pref.key ? null : pref.key}
                    >
                      <span class="select-val">{listLabel(pref, pref.currentValue)}</span>
                      {#if isSaving}
                        <CircleNotch size={10} weight="light" class="anim-spin" />
                      {:else}
                        <CaretUpDown size={10} weight="bold" />
                      {/if}
                    </button>
                    {#if listOpen === pref.key}
                      <div class="dropdown">
                        {#each pref.entries as entry, j}
                          {@const val = pref.entryValues[j] ?? entry}
                          <button
                            class="dropdown-item" class:dropdown-item-active={val === pref.currentValue}
                            onclick={() => { send(pref.key, val); listOpen = null; }}
                          >
                            {entry}
                            {#if val === pref.currentValue}<Check size={10} weight="bold" />{/if}
                          </button>
                        {/each}
                      </div>
                    {/if}
                  </div>
                </li>

              {:else if pref.type === "EDIT_TEXT"}
                {#if editKey === pref.key}
                  <li class="pref-row pref-col edit-active">
                    {@render prefText(pref, summary)}
                    <div class="edit-row">
                      <input class="edit-input" bind:value={editValue} disabled={isSaving} {@attach (el) => el.focus()}
                        onkeydown={(e) => { if (e.key === "Enter") submitEdit(pref.key); if (e.key === "Escape") { e.stopPropagation(); editKey = null; } }} />
                      <button class="action-dim" onclick={() => editKey = null}>{t("common.cancel")}</button>
                      <button class="action-btn" onclick={() => submitEdit(pref.key)} disabled={isSaving}>
                        {#if isSaving}<CircleNotch size={10} weight="light" class="anim-spin" />{:else}{t("common.save")}{/if}
                      </button>
                    </div>
                  </li>
                {:else}
                  <li>
                    <button class="pref-row pref-row-btn" onclick={() => openEdit(pref)}>
                      {@render prefText(pref, summary)}
                      <span class="pref-value-hint">{pref.currentValue || "—"}</span>
                    </button>
                  </li>
                {/if}

              {:else if pref.type === "MULTI_SELECT"}
                {@const selected = parseMulti(pref.currentValue)}
                <li class="pref-row pref-col">
                  {@render prefHead(pref, summary)}
                  <div class="multi-list">
                    {#each pref.entries as entry, j}
                      {@const val = pref.entryValues[j] ?? entry}
                      {@const on  = selected.includes(val)}
                      <button class="multi-item" class:multi-item-on={on}
                        disabled={isSaving} onclick={() => toggleMulti(pref, val)}>
                        <span class="multi-check">{#if on}<Check size={9} weight="bold" />{/if}</span>
                        {entry}
                      </button>
                    {/each}
                  </div>
                </li>
              {/if}

            {/each}
          </ul>
        {/if}
      </div>
      {/if}
    </div>
  </div>
</Modal>

<style>

  .modal {
    width: 460px; height: min(560px, calc(100% - var(--sp-8))); max-width: calc(100% - var(--sp-6));
    display: flex; flex-direction: column; overflow: hidden;
    background: var(--bg-base); border: 2px solid var(--edge-base); border-radius: var(--radius-xl);
    box-shadow: 0 8px 40px rgba(0,0,0,0.5);
  }
  .modal-wide { width: 720px; }
  .modal-out { pointer-events: none; }

  .panel-header {
    display: flex; align-items: center; justify-content: space-between;
    gap: var(--sp-3);
    padding: var(--sp-4) var(--sp-3) var(--sp-4) var(--sp-5);
    border-bottom: 1px solid var(--border-dim);
    flex-shrink: 0;
  }
  .ext-identity { display: flex; align-items: center; gap: var(--sp-3); min-width: 0; }
  :where(.ext-identity) :global(.ext-icon) {
    width: 26px; height: 26px;
    border-radius: var(--radius-md); object-fit: cover;
    flex-shrink: 0; background: var(--bg-raised);
  }
  .ext-titles { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
  .ext-eyebrow {
    font-family: var(--font-ui); font-size: var(--text-2xs);
    color: var(--text-faint); letter-spacing: var(--tracking-wider); text-transform: uppercase;
  }
  .ext-name {
    font-size: var(--text-sm); font-weight: var(--weight-medium); color: var(--text-primary);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }

  .body { flex: 1; display: flex; min-height: 0; }
  .body > .center-state { flex: 1; }

  .rail {
    width: 210px; flex-shrink: 0; overflow-y: auto;
    display: flex; flex-direction: column; gap: 1px;
    padding: var(--sp-3) var(--sp-2);
    border-right: 1px solid var(--border-dim); background: var(--bg-surface);
  }
  .rail-title {
    padding: 0 var(--sp-2) var(--sp-2);
    font-family: var(--font-ui); font-size: var(--text-2xs);
    color: var(--text-faint); letter-spacing: var(--tracking-wider); text-transform: uppercase;
  }
  .rail-row {
    display: flex; align-items: center; gap: var(--sp-2);
    padding-right: var(--sp-2); border-radius: var(--radius-md);
    transition: background var(--t-fast);
  }
  .rail-row:hover { background: var(--bg-raised); }
  .rail-row-active, .rail-row-active:hover { background: var(--bg-overlay); }
  .rail-open {
    flex: 1; min-width: 0; display: flex; align-items: center; gap: var(--sp-2);
    padding: 7px var(--sp-2); text-align: left;
  }
  .rail-name {
    flex: 1; min-width: 0; font-size: var(--text-sm); color: var(--text-muted);
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .rail-row-active .rail-name { color: var(--text-primary); font-weight: var(--weight-medium); }
  .rail-lang {
    font-family: var(--font-ui); font-size: 10px; letter-spacing: var(--tracking-wide);
    color: var(--text-faint); flex-shrink: 0;
  }
  .rail-hint {
    margin-top: auto; padding: var(--sp-3) var(--sp-2) 0;
    font-size: var(--text-2xs); color: var(--text-faint); line-height: var(--leading-snug);
  }

  .prefs-body { flex: 1; overflow-y: auto; }
  .center-state {
    display: flex; align-items: center; justify-content: center;
    padding: var(--sp-10);
  }
  .dim { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); text-align: center; }
  .pref-list { list-style: none; padding: var(--sp-1) 0; margin: 0; display: flex; flex-direction: column; }

  .pref-row {
    display: flex; align-items: center; gap: var(--sp-4);
    padding: 11px var(--sp-5);
    border-bottom: 1px solid var(--border-dim);
  }
  .pref-row:last-child { border-bottom: none; }
  .pref-col { flex-direction: column; align-items: stretch; gap: var(--sp-2); }
  .pref-row-btn {
    width: 100%; text-align: left;
    display: flex; align-items: center; gap: var(--sp-4);
    padding: 11px var(--sp-5);
    border-bottom: 1px solid var(--border-dim);
    transition: background var(--t-fast);
  }
  .pref-row-btn:hover { background: var(--bg-raised); }
  .edit-active { background: var(--bg-raised); }

  .pref-head { display: flex; align-items: flex-start; gap: var(--sp-3); }
  .pref-text { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
  .pref-title { font-size: var(--text-sm); color: var(--text-secondary); font-weight: var(--weight-medium); }
  .pref-summary {
    font-family: var(--font-ui); font-size: var(--text-2xs);
    color: var(--text-faint); letter-spacing: var(--tracking-wide); line-height: 1.5;
  }
  .pref-value-hint {
    font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-muted);
    letter-spacing: var(--tracking-wide); flex-shrink: 0;
    max-width: 100px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .reset-btn {
    display: flex; align-items: center; justify-content: center;
    width: 20px; height: 20px; flex-shrink: 0;
    border-radius: var(--radius-sm); color: var(--text-faint);
    transition: color var(--t-base), background var(--t-base);
  }
  .reset-btn:hover { color: var(--text-primary); background: var(--bg-overlay); }

  .toggle {
    position: relative; width: 30px; height: 17px; border-radius: 9px;
    background: var(--bg-overlay); border: 2px solid var(--edge-strong);
    flex-shrink: 0;
    display: flex; align-items: center; justify-content: center;
    transition: background var(--t-base), border-color var(--t-base);
  }
  .toggle-on { background: var(--accent-muted); border-color: var(--edge-accent-dim); }
  .toggle-thumb {
    position: absolute; left: 1px; width: 11px; height: 11px;
    border-radius: 50%; background: var(--text-faint);
    transition: transform var(--t-base), background var(--t-base); pointer-events: none;
  }
  .toggle-on .toggle-thumb { transform: translateX(13px); background: var(--accent-fg); }
  .toggle:disabled { opacity: 0.4; cursor: default; }

  .select-wrap { position: relative; }
  .select-btn {
    display: flex; align-items: center; justify-content: space-between; gap: var(--sp-2);
    width: 100%; padding: 6px var(--sp-3);
    background: var(--bg-base); border: 2px solid var(--edge-strong);
    border-radius: var(--radius-md); color: var(--text-secondary); font-size: var(--text-sm);
    transition: border-color var(--t-base);
  }
  .select-btn:hover:not(:disabled) { border-color: var(--edge-focus); }
  .select-btn:disabled { opacity: 0.4; cursor: default; }
  .select-open { border-color: var(--border-focus); }
  .select-val { flex: 1; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .dropdown {
    position: absolute; top: calc(100% + 4px); left: 0; right: 0;
    background: var(--bg-surface); border: 2px solid var(--edge-strong);
    border-radius: var(--radius-md); overflow: hidden;
    box-shadow: var(--shadow-lg); z-index: 10;
    max-height: 240px; overflow-y: auto;
    animation: dropIn 0.1s var(--ease-out) backwards;
  }
  @keyframes dropIn { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
  .dropdown-item {
    display: flex; align-items: center; justify-content: space-between;
    width: 100%; padding: 7px var(--sp-3);
    font-size: var(--text-sm); color: var(--text-secondary);
    transition: background var(--t-fast);
  }
  .dropdown-item:hover { background: var(--bg-raised); }
  .dropdown-item-active { color: var(--accent-fg); }

  .edit-row { display: flex; gap: var(--sp-2); }
  .edit-input {
    flex: 1; background: var(--bg-base); border: 2px solid var(--edge-strong);
    border-radius: var(--radius-md); padding: 6px var(--sp-3);
    color: var(--text-primary); font-size: var(--text-sm);
    outline: none; transition: border-color var(--t-base);
  }
  .edit-input:focus { border-color: var(--edge-focus); }
  .action-btn {
    font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide);
    padding: 5px 11px; border-radius: var(--radius-md);
    background: var(--accent-muted); color: var(--accent-fg); border: 2px solid var(--edge-accent-dim);
    flex-shrink: 0; display: flex; align-items: center; gap: var(--sp-1);
    transition: filter var(--t-base);
  }
  .action-btn:hover:not(:disabled) { filter: brightness(1.1); }
  .action-btn:disabled { opacity: 0.4; cursor: default; }
  .action-dim {
    font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide);
    padding: 5px 11px; border-radius: var(--radius-md);
    background: none; color: var(--text-faint); border: 2px solid var(--edge-dim);
    flex-shrink: 0; transition: color var(--t-base), border-color var(--t-base);
  }
  .action-dim:hover { color: var(--text-secondary); border-color: var(--edge-strong); }

  .multi-list { display: flex; flex-direction: column; gap: 1px; }
  .multi-item {
    display: flex; align-items: center; gap: var(--sp-2);
    padding: 6px var(--sp-2); border-radius: var(--radius-md);
    font-size: var(--text-sm); color: var(--text-muted); border: 2px solid transparent;
    transition: background var(--t-fast), color var(--t-fast), border-color var(--t-fast);
  }
  .multi-item:hover:not(:disabled) { background: var(--bg-raised); color: var(--text-secondary); }
  .multi-item-on { color: var(--accent-fg); background: var(--accent-muted); border-color: var(--edge-accent-dim); }
  .multi-check {
    width: 13px; height: 13px; border-radius: var(--radius-sm);
    border: 2px solid var(--edge-strong); background: var(--bg-base);
    display: flex; align-items: center; justify-content: center;
    flex-shrink: 0; color: var(--accent-fg);
    transition: background var(--t-fast), border-color var(--t-fast);
  }
  .multi-item-on .multi-check { background: var(--accent-muted); border-color: var(--edge-accent-dim); }
</style>
