import DOMPurify from "dompurify";

const ALLOWED_TAGS = [
  "p", "br", "hr", "em", "i", "strong", "b", "u", "s",
  "blockquote", "h1", "h2", "h3", "h4", "h5", "h6",
  "ul", "ol", "li", "div", "span",
];

// Chapter HTML comes from plugins: keep the text formatting, drop everything else, and drop the
// text inside scripts and styles rather than showing it.
export function sanitizeNovelHtml(html: string): string {
  return DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR: [] });
}
