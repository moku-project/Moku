import * as mammoth from "mammoth";
import { tsunagu } from "#lib/server-adapters/tsunagu/index.ts";
import { serverFetch } from "#lib/core/net/serverFetch.ts";

export async function renderDocxChapter(mediaId: string, chapterId: string): Promise<string> {
  const res = await serverFetch(tsunagu.contentUrl(mediaId, chapterId, "docx"));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const arrayBuffer = await res.arrayBuffer();
  const { value } = await mammoth.convertToHtml({ arrayBuffer });
  return value;
}
