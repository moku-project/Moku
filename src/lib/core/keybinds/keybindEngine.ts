export function eventToKeybind(e: KeyboardEvent): string {
  if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return "";
  const parts: string[] = [];
  if (e.ctrlKey)  parts.push("ctrl");
  if (e.altKey)   parts.push("alt");
  if (e.shiftKey) parts.push("shift");
  if (e.metaKey)  parts.push("meta");
  parts.push(e.key);
  return parts.join("+");
}

export function matchesKeybind(e: KeyboardEvent, bind: string): boolean {
  return eventToKeybind(e) === bind;
}


// A bind as shown to people, such as "R" or "Shift+F10".
export function keybindLabel(bind: string): string {
  const names: Record<string, string> = { " ": "Space", ctrl: "Ctrl", alt: "Alt", shift: "Shift", meta: "Meta", ContextMenu: "Menu" };
  return bind.split(/\+(?=.)/).map(p => names[p] ?? (p.length === 1 ? p.toUpperCase() : p)).join("+");
}
