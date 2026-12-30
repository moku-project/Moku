import type { Attachment } from 'svelte/attachments'

// Runs when the pointer rests on an element, keyboard focus reaches it, or it is pressed.
export function onIntent(run: () => void, delay = 120): Attachment<HTMLElement> {
  return (el) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = () => clearTimeout(timer)
    const start = () => { stop(); timer = setTimeout(run, delay) }
    const now = () => { stop(); run() }
    el.addEventListener('pointerenter', start)
    el.addEventListener('pointerleave', stop)
    el.addEventListener('pointerdown', now)
    el.addEventListener('focus', start)
    return () => {
      stop()
      el.removeEventListener('pointerenter', start)
      el.removeEventListener('pointerleave', stop)
      el.removeEventListener('pointerdown', now)
      el.removeEventListener('focus', start)
    }
  }
}
