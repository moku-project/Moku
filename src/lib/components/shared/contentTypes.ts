import { ImageSquare, BookOpenText, FilmSlate, SquaresFour } from "phosphor-svelte";
import type { Icon } from "#lib/types/index.ts";
import type { ContentType } from "#lib/server-adapters/types.ts";
import type { ContentTypeFilter } from "#lib/types/settings.ts";
import type { MessageKey } from "#lib/i18n/index.svelte.ts";

export const CONTENT_TYPES: { id: ContentType; label: MessageKey; icon: Icon }[] = [
  { id: "MANGA", label: "nav.contentManga",  icon: ImageSquare  },
  { id: "NOVEL", label: "nav.contentNovels", icon: BookOpenText },
  { id: "ANIME", label: "nav.contentAnime",  icon: FilmSlate    },
];

export const CONTENT_FILTERS: { id: ContentTypeFilter; label: MessageKey; icon: Icon }[] = [
  { id: "all", label: "nav.contentAll", icon: SquaresFour },
  ...CONTENT_TYPES,
];

export function contentTypeIcon(type: string | null | undefined): Icon {
  return (CONTENT_TYPES.find(c => c.id === type) ?? CONTENT_TYPES[0]).icon;
}

export function contentTypeLabel(type: string | null | undefined): MessageKey {
  return (CONTENT_TYPES.find(c => c.id === type) ?? CONTENT_TYPES[0]).label;
}
