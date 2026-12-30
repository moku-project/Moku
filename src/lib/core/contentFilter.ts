import type { Settings } from "#lib/types/index.ts";

const MODERATE_TAGS: string[] = [
  "adult", "mature", "hentai", "ecchi", "erotic", "pornograph",
  "18+", "smut", "explicit", "sexual violence",
];

const STRICT_TAGS: string[] = [...MODERATE_TAGS, "gore", "guro", "graphic violence", "torture", "body horror"];

export type ContentFilterSettings = Pick<
  Settings,
  "contentLevel" | "sourceOverridesEnabled" | "nsfwAllowedSourceIds" | "nsfwBlockedSourceIds"
>;

function blockedTagsForSettings(settings: ContentFilterSettings): string[] {
  if (settings.contentLevel === "strict")   return STRICT_TAGS;
  if (settings.contentLevel === "moderate") return MODERATE_TAGS;
  return [];
}

function genreMatchesBlocklist(genre: readonly string[], blockedTags: string[]): boolean {
  if (!blockedTags.length) return false;
  return genre.some(g => {
    const norm = g.toLowerCase().trim();
    return blockedTags.some(tag => {
      const idx = norm.indexOf(tag);
      if (idx === -1) return false;
      const before = idx === 0 || /\W/.test(norm[idx - 1]);
      const after  = idx + tag.length === norm.length || /\W/.test(norm[idx + tag.length]);
      return before && after;
    });
  });
}

type NsfwSource = { id: string; isNsfw?: boolean | null };

export function shouldHideSource(source: NsfwSource, settings: ContentFilterSettings): boolean {
  if (settings.contentLevel === "unrestricted") return false;
  const overrides = settings.sourceOverridesEnabled;
  if (overrides && settings.nsfwBlockedSourceIds?.includes(source.id)) return true;
  // Sources flag themselves NSFW when any title they carry could be, so below strict their titles are judged by their own tags.
  if (settings.contentLevel !== "strict") return false;
  return !!source.isNsfw && !(overrides && settings.nsfwAllowedSourceIds?.includes(source.id));
}

export function shouldHideNsfw(
  manga: { genre?: readonly string[] | null; source?: NsfwSource | null },
  settings: ContentFilterSettings,
): boolean {
  if (settings.contentLevel === "unrestricted") return false;
  if (manga.source && shouldHideSource(manga.source, settings)) return true;
  return genreMatchesBlocklist(manga.genre ?? [], blockedTagsForSettings(settings));
}
