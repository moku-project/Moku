import { platformService } from "#lib/platform-service/index.ts";

class ChromeState {
  titlebarRevealed = $state(false);
  fullscreen       = $state(false);
}

export const chromeState = new ChromeState();

// Escape leaves fullscreen before it closes anything, as the browser's own fullscreen does.
export function leaveFullscreen(): boolean {
  if (!chromeState.fullscreen) return false;
  platformService.toggleFullscreen().catch(console.error);
  return true;
}
