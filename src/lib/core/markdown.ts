import DOMPurify from "dompurify";
import { marked } from "marked";
import { platformService } from "#lib/platform-service/index.ts";

// Sources and AniList write descriptions in markdown, sometimes with a little HTML. It comes from
// the network, so only text formatting survives: no images, styles or scripts.
const ALLOWED_TAGS = [
  "p", "br", "hr", "strong", "b", "em", "i", "u", "s", "del", "a",
  "ul", "ol", "li", "blockquote", "code", "pre", "h1", "h2", "h3", "h4", "h5", "h6",
];

export function renderMarkdown(text: string): string {
  const html = marked.parse(text, { async: false, breaks: true, gfm: true });
  return DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR: ["href"], ALLOWED_URI_REGEXP: /^(?:https?|mailto):/i });
}

// Opens links in rendered markdown in the browser, as following one would navigate Moku away.
export function externalLinks(node: HTMLElement) {
  function onclick(e: MouseEvent) {
    const link = (e.target as Element).closest("a[href]");
    if (!(link instanceof HTMLAnchorElement)) return;
    e.preventDefault();
    e.stopPropagation();
    void platformService.openExternal(link.href);
  }
  node.addEventListener("click", onclick);
  return { destroy: () => node.removeEventListener("click", onclick) };
}
