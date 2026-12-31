<script lang="ts">
  import { untrack } from "svelte";
  import { CircleNotch, X, Check, HardDrives, FileArrowUp } from "phosphor-svelte";
  import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
  import { extensionsState } from "#lib/state/extensions.svelte.ts";
  import { platformService } from "#lib/platform-service/index.ts";
  import { errorMessage } from "#lib/core/util.ts";
  import { addToast, errorToast } from "#lib/state/notifications.svelte.ts";
  import { settingsState, updateSettings } from "#lib/state/settings.svelte.ts";
  import { sourceChecks } from "#lib/state/sourceChecks.svelte.ts";
  import type { Extension } from "#lib/server-adapters/types.ts";
  import { matchesFilter, groupExtensions, validateUrl, type Filter, type Panel } from "#lib/components/extensions/lib/extensionHelpers.ts";
  import { libraryCountByPkg, toLibraryManga } from "#lib/components/extensions/lib/extensionLibrary.ts";
  import { LOCAL_SOURCE_ID } from "#lib/types/extension.ts";
  import { LANG_ALL, displayLang } from "#lib/core/lang.ts";
  import { contentTypeLabel } from "#lib/components/shared/contentTypes.ts";
  import EmptyState from "#lib/components/shared/ui/EmptyState.svelte";
  import { t } from "#lib/i18n/index.svelte.ts";
  import ExtensionFilters       from "#lib/components/extensions/ExtensionFilters.svelte";
  import ExtensionCard          from "#lib/components/extensions/ExtensionCard.svelte";
  import ExtensionSettingsPanel from "#lib/components/extensions/panels/ExtensionSettingsPanel.svelte";
  import ExtensionLibrary       from "#lib/components/extensions/ExtensionLibrary.svelte";

  const cropCovers  = $derived(settingsState.settings.libraryCropCovers ?? true);
  const statsAlways = $derived(settingsState.settings.libraryStatsAlways ?? false);

  const PAGE = 60;
  let installedExts: Extension[] = $state([]);
  let installedError = $state<string | null>(null);
  let browse:        Extension[] = $state([]);
  let browseTotal   = $state(0);
  let browseLanguages = $state<string[]>([]);
  let browseLoading  = $state(false);
  let browseGen      = 0;
  let listEl         = $state<HTMLDivElement | undefined>(undefined);

  let loading      = $state(true);
  let refreshing   = $state(false);
  let filter     = $state<Filter>("installed");
  let search     = $state("");
  let langFilter = $state<string | null>(null);
  const contentTypeFilter = $derived(settingsState.settings.contentTypeFilter);
  const matchesType = (ct: string | null | undefined) => contentTypeFilter === "all" || ct === contentTypeFilter;
  let localMedia = $state<{ contentType: string }[]>([]);
  const localMangaCount = $derived(String(localMedia.filter((m) => matchesType(m.contentType)).length));
  let working      = $state(new Set<string>());
  let updatingAll  = $state(false);
  let expanded     = $state(new Set<string>());
  let panel        = $state<Panel>(null);

  const serverTab = $derived(filter === "available" || filter === "all");

  const extensions = $derived(
    filter === "installed" ? installedExts
    : filter === "updates" ? installedExts.filter((e) => e.needsUpdate)
    : browse
  );

  type SourceEntry  = { id: string; displayName: string };
  type SettingsTarget = { packageName: string; extensionName: string; iconUrl: string; sources: SourceEntry[] };
  type LibraryTarget  = { pkgName: string; extensionName: string; iconUrl: string };

  let settingsTarget = $state<SettingsTarget | null>(null);
  let libraryTarget  = $state<LibraryTarget | null>(null);
  let sourcesByPkg   = $state<Record<string, SourceEntry[]>>({});
  let libCountByPkg  = $state<Record<string, number>>({});

  let externalUrl    = $state("");
  let installing     = $state(false);
  let installError   = $state<string | null>(null);
  let installSuccess = $state(false);

  let repos        = $state<string[]>([]);
  let reposLoading = $state(false);
  let reposLoaded  = $state(false);
  let newRepoUrl   = $state("");
  let repoError    = $state<string | null>(null);
  let savingRepos  = $state(false);

  async function loadInstalled() {
    const acc: Extension[] = [];
    let offset = 0;
    for (;;) {
      const { items, total } = await tsunagu.extensions({ installed: true, limit: 200, offset });
      acc.push(...items);
      offset += items.length;
      if (items.length === 0 || offset >= total) break;
    }
    installedExts = acc;
    void sourceChecks.load().then(() => sourceChecks.prune(acc.map((e) => e.id)));
  }

  async function loadMoreBrowse(gen = browseGen) {
    if (browseLoading || gen !== browseGen) return;
    if (browse.length > 0 && browse.length >= browseTotal) return;
    browseLoading = true;
    try {
      const { items, total, languages } = await tsunagu.extensions({
        query: search.trim() || undefined,
        contentType: contentTypeFilter === "all" ? undefined : contentTypeFilter,
        lang: langFilter ?? undefined,
        installed: filter === "available" ? false : undefined,
        limit: PAGE,
        offset: browse.length,
      });
      if (gen !== browseGen) return;
      const seen = new Set(browse.map((e) => e.packageName));
      browse = [...browse, ...items.filter((e) => !seen.has(e.packageName))];
      browseTotal = total;
      if (!langFilter && languages?.length) browseLanguages = languages;
    } catch (e) {
      console.error(e);
    } finally {
      if (gen === browseGen) browseLoading = false;
    }
  }

  async function resetBrowse() {
    const gen = ++browseGen;
    browse = [];
    browseTotal = 0;
    browseLoading = false;
    if (!langFilter) browseLanguages = [];
    await loadMoreBrowse(gen);
  }

  function onListScroll() {
    if (!serverTab || !listEl || browseLoading) return;
    if (browse.length >= browseTotal && browseTotal > 0) return;
    if (listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 480) loadMoreBrowse();
  }

  function openSettings(packageName: string, extensionName: string, iconUrl: string) {
    settingsTarget = { packageName, extensionName, iconUrl, sources: sourcesByPkg[packageName] ?? [] };
  }

  function rebuildSources() {
    const byPkg: Record<string, SourceEntry[]> = {};
    for (const e of installedExts) {
      (byPkg[e.packageName] ??= []).push({ id: e.id, displayName: e.displayName });
    }
    sourcesByPkg = byPkg;
  }

  async function load() {
    try { await loadInstalled(); installedError = null; } catch (e) { installedError = errorMessage(e); }
    rebuildSources();

    await extensionsState.load();
    const pkgNameOf = (sourceId: string) => extensionsState.installed.find((e) => e.id === sourceId)?.packageName;
    try {
      const libraryEntries = await tsunagu.library();
      libCountByPkg = libraryCountByPkg(libraryEntries.map(toLibraryManga), pkgNameOf);
    } catch (e) {
      console.error(e);
      libCountByPkg = {};
    }
  }

  async function loadLocalManga() {
    try {
      localMedia = await tsunagu.rescanLocalMedia();
    } catch { localMedia = []; }
  }

  async function fetchFromRepo() {
    if (refreshing) return;
    if (newRepoUrl.trim()) return addRepo();
    refreshing = true;
    try {
      await tsunagu.syncRepositories();
      await load();
      if (serverTab) await resetBrowse();
      const updates = installedExts.filter((e) => e.needsUpdate).length;
      addToast(updates
        ? { kind: "info", title: t("extensions.toast.refreshed"), body: t("extensions.toast.updatesAvailable", { count: updates }) }
        : { kind: "success", title: t("extensions.toast.refreshed"), body: t("extensions.toast.upToDate") });
    } catch (e) {
      console.error(e);
      errorToast(t("extensions.toast.refreshFailed"), e);
    } finally { refreshing = false; }
  }

  let repoObjs = $state<{ id: string; indexUrl: string }[]>([]);

  async function loadRepos() {
    reposLoading = true;
    try {
      repoObjs = await tsunagu.repositories();
      repos = repoObjs.map(r => r.indexUrl);
      reposLoaded = true;
    } catch (e) { console.error(e); }
    finally { reposLoading = false; }
  }

  async function addRepo() {
    const url = newRepoUrl.trim();
    const err = validateUrl(url);
    if (err) { repoError = err; return; }
    if (repos.includes(url)) { repoError = t("extensions.repos.alreadyAdded"); return; }
    repoError = null; newRepoUrl = "";
    savingRepos = true;
    try {
      const repo = await tsunagu.addRepository(url);
      await loadRepos();
      addToast({ kind: "success", title: t("extensions.toast.repoAdded"), body: url });
      try {
        await tsunagu.syncRepository(repo.id);
        await load();
        panel = null;
        filter = "available";
        langFilter = null;
        await resetBrowse();
      } catch (e) { errorToast(t("extensions.toast.repoSyncFailed"), e); }
    } catch (e) {
      repoError = e instanceof Error ? e.message : t("extensions.repos.saveFailed");
    } finally { savingRepos = false; }
  }

  async function removeRepo(url: string) {
    const target = repoObjs.find(r => r.indexUrl === url);
    if (!target) return;
    savingRepos = true;
    try {
      await tsunagu.deleteRepository(target.id);
      await loadRepos();
      addToast({ kind: "info", title: t("extensions.toast.repoRemoved"), body: url });
    } catch (e) {
      repoError = e instanceof Error ? e.message : t("extensions.repos.removeFailed");
    } finally { savingRepos = false; }
  }

  function syncBrowseFlags() {
    if (browse.length === 0) return;
    const map = new Map(installedExts.map((e) => [e.packageName, e]));
    browse = browse.map((e) => map.get(e.packageName) ?? { ...e, installed: false, needsUpdate: false, installedVersion: null });
  }

  async function refreshAfterMutate() {
    await Promise.all([load(), extensionsState.load(true)]);
    syncBrowseFlags();
  }

  async function mutate(pkgName: string, op: "install" | "update" | "uninstall", reload = true): Promise<boolean> {
    working = new Set(working).add(pkgName);
    const label = extensions.find((e) => e.packageName === pkgName)?.name
      ?? browse.find((e) => e.packageName === pkgName)?.name ?? pkgName;
    try {
      if      (op === "install")   await tsunagu.installExtension(pkgName);
      else if (op === "update")    await tsunagu.updateExtension(pkgName);
      else                         await tsunagu.uninstallExtension(pkgName);
      if (reload) await refreshAfterMutate();
      if (reload) addToast({
        install:   { kind: "download" as const, title: t("extensions.toast.installed"), body: label },
        update:    { kind: "success"  as const, title: t("extensions.toast.updated"),   body: label },
        uninstall: { kind: "info"     as const, title: t("extensions.toast.removed"),   body: label },
      }[op]);
      return true;
    } catch (e) {
      if (reload) await refreshAfterMutate();
      errorToast(t("extensions.toast.error"), e);
      return false;
    } finally {
      working.delete(pkgName); working = new Set(working);
    }
  }

  async function updateAll() {
    const pending = pendingUpdates;
    if (!pending.length || updatingAll) return;
    updatingAll = true;
    let updated = 0;
    for (const ext of pending) if (await mutate(ext.packageName, "update", false)) updated++;
    await refreshAfterMutate();
    updatingAll = false;
    // Failures showed their own errors; this only counts successes.
    const failed = pending.length - updated;
    if (failed === 0) addToast({ kind: "success", title: t("extensions.toast.allUpdated"), body: t("extensions.toast.allUpdatedBody", { count: updated }) });
    else addToast({ kind: "error", title: t("extensions.toast.someUpdated"), body: t("extensions.toast.someUpdatedBody", { updated, total: pending.length }) });
  }

  async function installed(name: string) {
    installSuccess = true;
    await refreshAfterMutate();
    addToast({ kind: "download", title: t("extensions.toast.installed"), body: name });
    setTimeout(() => { panel = null; installSuccess = false; }, 1500);
  }

  function installFailed(e: unknown) {
    installError = e instanceof Error ? e.message : t("extensions.toast.installFailed");
    addToast({ kind: "error", title: t("extensions.toast.installFailed"), body: installError });
  }

  async function installExternal() {
    const url = externalUrl.trim();
    const err = validateUrl(url, ".apk");
    if (err) { installError = err; return; }
    installing = true; installError = null; installSuccess = false;
    try {
      await tsunagu.installExternalExtension(url);
      externalUrl = "";
      await installed(url.split("/").pop() ?? url);
    } catch (e) { installFailed(e); }
    finally { installing = false; }
  }

  async function installFile() {
    if (installing) return;
    installError = null; installSuccess = false;
    try {
      const file = await platformService.pickExtensionFile();
      if (!file) return;
      installing = true;
      const ext = await tsunagu.installExtensionFile(file.name, file.bytes);
      await installed(ext.name || file.name);
    } catch (e) { installFailed(e); }
    finally { installing = false; }
  }

  function openPanel(p: Panel) {
    panel = panel === p ? null : p;
    installError = null; installSuccess = false; externalUrl = "";
    repoError = null; newRepoUrl = "";
    if (p === "repos") loadRepos();
  }

  function toggleExpand(base: string) {
    const next = new Set(expanded);
    next.has(base) ? next.delete(base) : next.add(base);
    expanded = next;
  }

  function setFilter(f: Filter) {
    if (f === filter) return;
    filter = f;
    langFilter = null;
  }

  // Case, spaces and punctuation don't count, so "novelarchive" finds "Novel Archive".
  const fold = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const searchKey = $derived(fold(search));

  const showLocal = $derived(
    (filter === "installed" || filter === "all") &&
    (searchKey === "" || "localsource".includes(searchKey))
  );

  const allGroups = $derived(groupExtensions(extensions, settingsState.settings.preferredExtensionLang));

  const groups = $derived(allGroups.filter(({ primary, variants }) => {
    const all = [primary, ...variants];
    // The server already applied the search; filtering again flashes stale matches.
    const matchesSearch = serverTab || searchKey === "" || all.some((e) =>
      fold(e.name).includes(searchKey) || fold(e.lang) === searchKey || fold(e.packageName).includes(searchKey));
    const matchesTab    = all.some((e) => matchesFilter(e, filter));
    const matchesLang   = langFilter === null || all.some((e) => e.lang === langFilter);
    const matchesType   = contentTypeFilter === "all" || all.some((e) => e.contentType === contentTypeFilter);
    const matchesCheck  = !onlyProblems || all.some((e) => sourceChecks.checks[e.id]?.problem);
    return matchesSearch && matchesTab && matchesLang && matchesType && matchesCheck;
  }));

  const availableLangs = $derived(
    serverTab
      ? [...new Set(browseLanguages)].filter((l) => l !== LANG_ALL).sort()
      : [...new Set(
          extensions
            .filter((e) => matchesFilter(e, filter))
            .filter((e) => contentTypeFilter === "all" || e.contentType === contentTypeFilter)
            .map((e) => e.lang)
        )].filter((l) => l !== LANG_ALL).sort()
  );


  let onlyProblems = $state(false);
  const problemCount = $derived(sourceChecks.problems(installedExts.filter((e) => matchesType(e.contentType)).map((e) => e.id)));
  $effect(() => { if (problemCount === 0) onlyProblems = false; });

  const emptyState = $derived.by(() => {
    if (loading || browseLoading || groups.length > 0) return null;
    if (serverTab && reposLoaded && !repos.some((u) => !u.startsWith("local:")))
      return { title: t("extensions.empty.noRepos"), hint: t("extensions.empty.noReposHint"), actions: [{ label: t("extensions.empty.addRepo"), onclick: () => openPanel("repos") }] };
    if (filter === "installed" && installedError && installedExts.length === 0)
      return { title: t("extensions.empty.loadFailed"), hint: installedError, actions: [{ label: t("common.retry"), onclick: () => void load() }] };
    if (filter === "installed" && installedExts.length === 0)
      return { title: t("extensions.empty.noneInstalled"), actions: [{ label: t("extensions.empty.browseAvailable"), onclick: () => setFilter("available") }] };
    if (search.trim())
      return { title: t("extensions.empty.noMatch", { query: search.trim() }), actions: [{ label: t("extensions.empty.clearSearch"), onclick: () => { search = ""; } }] };
    if (langFilter)
      return { title: t("extensions.empty.noLang", { lang: displayLang(langFilter) }), actions: [{ label: t("extensions.empty.allLangs"), onclick: () => { langFilter = null; } }] };
    if (contentTypeFilter !== "all") {
      const type = t(contentTypeLabel(contentTypeFilter));
      return { title: t("extensions.empty.noType", { type }), hint: t("extensions.empty.noTypeHint", { type }), actions: [{ label: t("extensions.empty.showAll"), onclick: () => updateSettings({ contentTypeFilter: "all" }) }] };
    }
    if (filter === "updates") return { title: t("extensions.empty.upToDate") };
    return { title: t("extensions.list.empty"), actions: serverTab ? [{ label: t("extensions.empty.refresh"), onclick: fetchFromRepo }] : [] };
  });

  const pendingUpdates = $derived(installedExts.filter((e) => e.needsUpdate && matchesType(e.contentType)));
  const updateCount    = $derived(pendingUpdates.length);

  let searchDebounce: ReturnType<typeof setTimeout> | undefined;
  $effect(() => {
    const active = serverTab;
    search; contentTypeFilter; langFilter; filter;
    if (!active) return;
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => { resetBrowse(); }, 250);
  });

  $effect(() => {
    untrack(async () => {
      loadLocalManga();
      loadRepos();
      await load();
      loading = false;
    });
  });

  $effect(() => {
    if (!panel) return;
    function onMouseDown(e: MouseEvent) {
      if (!(e.target as HTMLElement).closest(".ext-panel, .icon-btn")) panel = null;
    }
    document.addEventListener("mousedown", onMouseDown, true);
    return () => document.removeEventListener("mousedown", onMouseDown, true);
  });

  function focusOnMount(node: HTMLElement) { node.focus(); }
