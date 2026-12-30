// Empty when the name has no letters or digits; never match on an empty key.
export function normalizeTitle(title: string): string {
  return norm(title.replace(/\((official|web comic|webtoon|manhwa|manhua)\)/gi, "")).replace(/^(the|a|an) /, "");
}

// Folds text for comparing: case, width and punctuation don't count, in any script.
function norm(s: string): string {
  return s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
}

const SPACELESS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

// Chinese and Japanese don't separate words, so their runs count as overlapping character pairs.
function titleWords(s: string): Set<string> {
  const out = new Set<string>();
  for (const w of norm(s).split(" ")) {
    if (!w) continue;
    if (w.length > 1 && SPACELESS.test(w)) for (let i = 0; i < w.length - 1; i++) out.add(w.slice(i, i + 2));
    else out.add(w);
  }
  return out;
}

// Share of words the two titles have in common, from 0 to 1.
export function titleSimilarity(a: string, b: string): number {
  const wa = titleWords(a), wb = titleWords(b);
  if (!wa.size || !wb.size) return 0;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  return shared / (wa.size + wb.size - shared);
}

function descFingerprint(desc: string | null | undefined): string | null {
  if (!desc) return null;
  const n = norm(desc);
  return n.length >= 60 ? n.slice(0, 200) : null;
}

function authorFingerprint(author?: string | null, artist?: string | null): string | null {
  const parts = [author, artist].filter(Boolean).map(s => norm(s!));
  return parts.length ? parts.sort().join("|") : null;
}

export function dedupeMangaByTitle<T extends {
  id:             string;
  title:          string;
  description?:   string | null;
  author?:        string | null;
  artist?:        string | null;
  inLibrary?:     boolean;
  downloadCount?: number;
}>(items: T[], links: Record<string, string[]> = {}): T[] {
  const byTitle      = new Map<string, number>();
  const byDesc       = new Map<string, number>();
  const byAuthorDesc = new Map<string, number>();
  const byId         = new Map<string, number>();
  const out: T[]     = [];

  for (const m of items) {
    const tk = normalizeTitle(m.title);
    const dk = descFingerprint(m.description);
    const ak = (dk && m.author) ? `${authorFingerprint(m.author, m.artist)}||${dk}` : null;

    const linkedIds   = links[m.id] ?? [];
    const linkedIdx   = linkedIds.map(lid => byId.get(lid)).find(i => i !== undefined);
    const existingIdx =
      linkedIdx ??
      (tk ? byTitle.get(tk) : undefined) ??
      (dk ? byDesc.get(dk)       : undefined) ??
      (ak ? byAuthorDesc.get(ak) : undefined);

    if (existingIdx !== undefined) {
      const existing = out[existingIdx];
      const mBetter  =
        (m.inLibrary && !existing.inLibrary) ||
        (!existing.inLibrary && (m.downloadCount ?? 0) > (existing.downloadCount ?? 0));

      if (mBetter) {
        out[existingIdx] = m;
        if (tk) byTitle.set(tk, existingIdx);
        byId.set(m.id, existingIdx);
        if (dk) byDesc.set(dk, existingIdx);
        if (ak) byAuthorDesc.set(ak, existingIdx);
      }
      continue;
    }

    const idx = out.length;
    out.push(m);
    if (tk) byTitle.set(tk, idx);
    byId.set(m.id, idx);
    if (dk) byDesc.set(dk, idx);
    if (ak) byAuthorDesc.set(ak, idx);
  }

  return out;
}

export function dedupeMangaById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const m of items) {
    if (!seen.has(m.id)) { seen.add(m.id); out.push(m); }
  }
  return out;
}
// Remembers listed titles by id and by name, so paging skips one already shown, even from another source.
export class SeenTitles {
  #ids    = new Set<string>();
  #titles = new Set<string>();

  // True the first time a title is offered.
  add(m: { id: string; title: string }): boolean {
    const key = normalizeTitle(m.title);
    if (this.#ids.has(m.id) || (key && this.#titles.has(key))) return false;
    this.#ids.add(m.id);
    if (key) this.#titles.add(key);
    return true;
  }

  clear() {
    this.#ids.clear();
    this.#titles.clear();
  }
}
