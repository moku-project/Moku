const HOLD_MS  = 500;
const SLOP_PX  = 10;

// Touch has no right-click, so holding a page opens the same menu; whichever of the two fires first wins.
export function pageMenuTrigger(node: HTMLElement, open: (x: number, y: number, target: Element) => void) {
  let timer = 0;
  let sx = 0, sy = 0;
  let target: Element | null = null;
  let openedAt = 0;

  const cancel = () => { clearTimeout(timer); timer = 0; };
  const fire = (x: number, y: number, el: Element) => {
    cancel();
    openedAt = performance.now();
    open(x, y, el);
  };

  function down(e: PointerEvent) {
    cancel();
    if (e.pointerType === "mouse" || !e.isPrimary) return;
    sx = e.clientX; sy = e.clientY; target = e.target as Element;
    timer = window.setTimeout(() => { if (target) fire(sx, sy, target); }, HOLD_MS);
  }
  function move(e: PointerEvent) {
    if (timer && Math.hypot(e.clientX - sx, e.clientY - sy) > SLOP_PX) cancel();
  }
  function context(e: MouseEvent) {
    e.preventDefault();
    if (performance.now() - openedAt < 800) return;
    fire(e.clientX, e.clientY, e.target as Element);
  }
  // Letting go after a hold still clicks, which the reader would take as a tap.
  function click(e: MouseEvent) {
    if (performance.now() - openedAt > 800) return;
    e.stopPropagation();
    e.preventDefault();
  }

  node.addEventListener("pointerdown", down);
  node.addEventListener("pointermove", move);
  node.addEventListener("pointerup", cancel);
  node.addEventListener("pointercancel", cancel);
  node.addEventListener("scroll", cancel, { passive: true });
  node.addEventListener("contextmenu", context);
  node.addEventListener("click", click, true);
  return {
    destroy() {
      cancel();
      node.removeEventListener("pointerdown", down);
      node.removeEventListener("pointermove", move);
      node.removeEventListener("pointerup", cancel);
      node.removeEventListener("pointercancel", cancel);
      node.removeEventListener("scroll", cancel);
      node.removeEventListener("contextmenu", context);
      node.removeEventListener("click", click, true);
    },
  };
}
