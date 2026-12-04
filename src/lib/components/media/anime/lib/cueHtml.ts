// Subtitle cue text comes from extensions, so it is never trusted as markup. Only <i>, <b> and <u>
// survive, rebuilt without attributes; every other tag is dropped and all text is escaped.

const ENTITIES: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", lrm: "‎", rlm: "‏",
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Turns raw WebVTT cue text into HTML that is safe to insert: only i/b/u formatting and line breaks. */
export function cueTextToSafeHtml(raw: string): string {
  let out = "";
  for (const tok of raw.split(/(<[^<>]*>)/)) {
    if (!tok) continue;
    if (tok[0] === "<" && tok[tok.length - 1] === ">") {
      const m = /^<(\/?)([ibu])(?:[.\s][^>]*)?>$/i.exec(tok);
      if (m) out += `<${m[1]}${m[2].toLowerCase()}>`;
      continue;
    }
    out += escapeHtml(decodeEntities(tok));
  }
  return out.replace(/\r?\n/g, "<br>");
}
