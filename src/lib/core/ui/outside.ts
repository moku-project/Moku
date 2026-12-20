import type { Attachment } from 'svelte/attachments'

// Wrap the toggle too, so pressing it again closes instead of reopening: {@attach open && onOutside(close)}.
export function onOutside(close: (e: MouseEvent) => void): Attachment<HTMLElement> {
  return (node) => {
    const down = (e: MouseEvent) => { if (!node.contains(e.target as Node)) close(e) }
    document.addEventListener('mousedown', down, true)
    return () => document.removeEventListener('mousedown', down, true)
  }
}
