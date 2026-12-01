<script lang="ts">
  import { FolderSimple, Plus, Trash, Star, Eye, EyeSlash, ArrowsClockwise, ArrowsCounterClockwise, DownloadSimple, DotsSixVertical, CheckSquare, Lock, ImageSquare, BookOpenText, FilmSlate } from 'phosphor-svelte'
  import { tsunagu } from '#lib/server-adapters/tsunagu/index.ts'
  import { settingsState, updateSettings } from '#lib/state/settings.svelte.ts'
  import { libraryState } from '#lib/state/library.svelte.ts'
  import type { ContentType, Folder } from '#lib/server-adapters/types.ts'
  import { t, type MessageKey } from '#lib/i18n/index.svelte.ts'

  const FOLDER_TYPES: { id: ContentType; label: MessageKey; icon: any }[] = [
    { id: 'MANGA', label: 'nav.contentManga',  icon: ImageSquare  },
    { id: 'NOVEL', label: 'nav.contentNovels', icon: BookOpenText },
    { id: 'ANIME', label: 'nav.contentAnime',  icon: FilmSlate    },
  ]

  let folders       = $state<Folder[]>([])
  let foldersLoading = $state(false)
  let foldersError   = $state<string | null>(null)
  let newFolderName  = $state('')
  let editingId      = $state<string | null>(null)
  let editingName    = $state('')

  let dragId       = $state<string | null>(null)
  let dragOverId   = $state<string | null>(null)
  let dropPosition = $state<'above' | 'below' | null>(null)

  const completedFolder = $derived(folders.find(f => f.systemKey === 'completed') ?? null)
  const customFolders   = $derived(folders.filter(f => f.kind === 'custom'))
  const sortedFolderIds = $derived(folders.filter(f => f.kind !== 'reading_status' || f.systemKey === 'completed').map(f => f.id))

  const orderedAllIds = $derived.by(() => {
    const order  = settingsState.settings.libraryPinnedTabOrder ?? []
    const allIds = ['library', 'downloaded', ...sortedFolderIds]
    const known  = new Set(allIds)
    return [...new Set([...order.filter(id => known.has(id)), ...allIds])]
  })

  function isHidden(id: string) {
    return (settingsState.settings.hiddenLibraryTabs ?? []).includes(id)
  }

  function toggleHidden(id: string) {
    const current = settingsState.settings.hiddenLibraryTabs ?? []
    updateSettings({ hiddenLibraryTabs: current.includes(id) ? current.filter(x => x !== id) : [...current, id] })
  }

  async function loadFolders() {
    foldersLoading = true; foldersError = null
    try {
      folders = await tsunagu.folders()
    } catch (e: any) {
      foldersError = e?.message ?? t('settings.folders.loadFailed')
    } finally { foldersLoading = false }
  }

  async function createFolder() {
    const name = newFolderName.trim()
    if (!name) return
    try {
      const f = await tsunagu.createFolder(name)
      folders = [...folders, f]
      newFolderName = ''
    } catch (e: any) { foldersError = e?.message ?? t('settings.folders.createFailed') }
  }

  function startEdit(f: Folder) {
    if (f.kind !== 'custom') return
    editingId = f.id; editingName = f.name
  }

  async function commitEdit() {
    if (editingId !== null && editingName.trim()) {
      try {
        const updated = await tsunagu.renameFolder(editingId, editingName.trim())
        folders = folders.map(f => f.id === editingId ? updated : f)
      } catch (e: any) { foldersError = e?.message ?? t('settings.folders.renameFailed') }
    }
    editingId = null; editingName = ''
  }

  async function deleteFolder(f: Folder) {
    if (f.kind !== 'custom') return
    try {
      await tsunagu.deleteFolder(f.id)
      folders = folders.filter(x => x.id !== f.id)
    } catch (e: any) { foldersError = e?.message ?? t('settings.folders.deleteFailed') }
  }

  async function toggleFolderFlag(f: Folder, flag: 'includeInUpdate' | 'includeInDownload') {
    const next = !f[flag]
    folders = folders.map(x => x.id === f.id ? { ...x, [flag]: next } : x)
    try {
      await tsunagu.updateFolderFlags(f.id, { [flag]: next })
    } catch (e: any) {
      folders = folders.map(x => x.id === f.id ? { ...x, [flag]: !next } : x)
      foldersError = e?.message ?? t('settings.folders.updateFailed')
    }
  }

  async function toggleFolderType(f: Folder, type: ContentType) {
    const prev = f.contentTypes ?? []
    const next = prev.includes(type) ? prev.filter(ct => ct !== type) : [...prev, type]
    const patch = (types: ContentType[]) => (x: Folder) => x.id === f.id ? { ...x, contentTypes: types } : x
    folders = folders.map(patch(next))
    libraryState.setFolders(libraryState.folders.map(patch(next)))
    try {
      await tsunagu.setFolderContentTypes(f.id, next)
    } catch (e: any) {
      folders = folders.map(patch(prev))
      libraryState.setFolders(libraryState.folders.map(patch(prev)))
      foldersError = e?.message ?? t('settings.folders.updateFailed')
    }
  }

  function folderTitleCount(f: Folder) {
    const n = libraryState.folderMembership[f.id]?.length ?? 0
    return t('settings.folders.titleCount', { count: n })
  }

  function applyReorder(fromId: string, toId: string) {
    const allIds  = ['library', 'downloaded', ...sortedFolderIds]
    const current = settingsState.settings.libraryPinnedTabOrder ?? []
    const base    = [...new Set([...current.filter(id => allIds.includes(id)), ...allIds])]
    const fromIdx = base.indexOf(fromId)
    const toIdx   = base.indexOf(toId)
    if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return
    base.splice(fromIdx, 1)
    base.splice(toIdx, 0, fromId)
    updateSettings({ libraryPinnedTabOrder: base })

    if (fromId !== 'library' && fromId !== 'downloaded') {
      const sortable = folders.filter(f => sortedFolderIds.includes(f.id)).sort((a, b) => a.sortOrder - b.sortOrder)
      const sFromIdx = sortable.findIndex(f => f.id === fromId)
      const sToIdx   = sortable.findIndex(f => f.id === toId)
      if (sFromIdx >= 0 && sToIdx >= 0 && sFromIdx !== sToIdx) {
        const reordered = [...sortable]
        const [moved]   = reordered.splice(sFromIdx, 1)
        reordered.splice(sToIdx, 0, moved)
        const optimistic = reordered.map((f, i) => ({ ...f, sortOrder: i + 1 }))
        folders = folders.map(f => optimistic.find(o => o.id === f.id) ?? f)
        const serverPosition = sToIdx + 1
        tsunagu.reorderFolder(fromId, serverPosition)
          .catch(async (e: any) => {
            foldersError = e?.message ?? t('settings.folders.reorderFailed')
            await loadFolders()
          })
      }
    }
  }

  // Pointer-based reordering, not HTML5 drag-and-drop: Tauri's window-level
  // native file-drop handling (needed for dragging folders in from the OS to
  // import) intercepts HTML5 drag gestures webview-wide, which showed a
  // "not allowed" cursor for this in-app reorder instead of actually dragging.
  const DRAG_THRESHOLD = 4

  function onPointerDown(e: PointerEvent, id: string) {
    if (e.button !== 0) return
    const startX = e.clientX, startY = e.clientY
    let engaged = false

    function move(ev: PointerEvent) {
      if (!engaged) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < DRAG_THRESHOLD) return
        engaged = true
        dragId = id
      }
      const el = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-folder-id]')
      const overId = el?.dataset.folderId
      if (!overId || overId === id) { dragOverId = null; dropPosition = null; return }
      dragOverId = overId
      const rect = el!.getBoundingClientRect()
      dropPosition = ev.clientY < rect.top + rect.height / 2 ? 'above' : 'below'
    }

    function up() {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      if (engaged && dragOverId !== null) applyReorder(id, dragOverId)
      dragId = null; dragOverId = null; dropPosition = null
    }

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  function focusInput(node: HTMLElement) { node.focus() }

  $effect(() => {
    if (!folders.length && !foldersLoading) loadFolders()
  })
