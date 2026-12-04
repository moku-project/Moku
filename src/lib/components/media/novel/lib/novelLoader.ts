import { pageServerUrl } from "#lib/core/cache/pageCache.ts";
import { serverFetch } from "#lib/core/net/serverFetch.ts";

export interface NovelChapterContent {
  text?: string;
  format?: "html" | "text";
  unsupported?: boolean;
}

/**
 * The chapter's text. Resolves { unsupported } only when the server says it has no text for this chapter;
 * a network or server failure rejects, so the reader can show what went wrong and offer a retry.
 */
export async function getChapterText(mediaId: string, chapterId: string): Promise<NovelChapterContent> {
  const base = pageServerUrl();
  const res = await serverFetch(`${base}/content/${encodeURIComponent(mediaId)}/${encodeURIComponent(chapterId)}/text`);
  if (res.status === 404 || res.status === 400 || res.status === 501) return { unsupported: true };
  if (!res.ok) {
    const msg = (await res.text().catch(() => "")).trim().slice(0, 200);
    throw new Error(msg || `HTTP ${res.status}`);
  }

  const ct = (res.headers.get("content-type") ?? "").toLowerCase();
  if (ct.includes("application/json")) {
    const j = await res.json();
    if (j?.docxSource) {
      const { renderDocxChapter } = await import("#lib/core/cache/docxRender.ts");
      return { text: await renderDocxChapter(mediaId, chapterId), format: "html" };
    }
    const t = typeof j?.text === "string" ? j.text : "";
    return { text: t, format: /<[a-z][\s\S]*>/i.test(t) ? "html" : "text" };
  }
  const body = await res.text();
  const format: "html" | "text" =
    ct.includes("text/html") || /<\/?(p|div|br|em|strong|h[1-6]|blockquote)\b/i.test(body) ? "html" : "text";
  return { text: body, format };
}
