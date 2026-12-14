import { tick } from "svelte";
import type { MediaPlayerClass } from "dashjs";
import { animePlayerState as aps } from "#lib/state/animePlayer.svelte.ts";
import { settingsState, updateSettings } from "#lib/state/settings.svelte.ts";
import { serverFetch } from "#lib/core/net/serverFetch.ts";
import type { AssRenderer } from "#lib/components/media/anime/lib/assSubs.ts";
import { cueTextToSafeHtml } from "#lib/components/media/anime/lib/cueHtml.ts";

const BCP47: Record<string, string> = {
  english: "en", "english (cc)": "en", spanish: "es", "español": "es",
  "spanish (spain)": "es-ES", "español (spain)": "es-ES", "español (españa)": "es-ES",
  "spanish (latin america)": "es-419", "español (latinoamérica)": "es-419",
  portuguese: "pt", "português": "pt", "portuguese (brazil)": "pt-BR", "português (brasil)": "pt-BR",
  french: "fr", "français": "fr", german: "de", deutsch: "de", italian: "it", italiano: "it",
  russian: "ru", "русский": "ru", arabic: "ar", "العربية": "ar", japanese: "ja", "日本語": "ja",
  korean: "ko", "한국어": "ko", chinese: "zh", "中文": "zh",
  "chinese (simplified)": "zh-Hans", "chinese (traditional)": "zh-Hant",
  turkish: "tr", polish: "pl", dutch: "nl", indonesian: "id", thai: "th", vietnamese: "vi", hindi: "hi",
};

export function bcp47(name: string): string {
  const k = (name || "").trim().toLowerCase();
  if (BCP47[k]) return BCP47[k];
  return /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/i.test(k) ? k : "und";
}

type AssSub        = { lang: string; url: string; content: string };
type ManifestTrack = { key: string; label: string; dashIndex?: number };

interface Player {
  video:     () => HTMLVideoElement | null;
  dash:      () => MediaPlayerClass | null;
  chapterId: () => string | undefined;
}

// The episode's subtitles: sidecar VTT files, ASS files drawn by JASSUB (with a VTT copy until it
// loads), and tracks inside the stream itself. The player shows `text` for the VTT kinds.
export class Subtitles {
  assSubs        = $state<AssSub[]>([]);
  classified     = $state(false);
  manifestTracks = $state<ManifestTrack[]>([]);
  assRenderer    = $state<AssRenderer | null>(null);
  text           = $state("");

  #player: Player;
  #assVtt: { track: HTMLTrackElement; url: string } | null = null;
  #choiceMade = false;
  // Overlapping calls could otherwise both mount JASSUB.
  #assGen = 0;
  #assPending = false;

  constructor(player: Player) {
    this.#player = player;
  }

  readonly sidecar = $derived(
    this.classified ? aps.subtitles.filter(s => !this.assSubs.some(a => a.url === s.url)) : [],
  );

  readonly menu = $derived.by(() => {
    const rows = [
      ...this.sidecar.map(s => ({ key: s.lang, lang: s.lang, label: s.lang, pick: () => this.selectVtt(s.lang) })),
      ...this.assSubs.map(a => ({ key: a.lang, lang: a.lang, label: `${a.lang} · ASS`, pick: () => this.selectAss(a) })),
      ...this.manifestTracks.map(mt => ({ key: mt.key, lang: mt.label || mt.key, label: mt.label, pick: () => this.selectManifest(mt) })),
    ];
    const seen = new Set<string>();
    return rows.filter(r => {
      const code = bcp47(r.lang);
      const k = code !== "und" ? code : r.lang.trim().toLowerCase();
      return seen.has(k) ? false : (seen.add(k), true);
    });
  });

  renderCues = () => {
    const tracks = this.#player.video()?.textTracks;
    if (!tracks) { this.text = ""; return; }
    let out = "";
    for (let i = 0; i < tracks.length && !out; i++) {
      const track = tracks[i];
      if (track.mode === "disabled" || !track.activeCues) continue;
      const parts: string[] = [];
      for (let j = 0; j < track.activeCues.length; j++) {
        const raw = (track.activeCues[j] as VTTCue).text ?? "";
        if (raw.trim()) parts.push(raw);
      }
      out = parts.join("\n");
    }
    this.text = cueTextToSafeHtml(out);
  };

