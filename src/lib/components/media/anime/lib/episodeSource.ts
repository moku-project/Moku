import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
import { baseUrl, absoluteServerUrl } from "#lib/server-adapters/tsunagu/gql.ts";
import { serverFetch } from "#lib/core/net/serverFetch.ts";
import { errorMessage } from "#lib/core/util.ts";
import type { SkipMarker } from "#lib/server-adapters/types.ts";

export type { SkipMarker };

export interface EpisodeStreamSource {
  label: string;
  resolution: number;
  preferred: boolean;
  url: string;
}

export interface EpisodeSource {
  url?: string;
  sources?: EpisodeStreamSource[];
  subtitles?: { lang: string; url: string }[];
  skipMarkers?: SkipMarker[];
  unavailable?: boolean;
  error?: string;
}

function dedupeByUrl(sources: EpisodeStreamSource[]): EpisodeStreamSource[] {
  const seen = new Set<string>();
  return sources.filter((s) => (seen.has(s.url) ? false : (seen.add(s.url), true)));
}

export async function resolveEpisodeSource(chapterId: string): Promise<EpisodeSource> {
  try {
    const chapter = await tsunagu.episodeSource(chapterId);

    const vs  = chapter?.videoStream;
    const raw = vs?.url ?? chapter?.videoUrl ?? null;
    if (!raw) return { unavailable: true };

    return {
      url: absoluteServerUrl(raw),
      sources: dedupeByUrl(
        (vs?.sources ?? [])
          .filter((s) => s?.url)
          .map((s) => ({
            label: s.label || (s.resolution ? `${s.resolution}p` : "Source"),
            resolution: s.resolution ?? 0,
            preferred: !!s.preferred,
            url: absoluteServerUrl(s.url),
          })),
      ).sort((a, b) => b.resolution - a.resolution),
      subtitles: (vs?.subtitles ?? [])
        .filter((s) => s?.url)
        .map((s) => ({ lang: s.lang || "Sub", url: absoluteServerUrl(s.url) })),
      skipMarkers: (vs?.skipMarkers ?? []).filter((m) => m && m.endMs > m.startMs),
    };
  } catch (e) {
    return { unavailable: true, error: errorMessage(e) };
  }
}

export async function resolveSkipTimestamps(chapterId: string, episodeLengthMs: number): Promise<SkipMarker[]> {
  const len = Number.isFinite(episodeLengthMs) && episodeLengthMs > 0 ? Math.round(episodeLengthMs) : null;
  try {
    return (await tsunagu.skipTimestamps(chapterId, len)).filter((m) => m && m.endMs > m.startMs);
  } catch (e) {
    console.warn("[aniskip] skipTimestamps failed", e);
    return [];
  }
}

export interface ProbeResult {
  ok: boolean;
  stage?: "resolve" | "verify";
  streamType?: string;
  status?: number;
  error?: string;
}

// The server tries the episode's stream before the player does; null when it can't say.
export async function probeStream(mediaId: string, chapterId: string): Promise<ProbeResult | null> {
  const ctl = new AbortController();
  const to  = setTimeout(() => ctl.abort(), 45_000);
  try {
    const r = await serverFetch(`${baseUrl()}/content/${mediaId}/${chapterId}/video/probe`, { signal: ctl.signal });
    return (await r.json()) as ProbeResult;
  } catch {
    return null;
  } finally {
    clearTimeout(to);
  }
}
