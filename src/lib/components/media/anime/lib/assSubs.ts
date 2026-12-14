import JASSUB from "jassub";
import workerUrl from "jassub/dist/wasm/jassub-worker.js?url";
import wasmUrl from "jassub/dist/wasm/jassub-worker.wasm?url";
import modernWasmUrl from "jassub/dist/wasm/jassub-worker-modern.wasm?url";
import fontUrl from "jassub/dist/default.woff2?url";

export interface AssRenderer {
  destroy(): void;
  ready: Promise<unknown>;
}

export function mountAss(video: HTMLVideoElement, subContent: string): AssRenderer {
  const inst = new JASSUB({ video, subContent, workerUrl, wasmUrl, modernWasmUrl, fonts: [fontUrl] });
  const ready = (inst as unknown as { ready?: Promise<unknown> }).ready;
  return {
    ready: ready && typeof ready.then === "function" ? ready : Promise.resolve(),
    destroy() {
      try { inst.destroy(); } catch { }
    },
  };
}