</script>

{#snippet typeChips(f: Folder)}
  {@const types = f.contentTypes ?? []}
  <div class="s-folder-types" title={types.length ? t('settings.folders.shownFor', { types: FOLDER_TYPES.filter(ft => types.includes(ft.id)).map(ft => t(ft.label)).join(', ') }) : t('settings.folders.shownForAll')}>
    {#each FOLDER_TYPES as ft}
      {@const on = types.includes(ft.id)}
      <button class="s-btn-icon s-type-chip" class:active={on} class:all={!types.length}
        aria-pressed={on} onclick={() => toggleFolderType(f, ft.id)}
        title={on ? t('settings.folders.stopShowingFor', { type: t(ft.label) }) : t('settings.folders.showFor', { type: t(ft.label) })}>
        <ft.icon size={13} weight={on ? 'fill' : 'light'} />
      </button>
    {/each}
  </div>
{/snippet}

<div class="s-panel">
  <div class="s-section">
    <p class="s-section-title">{t('settings.folders.title')}</p>
    <div class="s-section-body">
      <div class="s-row">
        <span class="s-desc">{t('settings.folders.desc')}</span>
      </div>

      {#if foldersError}
        <div class="s-banner s-banner-error">{foldersError}</div>
      {/if}

      {#if foldersLoading}
        <p class="s-empty">{t('settings.folders.loading')}</p>
      {:else}
        <div class="s-folder-list" class:is-dragging={dragId !== null}>
          {#each orderedAllIds as id}
            {@const isBuiltin   = id === 'library' || id === 'downloaded'}
            {@const f           = isBuiltin ? null : (folders.find(x => x.id === id) ?? null)}
            {@const isCompleted = f?.systemKey === 'completed'}
            {@const hidden      = isHidden(id)}

            {#if isBuiltin || f}
              <div
                class="s-folder-row"
                role="listitem"
                data-folder-id={id}
                class:dragging={dragId === id}
                class:drop-above={dragOverId === id && dragId !== id && dropPosition === 'above'}
                class:drop-below={dragOverId === id && dragId !== id && dropPosition === 'below'}
                onpointerdown={(e) => onPointerDown(e, id)}
              >
                {#if isCompleted && f}
                  <span class="s-folder-icon">
                    <CheckSquare size={14} weight="light" />
                    <DotsSixVertical size={14} weight="bold" />
                  </span>
                  <span class="s-folder-name">{f.name}</span>
                  <span class="s-folder-count">{folderTitleCount(f)}</span>
                  <span class="s-folder-badge">{t('settings.folders.builtIn')}</span>
                  <div class="s-folder-actions">
                    {@render typeChips(f)}
                    <button class="s-btn-icon" class:muted={hidden} onclick={() => toggleHidden(id)} title={hidden ? t('settings.folders.showTab') : t('settings.folders.hideTab')}>
                      {#if hidden}<EyeSlash size={13} weight="light" />{:else}<Eye size={13} weight="light" />{/if}
                    </button>
                    <button class="s-btn-icon s-btn-icon-lock" disabled title={t('settings.folders.builtInLocked')}><Lock size={12} weight="light" /></button>
                  </div>

                {:else if isBuiltin}
                  <span class="s-folder-icon">
                    {#if id === 'library'}<Star size={14} weight="light" />{:else}<DownloadSimple size={14} weight="light" />{/if}
                    <DotsSixVertical size={14} weight="bold" />
                  </span>
                  <span class="s-folder-name">{id === 'library' ? t('settings.folders.builtinSaved') : t('settings.folders.builtinDownloaded')}</span>
                  <span class="s-folder-badge">{t('settings.folders.builtIn')}</span>
                  <div class="s-folder-actions">
                    <button class="s-btn-icon" class:muted={hidden} onclick={() => toggleHidden(id)} title={hidden ? t('settings.folders.showTab') : t('settings.folders.hideTab')}>
                      {#if hidden}<EyeSlash size={13} weight="light" />{:else}<Eye size={13} weight="light" />{/if}
                    </button>
                    <button class="s-btn-icon s-btn-icon-lock" disabled title={t('settings.folders.builtInLocked')}><Lock size={12} weight="light" /></button>
                  </div>

                {:else if f}
                  {#if editingId === f.id}
                    <input class="s-input full" bind:value={editingName}
                      onkeydown={(e) => { if (e.key === 'Enter') commitEdit(); if (e.key === 'Escape') { editingId = null } }}
                      onblur={commitEdit} use:focusInput />
                    <button class="s-btn-icon" onclick={commitEdit} title={t('common.save')}>✓</button>
                  {:else}
                    <div class="s-folder-identity" role="button" tabindex="0"
                      onkeydown={(e) => e.key === 'Enter' && startEdit(f)}>
                      <span class="s-folder-icon">
                        <FolderSimple size={14} weight="light" />
                        <DotsSixVertical size={14} weight="bold" />
                      </span>
                      <button class="s-folder-name" onclick={(e) => { e.stopPropagation(); startEdit(f) }} title={t('settings.folders.clickToRename')}>{f.name}</button>
                    </div>
                    <span class="s-folder-count">{folderTitleCount(f)}</span>
                    <div class="s-folder-actions">
                      {@render typeChips(f)}
                      <button class="s-btn-icon" class:muted={hidden} onclick={() => toggleHidden(id)} title={hidden ? t('settings.folders.showTab') : t('settings.folders.hideTab')}>
                        {#if hidden}<EyeSlash size={13} weight="light" />{:else}<Eye size={13} weight="light" />{/if}
                      </button>
                      <button class="s-btn-icon"
                        class:active={f.includeInUpdate !== false}
                        class:inactive={f.includeInUpdate === false}
                        onclick={() => toggleFolderFlag(f, 'includeInUpdate')}
                        title={f.includeInUpdate !== false ? t('settings.folders.updateIncluded') : t('settings.folders.updateExcluded')}>
                        {#if f.includeInUpdate !== false}<ArrowsClockwise size={13} weight="bold" />{:else}<ArrowsCounterClockwise size={13} weight="light" />{/if}
                      </button>
                      <button class="s-btn-icon"
                        class:active={f.includeInDownload !== false}
                        class:inactive={f.includeInDownload === false}
                        onclick={() => toggleFolderFlag(f, 'includeInDownload')}
                        title={f.includeInDownload !== false ? t('settings.folders.downloadIncluded') : t('settings.folders.downloadExcluded')}>
                        <DownloadSimple size={13} weight={f.includeInDownload !== false ? 'bold' : 'light'} />
                      </button>
                      <button class="s-btn-icon danger" onclick={() => deleteFolder(f)} title={t('settings.folders.deleteFolder')}>
                        <Trash size={12} weight="light" />
                      </button>
                    </div>
                  {/if}
                {/if}
              </div>
            {/if}
          {/each}
        </div>

        {#if customFolders.length === 0}
          <p class="s-empty">{t('settings.folders.empty')}</p>
        {/if}
      {/if}

      <div class="s-folder-create">
        <input class="s-input full" placeholder={t('settings.folders.newPlaceholder')} bind:value={newFolderName}
          onkeydown={(e) => e.key === 'Enter' && createFolder()} />
        <button class="s-btn s-btn-accent" onclick={createFolder} disabled={!newFolderName.trim()}>
          <Plus size={13} weight="bold" /> {t('settings.folders.create')}
        </button>
      </div>
    </div>
  </div>
</div>

<style>
  .s-folder-list { display: contents; }

  .s-folder-list.is-dragging,
  .s-folder-list.is-dragging * { user-select: none; -webkit-user-select: none; }

  .s-folder-row { transition: opacity 0.15s, background 0.1s; position: relative; }
  .s-folder-row.dragging { opacity: 0.35; }

  .s-folder-row.drop-above::before,
  .s-folder-row.drop-below::after {
    content: '';
    position: absolute;
    left: 8px; right: 8px;
    height: 2px;
    background: var(--color-success, #4ade80);
    border-radius: 2px;
    pointer-events: none;
    z-index: 10;
  }
  .s-folder-row.drop-above::before { top: -1px; }
  .s-folder-row.drop-below::after  { bottom: -1px; }

  .s-folder-identity {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--text-primary);
    flex-shrink: 0;
    overflow: hidden;
    cursor: grab;
  }

  .s-folder-icon {
    display: grid;
    flex-shrink: 0;
    overflow: visible;
    padding: 1px;
  }
  .s-folder-icon > :global(*) { grid-area: 1 / 1; transition: opacity 0.12s; }
  .s-folder-icon > :global(*:last-child) { opacity: 0; }
  .s-folder-row:hover .s-folder-icon > :global(*:first-child) { opacity: 0; }
  .s-folder-row:hover .s-folder-icon > :global(*:last-child) { opacity: 1; }

  .s-folder-name {
    cursor: pointer;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: var(--text-primary);
  }
  .s-folder-name:hover { text-decoration: underline; text-underline-offset: 3px; }

  .s-folder-actions { display: flex; align-items: center; gap: 2px; margin-left: auto; flex-shrink: 0; }

  .s-folder-badge {
    font-size: 10px;
    letter-spacing: 0.04em;
    color: var(--text-faint);
    background: var(--bg-subtle);
    border: 1px solid var(--border-dim);
    border-radius: 3px;
    padding: 1px 5px;
    flex-shrink: 0;
    margin-left: 6px;
  }

  .s-folder-types { display: flex; align-items: center; gap: 1px; margin-right: 6px; padding-right: 6px; border-right: 1px solid var(--border-dim); }
  .s-type-chip { opacity: 0.35; }
  .s-type-chip.all { opacity: 0.6; }
  .s-type-chip.active, .s-type-chip:hover { opacity: 1; }

  .s-btn-icon.active   { color: var(--accent, #6c8ef5); }
  .s-btn-icon.inactive { color: var(--color-error, #f87171); opacity: 0.75; }
  .s-btn-icon.inactive:hover { opacity: 1; }
  .s-btn-icon.muted    { color: var(--text-faint); opacity: 0.5; }
  .s-btn-icon-lock     { opacity: 0.25; cursor: not-allowed; }
  .s-btn-icon-lock:hover { opacity: 0.25; color: inherit; }
</style>