</script>

{#if libraryTarget}
  <ExtensionLibrary
    pkgName={libraryTarget.pkgName}
    extensionName={libraryTarget.extensionName}
    iconUrl={libraryTarget.iconUrl}
    {cropCovers} {statsAlways}
    sources={sourcesByPkg[libraryTarget.pkgName] ?? []}
    onBack={() => { const wasLocal = libraryTarget?.pkgName === LOCAL_SOURCE_ID; libraryTarget = null; if (wasLocal) loadLocalManga(); }}
    onSettings={() => openSettings(libraryTarget!.pkgName, libraryTarget!.extensionName, libraryTarget!.iconUrl)}
  />
{:else}
  <div class="root anim-screen-in">
    <ExtensionFilters
      {filter} {search} {panel} {refreshing} {updateCount} {availableLangs} {langFilter} {updatingAll}
      onFilter={setFilter}
      onSearch={(q) => search = q}
      onLang={(l) => langFilter = l}
      onPanel={openPanel}
      onRefresh={fetchFromRepo}
      onUpdateAll={updateAll}
      checkProgress={sourceChecks.progress}
      {problemCount} {onlyProblems}
      onCheckAll={() => void sourceChecks.checkAll(installedExts.filter((e) => matchesType(e.contentType)))}
      onStopChecks={() => sourceChecks.stop()}
      onToggleProblems={() => onlyProblems = !onlyProblems}
    />

    {#if panel === "apk"}
      <div class="ext-panel ext-panel-anim">
        <div class="panel-header">
          <span class="panel-title-wrap"><span class="panel-title">{t("extensions.install.title")}</span></span>
        </div>
        <p class="panel-hint">{t("extensions.install.hint")}</p>
        <div class="ext-row">
          <input
            class="ext-input" class:error={installError}
            placeholder="https://example.com/extension.apk"
            bind:value={externalUrl} disabled={installing}
            oninput={() => installError = null}
            onkeydown={(e) => e.key === "Enter" && !installing && installExternal()}
            use:focusOnMount
          />
          <button class="install-btn" class:success={installSuccess}
            onclick={installExternal} disabled={installing || !externalUrl.trim()}>
            {#if installing}<CircleNotch size={13} weight="light" class="anim-spin" />
            {:else if installSuccess}<Check size={13} weight="bold" /> {t("common.done")}
            {:else}{t("common.install")}{/if}
          </button>
          <button class="install-btn" onclick={installFile} disabled={installing} title={t("extensions.install.fromFile")}>
            <FileArrowUp size={13} weight="light" /> {t("extensions.install.file")}
          </button>
        </div>
        {#if installError}<div class="panel-error">{installError}</div>{/if}
      </div>
    {/if}

    {#if panel === "repos"}
      <div class="ext-panel ext-panel-anim">
        <div class="panel-header">
          <span class="panel-title-wrap"><span class="panel-title">{t("extensions.repos.title")}</span></span>
        </div>
        <p class="panel-hint">{t("extensions.repos.hint")}</p>
        {#if reposLoading}
          <div class="repo-loading"><CircleNotch size={14} weight="light" class="anim-spin" style="color:var(--text-faint)" /></div>
        {:else}
          {#if repos.length === 0}
            <div class="repo-empty">{t("extensions.repos.empty")}</div>
          {:else}
            <div class="repo-list">
              {#each repos as url}
                <div class="repo-row">
                  <span class="repo-url">{url}</span>
                  <button class="repo-remove" onclick={() => removeRepo(url)} disabled={savingRepos} title={t("extensions.repos.remove")}>
                    {#if savingRepos}<CircleNotch size={12} weight="light" class="anim-spin" />{:else}<X size={12} weight="bold" />{/if}
                  </button>
                </div>
              {/each}
            </div>
          {/if}
          <div class="ext-row">
            <input
              class="ext-input" class:error={repoError}
              placeholder="https://example.com/index.min.json"
              bind:value={newRepoUrl} disabled={savingRepos}
              oninput={() => repoError = null}
              onkeydown={(e) => e.key === "Enter" && !savingRepos && addRepo()}
            />
            <button class="install-btn" onclick={addRepo} disabled={savingRepos || !newRepoUrl.trim()}>
              {#if savingRepos}<CircleNotch size={13} weight="light" class="anim-spin" />{:else}{t("common.add")}{/if}
            </button>
          </div>
          {#if repoError}<div class="panel-error">{repoError}</div>{/if}
        {/if}
      </div>
    {/if}

    {#if loading}
      <div class="empty"><CircleNotch size={16} weight="light" class="anim-spin" style="color:var(--text-faint)" /></div>
    {:else}
      <div class="list" bind:this={listEl} onscroll={onListScroll}>
        {#if showLocal}
          <button type="button" class="local-row" data-tour="local-source" onclick={() => libraryTarget = { pkgName: LOCAL_SOURCE_ID, extensionName: t('extensions.local.name'), iconUrl: '' }} title={t('extensions.local.open')}>
            <div class="local-icon">
              <HardDrives size={18} weight="bold" />
            </div>
            <div class="info">
              <span class="name">{t("extensions.local.name")}</span>
              <span class="meta">{t("extensions.local.meta", { count: Number(localMangaCount) })}</span>
            </div>
            <span class="local-badge">{t("extensions.local.builtIn")}</span>
          </button>
        {/if}
        {#each groups as { base, primary, variants }}
          <ExtensionCard
            {base} {primary} {variants} {working}
            sources={sourcesByPkg[primary.packageName] ?? []}
            libraryCount={libCountByPkg[primary.packageName] ?? 0}
            expanded={expanded.has(base)}
            checks={sourceChecks.checks}
            checking={sourceChecks.running}
            onCheck={(ext) => void sourceChecks.check(ext)}
            onToggle={toggleExpand}
            onMutate={mutate}
            onLibrary={(pkgName, extensionName, iconUrl) => libraryTarget = { pkgName, extensionName, iconUrl }}
            onSettings={() => openSettings(primary.packageName, base, primary.iconUrl ?? '')}
          />
        {/each}
        {#if emptyState}<EmptyState {...emptyState} />{/if}
        {#if serverTab && browseLoading}
          <div class="more-row"><CircleNotch size={14} weight="light" class="anim-spin" style="color:var(--text-faint)" /></div>
        {:else if serverTab && browse.length > 0 && browse.length >= browseTotal}
          <div class="more-row more-end">{t("extensions.list.total", { count: browseTotal })}</div>
        {/if}
      </div>
    {/if}
  </div>
{/if}

{#if settingsTarget}
  <ExtensionSettingsPanel
    packageName={settingsTarget.packageName}
    extensionName={settingsTarget.extensionName}
    iconUrl={settingsTarget.iconUrl}
    sources={settingsTarget.sources}
    onClose={() => settingsTarget = null}
  />
{/if}

<style>
  .root { display: flex; flex-direction: column; height: 100%; overflow: hidden; }
  .list { flex: 1; overflow-y: auto; padding: 0 var(--sp-4) var(--sp-4); display: flex; flex-direction: column; gap: 1px; }
  .empty { display: flex; align-items: center; justify-content: center; flex: 1; color: var(--text-faint); font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); }
  .more-row { display: flex; align-items: center; justify-content: center; padding: var(--sp-4) 0; font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wider); text-transform: uppercase; color: var(--text-faint); }
  .more-end { opacity: 0.6; }
  .ext-panel { display: flex; flex-direction: column; gap: var(--sp-2); padding: var(--sp-3) var(--sp-6); flex-shrink: 0; border-bottom: 1px solid var(--border-dim); background: var(--bg-raised); opacity: 1; }
  .ext-panel-anim { animation: panelSlide 0.18s var(--ease-out) backwards; }
  .panel-header { display: flex; align-items: center; padding-bottom: var(--sp-1); }
  .panel-title-wrap { display: inline-flex; align-items: center; background: var(--bg-overlay); border: 1px solid var(--edge-dim); border-radius: var(--radius-sm); padding: 2px 8px; }
  .panel-title { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-muted); letter-spacing: var(--tracking-wider); text-transform: uppercase; }
  .panel-error { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--color-error); letter-spacing: var(--tracking-wide); padding: 0 2px; }
  .ext-row { display: flex; gap: var(--sp-2); }
  .ext-input { flex: 1; background: var(--bg-base); border: 1px solid var(--edge-strong); border-radius: var(--radius-md); padding: 6px var(--sp-3); color: var(--text-primary); font-size: var(--text-sm); outline: none; transition: border-color var(--t-base); }
  .ext-input:focus { border-color: var(--edge-focus); }
  .ext-input:disabled { opacity: 0.5; }
  .ext-input.error { border-color: var(--edge-error) !important; }
  .install-btn { display: flex; align-items: center; gap: var(--sp-1); font-family: var(--font-ui); font-size: var(--text-xs); letter-spacing: var(--tracking-wide); padding: 6px 14px; border-radius: var(--radius-md); background: var(--accent-muted); color: var(--accent-fg); border: 1px solid var(--edge-accent-dim); cursor: pointer; flex-shrink: 0; transition: filter var(--t-base), opacity var(--t-base); white-space: nowrap; }
  .install-btn:hover:not(:disabled) { filter: brightness(1.15); }
  .install-btn:disabled { opacity: 0.5; cursor: default; }
  .install-btn.success { background: color-mix(in srgb, var(--accent) 20%, transparent); border-color: color-mix(in srgb, var(--accent-fg) 60%, transparent); color: var(--accent-fg); }
  .repo-loading { display: flex; align-items: center; justify-content: center; padding: var(--sp-2); }
  .repo-empty { font-family: var(--font-ui); font-size: var(--text-xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); padding: var(--sp-1) 2px; }
  .panel-hint { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); line-height: 1.5; margin: -2px 0 var(--sp-2); }
  .repo-list { display: flex; flex-direction: column; gap: 2px; margin-bottom: var(--sp-2); }
  .repo-row { display: flex; align-items: center; gap: var(--sp-2); padding: 6px var(--sp-3); border-radius: var(--radius-md); background: var(--bg-base); border: 1px solid var(--edge-dim); }
  .repo-url { flex: 1; font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; letter-spacing: var(--tracking-wide); }
  .repo-remove { display: flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: var(--radius-sm); color: var(--text-faint); flex-shrink: 0; transition: color var(--t-base), background var(--t-base); }
  .repo-remove:hover:not(:disabled) { color: var(--color-error); background: var(--bg-overlay); }
  @keyframes panelSlide { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }
  .local-row { display: flex; align-items: center; gap: var(--sp-3); padding: 8px var(--sp-3); border-radius: var(--radius-md); border: 1px solid transparent; transition: background var(--t-fast), border-color var(--t-fast); margin-bottom: 1px; width: 100%; text-align: left; background: none; font: inherit; cursor: pointer; }
  .local-icon { width: 32px; height: 32px; border-radius: var(--radius-md); background: var(--accent-muted); border: 1px solid var(--edge-accent-dim); display: flex; align-items: center; justify-content: center; color: var(--accent-fg); flex-shrink: 0; }
  .info { flex: 1; display: flex; flex-direction: column; gap: 2px; overflow: hidden; }
  .name { font-size: var(--text-base); font-weight: var(--weight-medium); color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .meta { font-family: var(--font-ui); font-size: var(--text-2xs); color: var(--text-faint); letter-spacing: var(--tracking-wide); }
  .local-badge { font-family: var(--font-ui); font-size: var(--text-2xs); letter-spacing: var(--tracking-wide); text-transform: uppercase; padding: 3px 8px; border-radius: var(--radius-sm); border: 1px solid var(--edge-dim); color: var(--text-faint); flex-shrink: 0; }
</style>