  refreshManifest() {
    if (this.#player.dash()) return;
    const tt = this.#player.video()?.textTracks;
    const out: ManifestTrack[] = [];
    if (tt) {
      for (let i = 0; i < tt.length; i++) {
        const k = tt[i].kind;
        if (k && k !== "subtitles" && k !== "captions") continue;
        const lang  = tt[i].language || "";
        const label = tt[i].label || lang || `Track ${i + 1}`;
        const key   = lang || label;
        if (aps.subtitles.some(s => s.lang === key)) continue;
        out.push({ key, label });
      }
    }
    this.manifestTracks = out;
    if (aps.activeSubtitle && !this.assRenderer && !this.#assPending && this.#hasTrack(aps.activeSubtitle)) {
      this.#applyVtt(aps.activeSubtitle);
    }
  }

  syncDash = () => {
    const dash = this.#player.dash();
    if (!dash) return;
    let tracks: { lang?: string | null }[] = [];
    try { tracks = dash.getTracksFor("text") ?? []; } catch { tracks = []; }
    this.manifestTracks = tracks.map((tr, i) => ({ key: `dash:${tr.lang || i}`, label: tr.lang || `Text ${i + 1}`, dashIndex: i }));
    if (aps.activeSubtitle) {
      const m = this.manifestTracks.find(x => x.key === aps.activeSubtitle);
      if (m) this.#applyDashText(m.dashIndex!);
    } else if (!this.#choiceMade && this.manifestTracks.length && (settingsState.settings.autoEnableSubtitles ?? true)) {
      const m = this.manifestTracks.find(x => isPreferred(x.label)) ?? this.manifestTracks[0];
      this.#applyDashText(m.dashIndex!);
      aps.activeSubtitle = m.key;
    }
  };

  // Fetches each sidecar file once to tell ASS from VTT, then turns on the remembered or preferred one.
  async classify() {
    const forChapter = this.#player.chapterId();
    this.dispose();
    this.assSubs = [];
    this.classified = false;
    const found: AssSub[] = [];
    await Promise.all(aps.subtitles.map(async (s) => {
      try {
        const res = await serverFetch(s.url);
        if (!res.ok) return;
        const fmt = (res.headers.get("X-Subtitle-Format") || "").toLowerCase();
        const txt = await res.text();
        const sniffAss = txt.replace(/^﻿/, "").trimStart().slice(0, 16).toLowerCase().startsWith("[script info]");
        if (fmt === "ass" || fmt === "ssa" || (!fmt && sniffAss)) found.push({ ...s, content: txt });
      } catch { }
    }));
    if (this.#player.chapterId() !== forChapter) return;
    this.assSubs = found;
    this.classified = true;
    await tick();

    if (aps.activeSubtitle) {
      const ass = found.find(a => a.lang === aps.activeSubtitle);
      if (ass) { if (!this.assRenderer && !this.#assPending) void this.#applyAss(ass); }
      else if (this.#hasTrack(aps.activeSubtitle)) this.#applyVtt(aps.activeSubtitle);
    } else if (!this.#choiceMade && aps.subtitles.length && (settingsState.settings.autoEnableSubtitles ?? true)) {
      const first = aps.subtitles.find(s => isPreferred(s.lang)) ?? aps.subtitles[0];
      const ass = found.find(a => a.url === first.url);
      if (ass) void this.#applyAss(ass); else this.#applyVtt(first.lang);
    }
  }

  // The video element drops track modes when it reloads; put the chosen one back.
  ensure() {
    if (!this.classified || !aps.activeSubtitle || this.assRenderer || this.#assPending) return;
    const tt = this.#assVtt?.track.track;
    if (tt) { tt.mode = "hidden"; this.renderCues(); return; }
    const ass = this.assSubs.find(a => a.lang === aps.activeSubtitle);
    if (ass) { void this.#applyAss(ass); return; }
    if (this.#hasTrack(aps.activeSubtitle)) this.#applyVtt(aps.activeSubtitle);
  }

  selectVtt(key: string | null) {
    this.#remember(key);
    this.#applyVtt(key);
  }

  async selectAss(a: AssSub) {
    this.#remember(a.lang);
    await this.#applyAss(a);
  }

  selectManifest(track: ManifestTrack) {
    this.#remember(track.dashIndex != null ? track.label : track.key);
    this.dispose();
    if (track.dashIndex != null) this.#applyDashText(track.dashIndex);
    else this.#applyVtt(track.key);
    aps.activeSubtitle = track.key;
  }

  dispose() {
    this.#assGen++;
    this.#assPending = false;
    this.assRenderer?.destroy();
    this.assRenderer = null;
    if (this.#assVtt) {
      try { this.#assVtt.track.remove(); URL.revokeObjectURL(this.#assVtt.url); } catch { }
      this.#assVtt = null;
    }
    this.text = "";
  }

  reset() {
    this.dispose();
    this.manifestTracks = [];
  }

  #remember(lang: string | null) {
    this.#choiceMade = true;
    updateSettings(lang == null
      ? { autoEnableSubtitles: false }
      : { autoEnableSubtitles: true, preferredSubtitleLang: lang });
  }

  #hasTrack(key: string): boolean {
    const tt = this.#player.video()?.textTracks;
    if (!tt) return false;
    for (let i = 0; i < tt.length; i++) if (tt[i].language === key || tt[i].label === key) return true;
    return false;
  }

  #applyDashText(index: number) {
    const tt = this.#player.video()?.textTracks;
    if (tt) for (let i = 0; i < tt.length; i++) {
      if (aps.subtitles.some(s => s.lang === (tt[i].language || tt[i].label))) tt[i].mode = "disabled";
    }
    const dash = this.#player.dash();
    try {
      dash?.enableText?.(true);
      dash?.setTextTrack(index);
    } catch { }
  }

  #applyVtt(key: string | null) {
    this.dispose();
    try { this.#player.dash()?.setTextTrack(-1); } catch { }
    const tt = this.#player.video()?.textTracks;
    if (tt) {
      for (let i = 0; i < tt.length; i++) {
        const track = tt[i];
        const on = key != null && (track.language === key || track.label === key);
        track.mode = on ? "hidden" : "disabled";
        if (on) { track.removeEventListener("cuechange", this.renderCues); track.addEventListener("cuechange", this.renderCues); }
      }
    }
    aps.activeSubtitle = key;
    this.renderCues();
  }

  async #applyAss(a: AssSub) {
    this.dispose();
    this.#applyVtt(null);
    if (!this.#player.video()) return;
    aps.activeSubtitle = a.lang;
    const gen = this.#assGen;
    this.#assPending = true;
    try {
      await this.#mountAss(a, gen);
    } finally {
      if (gen === this.#assGen) this.#assPending = false;
    }
  }

  // A VTT copy shows at once; JASSUB replaces it when its worker is ready, and if it never is the copy stays.
  async #mountAss(a: AssSub, gen: number) {
    try {
      const { assToVtt } = await import("#lib/components/media/anime/lib/assToVtt.ts");
      const video = this.#player.video();
      if (gen !== this.#assGen || !video) return;
      const vtt = assToVtt(a.content);
      if (vtt.includes("-->")) {
        const url = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
        const track = document.createElement("track");
        track.kind = "subtitles";
        track.label = a.lang;
        track.srclang = bcp47(a.lang);
        track.default = true;
        track.src = url;
        video.appendChild(track);
        this.#assVtt = { track, url };
        let shown = false;
        const show = () => {
          if (!track.track) return;
          track.track.mode = "hidden";
          this.renderCues();
          shown = true;
        };
        track.addEventListener("load", show);
        track.track?.addEventListener("cuechange", this.renderCues);
        track.addEventListener("cuechange", this.renderCues);
        queueMicrotask(show);
        [120, 300, 700, 1500, 3000].forEach((ms) => setTimeout(() => { if (!shown) show(); }, ms));
      }
    } catch { }

    try {
      const { mountAss } = await import("#lib/components/media/anime/lib/assSubs.ts");
      const video = this.#player.video();
      if (gen !== this.#assGen || !video) return;
      this.assRenderer?.destroy();
      const renderer = mountAss(video, a.content);
      this.assRenderer = renderer;
      renderer.ready
        .then(() => {
          if (gen === this.#assGen && this.#assVtt?.track.track) this.#assVtt.track.track.mode = "disabled";
        })
        .catch(() => {});
    } catch { }
  }
}

function isPreferred(lang: string): boolean {
  const pref = (settingsState.settings.preferredSubtitleLang ?? "").trim();
  return !!pref && (lang.toLowerCase() === pref.toLowerCase() || bcp47(lang) === bcp47(pref));
}
