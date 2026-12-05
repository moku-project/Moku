import { createPinchGesture }  from "#lib/core/ui/touchscreen.ts";
import { clampZoom } from "./zoomHelpers";

export type { PinchGesture as PinchTracker } from "#lib/core/ui/touchscreen.ts";

export interface PinchTrackerOptions {
  getZoom: () => number;
  setZoom: (z: number) => void;
}

export function createPinchTracker(opts: PinchTrackerOptions) {
  let startZoom = 0;

  return createPinchGesture({
    onPinch(scale) {
      if (startZoom === 0) startZoom = opts.getZoom();
      opts.setZoom(clampZoom(startZoom * scale));
    },
    onPinchEnd() {
      startZoom = 0;
    },
  });
}
