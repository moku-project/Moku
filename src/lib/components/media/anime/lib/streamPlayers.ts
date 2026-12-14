import type HlsType from "hls.js";
import type { MediaPlayerClass } from "dashjs";
import { isServerUrl, serverFetch } from "#lib/core/net/serverFetch.ts";
import { authHeaders } from "#lib/state/auth.svelte.ts";

export type StreamKind = "native" | "hls" | "dash";

// Reads the stream's type from its first bytes' headers; a stalled server fails after 10 s instead
// of leaving the player spinning. Null when the server didn't answer.
export async function streamKind(url: string, video: HTMLVideoElement): Promise<StreamKind | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10_000);
  let ct = "";
  try {
    const r = await serverFetch(url, { headers: { Range: "bytes=0-1" }, signal: ctl.signal });
    r.body?.cancel().catch(() => {});
    if (!r.ok) return null;
    ct = (r.headers.get("content-type") ?? "").toLowerCase();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
  const isHls  = ct.includes("mpegurl") || url.includes(".m3u8");
  const isDash = ct.includes("dash+xml") || url.includes(".mpd");
  if ((!isHls && !isDash) || (isHls && video.canPlayType("application/vnd.apple.mpegurl"))) return "native";
  return isHls ? "hls" : "dash";
}

// Null when hls.js can't run here; undefined when another stream was asked for while it loaded.
export async function createHls(video: HTMLVideoElement, url: string, wanted: () => boolean, onFatal: () => void): Promise<HlsType | null | undefined> {
  const { default: Hls } = await import("hls.js");
  if (!wanted()) return undefined;
  if (!Hls.isSupported()) return null;
  const hls = new Hls({
    enableWorker: true,
    xhrSetup: (xhr, u) => {
      if (isServerUrl(u)) for (const [k, v] of Object.entries(authHeaders())) xhr.setRequestHeader(k, v);
    },
  });
  hls.on(Hls.Events.MANIFEST_PARSED, () => { void video.play().catch(() => {}); });
  hls.on(Hls.Events.ERROR, (_e, data) => { if (data.fatal) onFatal(); });
  hls.loadSource(url);
  hls.attachMedia(video);
  return hls;
}

// Null when dash.js can't run here; undefined when another stream was asked for while it loaded.
export async function createDash(
  video: HTMLVideoElement,
  url: string,
  wanted: () => boolean,
  on: { error: () => void; textTracks: () => void },
): Promise<MediaPlayerClass | null | undefined> {
  const mod = await import("dashjs");
  if (!wanted()) return undefined;
  const dashjs = (mod as any).default ?? mod;
  if (typeof dashjs?.MediaPlayer !== "function") return null;
  const ev = dashjs.MediaPlayer.events;
  const dash: MediaPlayerClass = dashjs.MediaPlayer().create();
  dash.on(ev.ERROR, on.error);
  dash.on(ev.TEXT_TRACKS_ADDED, on.textTracks);
  dash.on(ev.STREAM_INITIALIZED, on.textTracks);
  dash.addRequestInterceptor(async (req) => {
    if (isServerUrl(req.url)) req.headers = { ...req.headers, ...authHeaders() };
    return req;
  });
  dash.initialize(video, url, true);
  return dash;
}
