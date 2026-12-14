import DOMPurify from "dompurify";

const ALLOWED_TAGS = [
  "p", "br", "hr", "em", "i", "strong", "b", "u", "s",
  "blockquote", "h1", "h2", "h3", "h4", "h5", "h6",
  "ul", "ol", "li", "div", "span",
];

// Plugin HTML: keeps text formatting and drops everything else, including the text of scripts and styles.
export function sanitizeNovelHtml(html: string): string {
  return DOMPurify.sanitize(html, { ALLOWED_TAGS, ALLOWED_ATTR: [] });
}
