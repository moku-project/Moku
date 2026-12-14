import DOMPurify from "dompurify";
import { marked } from "marked";
import { platformService } from "#lib/platform-service/index.ts";

// Untrusted network input: only text formatting survives.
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
