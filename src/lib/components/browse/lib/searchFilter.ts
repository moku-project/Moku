import type { Manga } from "#lib/types/index.ts";
import type { ContentType, SearchResult, StoredTitle, Extension, FilterNode, FilterInput } from "#lib/server-adapters/types.ts";
import type { Source } from "#lib/types/index.ts";
import type { ContentTypeFilter } from "#lib/types/settings.ts";
import { canonicalLang } from "#lib/core/lang.ts";
import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
import { t } from "#lib/i18n/index.svelte.ts";

export const INITIAL_PAGES = 3;
export const MAX_SOURCES   = 12;

// The type to ask the server for, or every type.
export function typeOf(filter: ContentTypeFilter): ContentType | undefined {
  return filter === "all" ? undefined : filter;
}

export function parseTags(f: string): string[] {
  return f.split("+").map((x) => x.trim()).filter(Boolean);
}

export function tagsLabel(tags: string[]): string {
  if (tags.length === 1) return tags[0];
  return t("browse.genre.tagList", { list: tags.slice(0, -1).join(", "), last: tags[tags.length - 1] });
}

export function matchesAllTags(m: { genre?: string[] }, tags: string[]): boolean {
  const g = (m.genre ?? []).map((x) => x.toLowerCase());
  return tags.every((tag) => g.includes(tag.toLowerCase()));
}

export type TagMode = "AND" | "OR";

export const COMMON_GENRES = [
  "Action", "Adventure", "Comedy", "Drama", "Fantasy", "Romance",
  "Sci-Fi", "Slice of Life", "Horror", "Mystery", "Thriller", "Sports",
  "Supernatural", "Mecha", "Historical", "Psychological", "School Life",
  "Shounen", "Seinen", "Josei", "Shoujo", "Isekai", "Martial Arts",
  "Magic", "Music", "Cooking", "Medical", "Military", "Harem", "Ecchi",
] as const;

export function matchesTagMode(m: { genre?: string[] }, tags: string[], mode: TagMode): boolean {
  if (tags.length === 0) return true;
  const g = (m.genre ?? []).map((x) => x.toLowerCase());
  if (g.length === 0) return false;
  const hit = (tag: string) => g.some((x) => x.includes(tag.toLowerCase()));
  return mode === "AND" ? tags.every(hit) : tags.some(hit);
}

export function matchesStatus(m: { status?: string | null }, statuses: string[]): boolean {
  if (statuses.length === 0) return true;
  return !!m.status && statuses.includes(m.status);
}

export function buildGenreFilterInputs(
  nodes: FilterNode[],
  genres: string[],
): { inputs: FilterInput[]; matched: number } {
  const want = new Set(genres.map((g) => g.toLowerCase()));
  let matched = 0;
  const walk = (list: FilterNode[]): FilterInput[] => {
    const out: FilterInput[] = [];
    for (const n of list) {
      if (n.__typename === "GroupFilter") {
        const kids = walk(n.children);
        if (kids.length) out.push({ name: n.name, group: { children: kids } });
      } else if (n.__typename === "TriStateFilter" && want.has(n.name.toLowerCase())) {
        out.push({ name: n.name, tristate: { state: 1 } });
        matched++;
      } else if (n.__typename === "CheckBoxFilter" && want.has(n.name.toLowerCase())) {
        out.push({ name: n.name, checkbox: { state: true } });
        matched++;
      }
    }
    return out;
  };
  return { inputs: walk(nodes), matched };
}

export function toBrowseManga(
  r: SearchResult,
  extensionId: string,
  sourceId?: string,
  contentType?: "MANGA" | "NOVEL" | "ANIME",
): Manga {
  return {
    id:             r.id,
    title:          r.title,
    thumbnailUrl:   r.thumbnailUrl || r.metadata?.coverUrl || "",
    inLibrary:      r.inLibrary,
    status:         r.status ?? undefined,
    genre:          r.genres,
    contentType,
    sourceId:       sourceId ?? extensionId,
    sourceEntryId:  r.externalId,
    extensionId,
    metadata:       r.metadata?.coverUrl ? { coverUrl: r.metadata.coverUrl } : undefined,
  };
}

export function storedToManga(s: StoredTitle): Manga {
  return { ...toBrowseManga(s, s.extensionId ?? "", undefined, s.contentType), source: s.source };
}

// Each searcher keeps the filter lists it loaded; a list that fails to load isn't kept, so the next search asks again.
export function genreSourceSearch() {
  const filters = new Map<string, FilterNode[]>();
  return async (src: Source, genres: string[], page: number, signal?: AbortSignal): Promise<{ items: Manga[]; hasNextPage: boolean }> => {
    let nodes = filters.get(src.id);
    if (!nodes) {
      nodes = await tsunagu.filterOptions(src.id);
      filters.set(src.id, nodes);
    }
    const built = buildGenreFilterInputs(nodes, genres);
    // Without filters for these genres, a text search would bring back titles that don't have them.
    if (built.matched === 0) return { items: [], hasNextPage: false };
    const r = await tsunagu.search(src.id, "", page, built.inputs, signal);
    return { items: r.results.map((x) => toBrowseManga(x, src.id, undefined, src.contentType)), hasNextPage: r.hasNextPage };
  };
}

export function coverFirst<T extends { thumbnailUrl?: string | null; metadata?: { coverUrl?: string | null } | null }>(list: T[]): T[] {
  const has = (m: T) => !!(m.thumbnailUrl || m.metadata?.coverUrl);
  return [...list].sort((a, b) => (has(a) ? 0 : 1) - (has(b) ? 0 : 1));
}

export function toSource(e: Extension): Source {
  return {
    id:             e.id,
    name:           e.name,
    lang:           canonicalLang(e.lang),
    displayName:    e.displayName,
    iconUrl:        e.iconUrl ?? "",
    isNsfw:         e.isNsfw,
    isConfigurable: false,

    supportsLatest: e.supportsLatest,
    contentType:    e.contentType,
    extension: { packageName: e.packageName },
  };
}
