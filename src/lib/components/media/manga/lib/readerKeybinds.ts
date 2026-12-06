import { matchesKeybind }   from "#lib/core/keybinds/keybindEngine.ts";
import { DEFAULT_KEYBINDS } from "#lib/core/keybinds/defaultBinds.ts";
import type { Keybinds }    from "#lib/core/keybinds/defaultBinds.ts";

export interface ReaderKeyActions {
  goNext:           () => void;
  goPrev:           () => void;
  closeReader:      () => void;
  goToPage:         (page: number) => void;
  scrollKeyDown:    (direction: -1 | 1, repeat: boolean) => void;
  stopVerticalScroll: () => void;
  moveVertical:     (direction: -1 | 1, byPage: boolean) => void;
  lastPage:         () => number;
  adjustZoom:       (delta: number) => void;
  resetZoom:        () => void;
  cycleStyle:       () => void;
  toggleDirection:  () => void;
  openSettings:     () => void;
  toggleBookmark:   () => void;
  toggleAutoScroll: () => void;
  chapterNext:      () => void;
  chapterPrev:      () => void;
  closePopovers:    () => boolean;
  getKeybinds:      () => Keybinds;
}

const ZOOM_STEP = 0.10;

async function toggleFullscreen() {
  if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
  else await document.exitFullscreen();
}

export interface ReaderKeyHandlers {
  onKeyDown: (e: KeyboardEvent) => void;
  onKeyUp: (e: KeyboardEvent) => void;
  onBlur: () => void;
}

export function createReaderKeyHandlers(actions: ReaderKeyActions): ReaderKeyHandlers {
  let activeScrollCode: string | null = null;
  const keybinds = () => ({ ...DEFAULT_KEYBINDS, ...actions.getKeybinds() });
  const stopVerticalScroll = () => {
    activeScrollCode = null;
    actions.stopVerticalScroll();
  };

  function onKeyDown(e: KeyboardEvent) {
    const target = e.target;
    const isEditable = target instanceof HTMLElement && (
      target.isContentEditable ||
      target.closest("input, textarea, select, [contenteditable='true'], [role='textbox']")
    );
    if (isEditable) return;

    if (e.key === "Escape") {
      e.preventDefault();
      if (actions.closePopovers()) return;
      actions.closeReader();
      return;
    }
    // A focused control keeps Enter and Space for itself; every other key still reaches the reader, so
    // clicking a toolbar button doesn't leave the arrow keys dead until the page is clicked.
    if ((e.key === "Enter" || e.key === " ") && target instanceof HTMLElement && target.closest("button, a")) return;

    if (e.ctrlKey) {
      if (e.key === "=" || e.key === "+") { e.preventDefault(); actions.adjustZoom(ZOOM_STEP); return; }
      if (e.key === "-")                  { e.preventDefault(); actions.adjustZoom(-ZOOM_STEP); return; }
      if (e.key === "0")                  { e.preventDefault(); actions.resetZoom(); return; }
    }

    const kb = keybinds();
    if (matchesKeybind(e, kb.scrollUp)) {
      e.preventDefault();
      activeScrollCode = e.code || e.key;
      actions.scrollKeyDown(-1, e.repeat);
      return;
    }
    if (matchesKeybind(e, kb.scrollDown)) {
      e.preventDefault();
      activeScrollCode = e.code || e.key;
      actions.scrollKeyDown(1, e.repeat);
      return;
    }
    if      (matchesKeybind(e, kb.exitReader))             { e.preventDefault(); actions.closeReader(); }
    else if (matchesKeybind(e, kb.turnPageRight))          { e.preventDefault(); actions.goNext(); }
    else if (matchesKeybind(e, kb.turnPageLeft))           { e.preventDefault(); actions.goPrev(); }
    else if (matchesKeybind(e, kb.pageUp))                 { e.preventDefault(); if (!e.repeat) actions.moveVertical(-1, true); }
    else if (matchesKeybind(e, kb.pageDown))               { e.preventDefault(); if (!e.repeat) actions.moveVertical(1, true); }
    else if (matchesKeybind(e, kb.firstPage))              { e.preventDefault(); actions.goToPage(1); }
    else if (matchesKeybind(e, kb.lastPage))               { e.preventDefault(); actions.goToPage(actions.lastPage()); }
    else if (matchesKeybind(e, kb.turnChapterRight))       { e.preventDefault(); actions.chapterNext(); }
    else if (matchesKeybind(e, kb.turnChapterLeft))        { e.preventDefault(); actions.chapterPrev(); }
    else if (matchesKeybind(e, kb.togglePageStyle))        { e.preventDefault(); actions.cycleStyle(); }
    else if (matchesKeybind(e, kb.toggleReadingDirection)) { e.preventDefault(); actions.toggleDirection(); }
    else if (matchesKeybind(e, kb.toggleFullscreen))       { e.preventDefault(); toggleFullscreen().catch(console.error); }
    else if (matchesKeybind(e, kb.openSettings))           { e.preventDefault(); actions.openSettings(); }
    else if (matchesKeybind(e, kb.toggleBookmark))         { e.preventDefault(); actions.toggleBookmark(); }
    else if (matchesKeybind(e, kb.toggleAutoScroll))       { e.preventDefault(); actions.toggleAutoScroll(); }
  }

  function onKeyUp(e: KeyboardEvent) {
    if (activeScrollCode && (e.code || e.key) === activeScrollCode) stopVerticalScroll();
  }

  return { onKeyDown, onKeyUp, onBlur: stopVerticalScroll };
}
