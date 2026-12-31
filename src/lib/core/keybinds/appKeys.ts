import { goto } from '$app/navigation'
import { app } from '#lib/state/app.svelte.ts'
import { settingsState } from '#lib/state/settings.svelte.ts'
import { matchesKeybind } from '#lib/core/keybinds/keybindEngine.ts'
import type { KeybindId } from '#lib/core/keybinds/defaultBinds.ts'

export const PAGE_BINDS: Record<string, KeybindId> = {
  '/':           'goHome',
  '/library':    'goLibrary',
  '/browse':     'goBrowse',
  '/downloads':  'goDownloads',
  '/recent':     'goRecent',
  '/extensions': 'goExtensions',
}

export const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))

function focusSearch(): boolean {
  const input = [...document.querySelectorAll<HTMLInputElement>('main [data-page-search]')].find(el => el.offsetParent)
  input?.focus()
  input?.select()
  return !!input
}

// App-wide binds; the reader has its own.
export function onAppKey(e: KeyboardEvent) {
  if (e.defaultPrevented || location.pathname.startsWith('/media/')) return
  const binds = settingsState.settings.keybinds
  const is = (id: KeybindId) => matchesKeybind(e, binds[id])

  const page = Object.entries(PAGE_BINDS).find(([, id]) => is(id))?.[0]
  if (page !== undefined) {
    e.preventDefault()
    app.setSettingsOpen(false)
    void goto(page)
  } else if (is('appSettings')) {
    e.preventDefault()
    app.setSettingsOpen(!app.settingsOpen)
  } else if (isTyping(e.target) || app.settingsOpen) {
    return
  } else if (is('focusSearch')) {
    if (focusSearch()) e.preventDefault()
  } else if (is('goBack')) {
    e.preventDefault()
    history.back()
  } else if (is('goForward')) {
    e.preventDefault()
    history.forward()
  }
}
