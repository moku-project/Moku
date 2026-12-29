import type { MessageKey } from '#lib/i18n/index.svelte.ts'

// Reader binds only act in the reader, and library binds only on a focused title, so the same key can be used in both.
const GROUPS = {
  reader:  "settings.keybinds.groupReader",
  library: "settings.keybinds.groupLibrary",
} satisfies Record<string, MessageKey>

const BINDS = {
  turnPageRight:          { key: "ArrowRight",      group: "reader",  label: "keybinds.turnPageRight" },
  turnPageLeft:           { key: "ArrowLeft",       group: "reader",  label: "keybinds.turnPageLeft" },
  scrollUp:               { key: "ArrowUp",         group: "reader",  label: "keybinds.scrollUp" },
  scrollDown:             { key: "ArrowDown",       group: "reader",  label: "keybinds.scrollDown" },
  pageUp:                 { key: "PageUp",          group: "reader",  label: "keybinds.pageUp" },
  pageDown:               { key: "PageDown",        group: "reader",  label: "keybinds.pageDown" },
  firstPage:              { key: "ctrl+ArrowLeft",  group: "reader",  label: "keybinds.firstPage" },
  lastPage:               { key: "ctrl+ArrowRight", group: "reader",  label: "keybinds.lastPage" },
  turnChapterRight:       { key: "]",               group: "reader",  label: "keybinds.turnChapterRight" },
  turnChapterLeft:        { key: "[",               group: "reader",  label: "keybinds.turnChapterLeft" },
  exitReader:             { key: "Backspace",       group: "reader",  label: "keybinds.exitReader" },
  toggleReadingDirection: { key: "d",               group: "reader",  label: "keybinds.toggleReadingDirection" },
  togglePageStyle:        { key: "q",               group: "reader",  label: "keybinds.togglePageStyle" },
  toggleFullscreen:       { key: "f",               group: "reader",  label: "keybinds.toggleFullscreen" },
  openSettings:           { key: "o",               group: "reader",  label: "keybinds.openSettings" },
  toggleBookmark:         { key: "m",               group: "reader",  label: "keybinds.toggleBookmark" },
  toggleAutoScroll:       { key: "s",               group: "reader",  label: "keybinds.toggleAutoScroll" },
  libraryMenu:            { key: "m",               group: "library", label: "keybinds.libraryMenu" },
} satisfies Record<string, { key: string; group: keyof typeof GROUPS; label: MessageKey }>

export type KeybindId = keyof typeof BINDS
export type Keybinds = Record<KeybindId, string>

const IDS = Object.keys(BINDS) as KeybindId[]

export const DEFAULT_KEYBINDS = Object.fromEntries(IDS.map(id => [id, BINDS[id].key])) as Keybinds

export const keybindName = (id: KeybindId): MessageKey => BINDS[id].label

export const KEYBIND_GROUPS = (Object.keys(GROUPS) as (keyof typeof GROUPS)[]).map(group => ({
  label: GROUPS[group],
  keys:  IDS.filter(id => BINDS[id].group === group),
}))
