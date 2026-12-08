import { marked } from "marked";

/** URL schemes considered safe for href attributes. */
const SAFE_URL_SCHEMES = new Set(["http:", "https:", "mailto:"]);

/** HTML elements considered safe to render from user-supplied markdown descriptions. */
const ALLOWED = new Set([
  "P", "BR", "HR", "EM", "I", "STRONG", "B", "U", "S",
  "BLOCKQUOTE", "H1", "H2", "H3", "H4", "H5", "H6",
  "UL", "OL", "LI", "A", "CODE", "PRE",
]);

/** Attributes allowed on specific elements. */
const ALLOWED_ATTRS: Record<string, string[]> = {
  A: ["href", "title"],
};

/**
 * Converts markdown to sanitized HTML safe for innerHTML rendering.
 * Returns the original text when DOMParser is unavailable (non-browser environments).
 */
export function renderMarkdown(md: string | null | undefined): string {
  if (!md) return "";
  if (typeof DOMParser === "undefined") return md;

  const html = marked.parse(md) as string;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const body = doc.body;
  const frag = doc.createElement("div");
  clean(body, frag, doc);
  return frag.innerHTML;
}

function clean(node: Node, out: Node, doc: Document): void {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      out.appendChild(doc.createTextNode(child.textContent ?? ""));
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;

    const el = child as Element;
    if (!ALLOWED.has(el.tagName)) {
      clean(el, out, doc);
      continue;
    }

    const fresh = doc.createElement(el.tagName.toLowerCase());
    for (const attr of Array.from(el.attributes)) {
      const allowed = ALLOWED_ATTRS[el.tagName];
      if (allowed && allowed.includes(attr.name)) {
        let value = attr.value;
        if (attr.name === "href" && !isSafeUrl(value)) continue;
        fresh.setAttribute(attr.name, value);
      }
    }
    clean(el, fresh, doc);
    out.appendChild(fresh);
  }
}

function isSafeUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return SAFE_URL_SCHEMES.has(u.protocol);
  } catch {
    return false;
  }
}
