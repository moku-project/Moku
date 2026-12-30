<script lang="ts">
  import type { Icon } from '#lib/types/index.ts'
  import { tick, untrack, type Component } from 'svelte'
  import { X, Book, FilmSlate, Image, Sliders, Info, Keyboard, Gear, HardDrives, PaintBrush, ShieldCheck, Robot, Bug, Broadcast, Database, LockKey, ArrowsClockwise, Code } from 'phosphor-svelte'
  import { settingsState } from '#lib/state/settings.svelte.ts'
  import { app } from '#lib/state/app.svelte.ts'

  import { t, type MessageKey } from '#lib/i18n/index.svelte.ts'

  import GeneralSettings     from './sections/GeneralSettings.svelte'
  import AppearanceSettings  from './sections/AppearanceSettings.svelte'
  import ReaderSettings      from './sections/ReaderSettings.svelte'
  import PlayerSettings      from './sections/PlayerSettings.svelte'
  import LibrarySettings     from './sections/LibrarySettings.svelte'
  import AutomationSettings  from './sections/AutomationSettings.svelte'
  import PerformanceSettings from './sections/PerformanceSettings.svelte'
  import KeybindsSettings    from './sections/KeybindsSettings.svelte'
  import StorageSettings     from './sections/StorageSettings.svelte'
  import FoldersSettings     from './sections/FoldersSettings.svelte'
  import ContentSettings     from './sections/ContentSettings.svelte'
  import AboutSettings       from './sections/AboutSettings.svelte'
  import DevtoolsSettings    from './sections/DevToolsSettings.svelte'
  import TrackingSettings    from './sections/TrackingSettings.svelte'
  import ServerSettings      from './sections/ServerSettings.svelte'
  import AuthSettings        from './sections/AuthSettings.svelte'
  import SyncSettings        from './sections/SyncSettings.svelte'
  import Modal               from '#lib/components/shared/ui/Modal.svelte'
  import BugReporter         from './BugReporter.svelte'
  import TrackerImportModal  from '#lib/components/tracking/TrackerImportModal.svelte'

  interface Props { onclose?: () => void; onOpenThemeEditor?: (id?: string | null) => void }
  let { onclose, onOpenThemeEditor }: Props = $props()
  let importKey = $state<string | null>(null)

  type Section = { component: Component<any>; props?: Record<string, unknown> }
  const section = <P extends Record<string, any>>(component: Component<P>, props?: P): Section => ({ component, props })

  const TABS = [
    { id: 'general',     label: 'settings.shell.tabGeneral',     icon: Gear,            sections: [section(GeneralSettings)] },
    { id: 'appearance',  label: 'settings.shell.tabAppearance',  icon: PaintBrush,      sections: [section(AppearanceSettings, { onOpenThemeEditor: (id?: string | null) => onOpenThemeEditor?.(id) })] },
    { id: 'reader',      label: 'settings.shell.tabReader',      icon: Book,            sections: [section(ReaderSettings)] },
    { id: 'player',      label: 'settings.shell.tabPlayer',      icon: FilmSlate,       sections: [section(PlayerSettings)] },
    { id: 'library',     label: 'settings.shell.tabLibrary',     icon: Image,           sections: [section(LibrarySettings), section(FoldersSettings)] },
    { id: 'automation',  label: 'settings.shell.tabAutomation',  icon: Robot,           sections: [section(AutomationSettings)] },
    { id: 'tracking',    label: 'settings.shell.tabTracking',    icon: Broadcast,       sections: [section(TrackingSettings, { onImport: (key: string) => (importKey = key) })] },
    { id: 'performance', label: 'settings.shell.tabPerformance', icon: Sliders,         sections: [section(PerformanceSettings)] },
    { id: 'keybinds',    label: 'settings.shell.tabKeybinds',    icon: Keyboard,        sections: [section(KeybindsSettings)] },
    { id: 'storage',     label: 'settings.shell.tabStorage',     icon: HardDrives,      sections: [section(StorageSettings)] },
    { id: 'content',     label: 'settings.shell.tabContent',     icon: ShieldCheck,     sections: [section(ContentSettings)] },
    { id: 'sync',        label: 'settings.shell.tabSync',        icon: ArrowsClockwise, sections: [section(SyncSettings)] },
    { id: 'server',      label: 'settings.shell.tabServer',      icon: Database,        sections: [section(ServerSettings)] },
    { id: 'auth',        label: 'settings.shell.tabAuth',        icon: LockKey,         sections: [section(AuthSettings)] },
    { id: 'about',       label: 'settings.shell.tabAbout',       icon: Info,            sections: [section(AboutSettings)] },
    { id: 'developer',   label: 'settings.shell.tabDeveloper',   icon: Code,            sections: [section(DevtoolsSettings), section(ServerSettings, { developer: true })], secret: true },
  ] as const satisfies readonly { id: string; label: MessageKey; icon: Icon; sections: Section[]; secret?: true }[]
  type Tab = typeof TABS[number]['id']

  const anims = $derived(settingsState.settings.qolAnimations ?? true)
  let tab: Tab           = $state((TABS.some(x => x.id === app.settingsTab) ? app.settingsTab : 'general') as Tab)
  let prevTabIndex       = $state(0)
  let tabSlideDir        = $state<'up'|'down'>('down')
  let tabIconKey         = $state(0)
  let contentBodyEl: HTMLDivElement
  let modalEl: HTMLDivElement
  let bugReporterOpen    = $state(false)
  const activeTab        = $derived(TABS.find(x => x.id === tab))
  // Developer tools have no entry in the list; double-clicking the sidebar title opens them.
  const listedTabs       = TABS.filter(x => !('secret' in x))

  function toggleDeveloper() {
    setTab(tab === 'developer' ? 'general' : 'developer')
  }

  $effect(() => { tab; tick().then(() => contentBodyEl?.scrollTo({ top: 0 })) })

  function setTab(id: Tab) {
    if (anims) {
      const next = TABS.findIndex(x => x.id === id)
      tabSlideDir = next > prevTabIndex ? 'down' : 'up'
      prevTabIndex = next
      tabIconKey++
    }
    tab = id
  }

  $effect(() => {
    const want = app.settingsTab
    untrack(() => { if (want !== tab && TABS.some(x => x.id === want)) setTab(want as Tab) })
  })

  function close() { onclose?.() }
