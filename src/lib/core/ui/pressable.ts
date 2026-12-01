// Cards that hold their own buttons can't be a <button>, so they press like one from the keyboard instead.
export function pressOnKey(e: KeyboardEvent & { currentTarget: EventTarget & HTMLElement }) {
  if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
  e.preventDefault()
  e.currentTarget.click()
}
