// Svelte's transitions run in script, so the reduced-motion rule in app.css doesn't reach them.
const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

export const ms = (n: number) => reduced ? 0 : n