</script>

<Modal onClose={close}>
  <div class="s-modal" role="dialog" aria-modal="true" aria-label={t('nav.settings')} bind:this={modalEl}>

    <div class="s-sidebar">
      <p class="s-sidebar-title" ondblclick={toggleDeveloper}>{t('nav.settings')}</p>
      <nav>
        {#each listedTabs as item}
          <button class="s-nav-item" class:active={tab === item.id} class:anims data-tour={`settings-tab-${item.id}`} onclick={() => setTab(item.id)}>
            <span class="s-nav-icon"
              class:slide-down={anims && tab === item.id && tabSlideDir === 'down'}
              class:slide-up={anims && tab === item.id && tabSlideDir === 'up'}>
              {#key anims && tab === item.id ? tabIconKey : 0}
                <item.icon size={14} weight={tab === item.id ? 'regular' : 'light'} />
              {/key}
            </span>
            <span>{t(item.label)}</span>
          </button>
        {/each}
      </nav>
      <div class="s-sidebar-spacer"></div>
      <button class="s-nav-item s-bug-btn" class:anims onclick={() => (bugReporterOpen = true)}>
        <Bug size={14} weight="light" />
        <span>{t('settings.shell.reportIssue')}</span>
      </button>
    </div>

    <div class="s-content">
      <div class="s-content-header">
        <div class="s-content-header-left">
          <span class="s-header-icon"
            class:slide-down={anims && tabSlideDir === 'down'}
            class:slide-up={anims && tabSlideDir === 'up'}>
            {#key tabIconKey}
              {#if activeTab}<activeTab.icon size={13} weight="light" />{/if}
            {/key}
          </span>
          <p class="s-content-title">{activeTab ? t(activeTab.label) : ''}</p>
        </div>
        <button class="s-close-btn" aria-label={t('settings.shell.closeSettings')} onclick={close}><X size={15} weight="light" /></button>
      </div>

      <div class="s-content-body" bind:this={contentBodyEl}>
        {#each activeTab?.sections ?? [] as { component: Body, props }}
          <Body {...props} />
        {/each}
      </div>
    </div>

  </div>
</Modal>

{#if bugReporterOpen}
  <BugReporter onClose={() => (bugReporterOpen = false)} />
{/if}

{#if importKey}
  <TrackerImportModal
    trackerKey={importKey}
    onClose={() => (importKey = null)}
    onDone={() => (importKey = null)}
  />
{/if}

<style>
  .s-sidebar-spacer { flex: 1; }
  .s-sidebar-title { user-select: none; }

  .s-bug-btn { color: var(--text-faint) !important; }
  .s-bug-btn:hover {
    color: var(--color-error) !important;
    background: var(--color-error-bg) !important;
  }
</style>