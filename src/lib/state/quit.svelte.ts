import { platformService } from '#lib/platform-service/index.ts'
import { settingsState, updateSettings, flushSettings } from '#lib/state/settings.svelte.ts'
import { historyState } from '#lib/state/history.svelte.ts'

// Unsent sessions are already kept locally, so a slow server only delays them to the next launch.
const QUIT_BUDGET_MS = 2_000

type QuitHook = () => Promise<unknown> | void

const hooks = new Set<QuitHook>()

// Work that has to finish before the app exits, such as a reader's unsent progress.
export function beforeQuit(hook: QuitHook): () => void {
  hooks.add(hook)
  return () => hooks.delete(hook)
}

export const closePrompt = $state({ open: false })

let exitNotice = $state<{ title: string; body: string; done: () => void } | null>(null)

export const exitCountdown = {
  get current() { return exitNotice },
}

// Resolves when the countdown runs out or the user closes it, for the caller to quit Moku.
export function showExitCountdown(title: string, body: string): Promise<void> {
  return new Promise(resolve => {
    exitNotice = { title, body, done: () => { exitNotice = null; resolve() } }
  })
}

let quitting = false

export async function quitApp(): Promise<void> {
  if (quitting) return
  quitting = true
  const work = [...hooks, () => historyState.flush(), flushSettings].map(async hook => hook())
  await Promise.race([Promise.allSettled(work), new Promise(done => setTimeout(done, QUIT_BUDGET_MS))])
  await platformService.exitApp()
}

export function requestClose() {
  const action = settingsState.settings.closeAction ?? 'ask'
  if (action === 'tray') void platformService.hideWindow()
  else if (action === 'quit') void quitApp()
  else closePrompt.open = true
}

export function answerClose(choice: 'tray' | 'quit', remember: boolean) {
  closePrompt.open = false
  if (remember) updateSettings({ closeAction: choice })
  if (choice === 'tray') void platformService.hideWindow()
  else void quitApp()
}

// Held for the app's whole life, so Alt+F4 and the tray's Quit save even while the title bar is hidden.
export function listenForQuit(): () => void {
  let gone = false
  const unlisteners: (() => void)[] = []
  const keep = (unlisten: () => void) => { if (gone) unlisten(); else unlisteners.push(unlisten) }
  void platformService.onCloseRequested(requestClose).then(keep)
  void platformService.onTrayQuit(() => void quitApp()).then(keep)
  return () => {
    gone = true
    for (const unlisten of unlisteners) unlisten()
  }
}
