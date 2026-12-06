const CHANGE_PREVIEW_MS = 900;
const HOVER_DELAY_MS    = 350;
const HOVER_EXIT_MS     = 250;

/**
 * When the tap-zone overlay shows over the page: briefly after the layout changes, and for as long as the
 * pointer or keyboard focus rests on the tap-zone settings (after a short delay, so passing over them on
 * the way elsewhere doesn't flash it).
 */
export class TapZonePreviewState {
  visible = $state(false);

  private hovered      = false;
  private pointerIn    = false;
  private focusIn      = false;
  private hideTimer:  ReturnType<typeof setTimeout> | null = null;
  private hoverTimer: ReturnType<typeof setTimeout> | null = null;

  /** Shows the overlay for a moment, after the layout changed. */
  flash() {
    this.visible = true;
    this.clearHide();
    if (!this.hovered) this.hideAfter(CHANGE_PREVIEW_MS);
  }

  /** The pointer or focus entered or left the tap-zone settings. */
  setHovered(source: "pointer" | "focus", inside: boolean) {
    if (source === "pointer") this.pointerIn = inside;
    else this.focusIn = inside;

    if (this.pointerIn || this.focusIn) {
      if (this.hovered || this.hoverTimer) return;
      this.hoverTimer = setTimeout(() => {
        this.hoverTimer = null;
        if (!this.pointerIn && !this.focusIn) return;
        this.hovered = true;
        this.visible = true;
        this.clearHide();
      }, HOVER_DELAY_MS);
      return;
    }

    if (this.hoverTimer) clearTimeout(this.hoverTimer);
    this.hoverTimer = null;
    if (!this.hovered) return;
    this.hovered = false;
    this.clearHide();
    this.hideAfter(HOVER_EXIT_MS);
  }

  dispose() {
    this.clearHide();
    if (this.hoverTimer) clearTimeout(this.hoverTimer);
    this.hoverTimer = null;
  }

  private hideAfter(ms: number) {
    this.hideTimer = setTimeout(() => { this.visible = false; this.hideTimer = null; }, ms);
  }

  private clearHide() {
    if (this.hideTimer) clearTimeout(this.hideTimer);
    this.hideTimer = null;
  }
}
