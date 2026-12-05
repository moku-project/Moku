import { ZOOM_MIN, ZOOM_MAX } from "#lib/state/mangaReader.svelte.ts";

export function clampZoom(z: number, min = ZOOM_MIN): number {
  return Math.max(min, Math.min(ZOOM_MAX, z));
}

export interface ZoomAnchor {
  el: HTMLElement | null;
  ratioX: number;
  ratioY: number;
  viewportX: number;
  viewportY: number;
}

export function captureZoomAnchor(
  containerEl: HTMLElement | null,
  style: string,
  anchor: ZoomAnchor,
  clientX?: number,
  clientY?: number,
) {
  if (!containerEl || style !== "longstrip") return;
  anchor.el = null;
  const containerRect = containerEl.getBoundingClientRect();
  const x = clientX ?? containerRect.left + containerEl.clientWidth / 2;
  const y = clientY ?? containerRect.top + containerEl.clientHeight / 2;
  let target: HTMLElement | null = null;
  let bestDistance = Infinity;
  for (const img of containerEl.querySelectorAll<HTMLElement>("img[data-local-page]")) {
    const rect = img.getBoundingClientRect();
    const dx = x < rect.left ? rect.left - x : x > rect.right ? x - rect.right : 0;
    const dy = y < rect.top ? rect.top - y : y > rect.bottom ? y - rect.bottom : 0;
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) { bestDistance = distance; target = img; }
  }
  if (!target) return;
  const rect = target.getBoundingClientRect();
  anchor.el = target;
  anchor.ratioX = rect.width ? (x - rect.left) / rect.width : 0.5;
  anchor.ratioY = rect.height ? (y - rect.top) / rect.height : 0.5;
  anchor.viewportX = x - containerRect.left;
  anchor.viewportY = y - containerRect.top;
}

export function restoreZoomAnchor(
  containerEl: HTMLElement | null,
  anchor: ZoomAnchor,
) {
  if (!containerEl || !anchor.el) return;
  requestAnimationFrame(() => {
    if (!anchor.el) return;
    const rect = anchor.el.getBoundingClientRect();
    const containerRect = containerEl.getBoundingClientRect();
    containerEl.scrollLeft += rect.left + anchor.ratioX * rect.width - (containerRect.left + anchor.viewportX);
    containerEl.scrollTop += rect.top + anchor.ratioY * rect.height - (containerRect.top + anchor.viewportY);
    anchor.el = null;
  });
}
