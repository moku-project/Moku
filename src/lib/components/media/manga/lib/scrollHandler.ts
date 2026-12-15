export const READ_LINE_PCT = 0.50;

const TAKEOVER = ["wheel", "pointerdown", "touchstart", "keydown"] as const;

// Pages grow as their images load, so a restored position is re-applied until the reader scrolls themselves.
export function holdPosition(container: HTMLElement, apply: () => void, ms = 4_000): () => void {
  const onLoad = () => apply();
  const stop = () => {
    clearTimeout(timer);
    container.removeEventListener("load", onLoad, true);
    for (const type of TAKEOVER) window.removeEventListener(type, stop, true);
  };
  const timer = setTimeout(stop, ms);
  container.addEventListener("load", onLoad, true);
  for (const type of TAKEOVER) window.addEventListener(type, stop, { capture: true, passive: true });
  requestAnimationFrame(apply);
  return stop;
}
