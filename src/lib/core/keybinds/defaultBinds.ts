import type { MessageKey } from '#lib/i18n/index.svelte.ts'

export interface Keybinds {
  turnPageRight:          string;
  turnPageLeft:           string;
  scrollUp:               string;
  scrollDown:             string;
  pageUp:                 string;
  pageDown:               string;
  firstPage:              string;
  lastPage:               string;
  turnChapterRight:       string;
  turnChapterLeft:        string;
  exitReader:             string;
  toggleReadingDirection: string;
  togglePageStyle:        string;
  toggleFullscreen:       string;
  openSettings:           string;
  toggleBookmark:         string;
  toggleAutoScroll:       string;
  libraryContinue:        string;
  libraryPreview:         string;
  libraryMenu:            string;
}

export const DEFAULT_KEYBINDS: Keybinds = {
  turnPageRight:          "ArrowRight",
  turnPageLeft:           "ArrowLeft",
  scrollUp:               "ArrowUp",
  scrollDown:             "ArrowDown",
  pageUp:                 "PageUp",
  pageDown:               "PageDown",
  firstPage:              "ctrl+ArrowLeft",
  lastPage:               "ctrl+ArrowRight",
  turnChapterRight:       "]",
  turnChapterLeft:        "[",
  exitReader:             "Backspace",
  toggleReadingDirection: "d",
  togglePageStyle:        "q",
  toggleFullscreen:       "f",
  openSettings:           "o",
  toggleBookmark:         "m",
  toggleAutoScroll:       "s",
  libraryContinue:        "r",
  libraryPreview:         "i",
  libraryMenu:            "m",
};

export const KEYBIND_LABELS: Record<keyof Keybinds, MessageKey> = {
  turnPageRight:          "keybinds.turnPageRight",
  turnPageLeft:           "keybinds.turnPageLeft",
  scrollUp:               "keybinds.scrollUp",
  scrollDown:             "keybinds.scrollDown",
  pageUp:                 "keybinds.pageUp",
  pageDown:               "keybinds.pageDown",
  firstPage:              "keybinds.firstPage",
  lastPage:               "keybinds.lastPage",
  turnChapterRight:       "keybinds.turnChapterRight",
  turnChapterLeft:        "keybinds.turnChapterLeft",
  exitReader:             "keybinds.exitReader",
  toggleReadingDirection: "keybinds.toggleReadingDirection",
  togglePageStyle:        "keybinds.togglePageStyle",
  toggleFullscreen:       "keybinds.toggleFullscreen",
  openSettings:           "keybinds.openSettings",
  toggleBookmark:         "keybinds.toggleBookmark",
  toggleAutoScroll:       "keybinds.toggleAutoScroll",
  libraryContinue:        "keybinds.libraryContinue",
  libraryPreview:         "keybinds.libraryPreview",
  libraryMenu:            "keybinds.libraryMenu",
};

// Reader binds only act in the reader, and library binds only on a focused title, so the same key can be used in both.
export const KEYBIND_GROUPS: { label: MessageKey; keys: (keyof Keybinds)[] }[] = [
  { label: "settings.keybinds.groupReader", keys: [
    "turnPageRight", "turnPageLeft", "scrollUp", "scrollDown", "pageUp", "pageDown", "firstPage", "lastPage",
    "turnChapterRight", "turnChapterLeft", "exitReader", "toggleReadingDirection", "togglePageStyle",
    "toggleFullscreen", "openSettings", "toggleBookmark", "toggleAutoScroll",
  ] },
  { label: "settings.keybinds.groupLibrary", keys: ["libraryContinue", "libraryPreview", "libraryMenu"] },
];