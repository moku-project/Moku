// Chinese, Japanese and Korean input compose a word over several keys; those keys belong to the input method.
export function swallowImeKeys(e: KeyboardEvent) {
  if (e.isComposing || e.keyCode === 229) e.stopImmediatePropagation()
}

// Calls back with an input's text, but not while a word is still being composed.
export function onText(cb: (value: string) => void) {
  return {
    oninput: (e: Event & { currentTarget: HTMLInputElement }) => { if (!(e as unknown as InputEvent).isComposing) cb(e.currentTarget.value) },
    oncompositionend: (e: CompositionEvent & { currentTarget: HTMLInputElement }) => cb(e.currentTarget.value),
  }
}
