import { marked } from 'marked';
import DOMPurify from 'dompurify';

const FORBIDDEN_CONTAINER_BLOCK_RE =
  /<\s*(script|style|iframe|object|embed|svg|math|form|template|textarea|select|noscript)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi;
const FORBIDDEN_VOID_OR_UNCLOSED_TAG_RE =
  /<\s*\/?\s*(script|style|iframe|object|embed|svg|math|form|input|button|meta|link|base|frame|frameset|applet)\b[^>]*>/gi;

const SAFE_PROTOCOL_RE = /^(?:https?:|mailto:|tel:|#|\/(?!\/))/i;

const ALLOWED_TAGS = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'br',
  'hr',
  'strong',
  'b',
  'em',
  'i',
  'del',
  's',
  'blockquote',
  'ul',
  'ol',
  'li',
  'code',
  'pre',
  'a',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'input',
]);

function isSafeHref(rawHref: string): boolean {
  // Decode numeric entities and strip whitespace/control chars before protocol inspection
  const cleaned = rawHref
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0020]+/g, '')
    .trim();

  if (!cleaned) return false;
  return SAFE_PROTOCOL_RE.test(cleaned);
}

function escapeHtmlAttr(val: string): string {
  return val
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Defense-in-depth HTML tag allowlist sanitizer for SSR / Node environments where DOMPurify has no window DOM.
 */
function sanitizeHtmlFallback(html: string): string {
  let out = html
    .replace(FORBIDDEN_CONTAINER_BLOCK_RE, '')
    .replace(FORBIDDEN_VOID_OR_UNCLOSED_TAG_RE, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  out = out.replace(/<\/?([a-zA-Z0-9-]+)([^>]*)>/g, (full, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    const isClosing = full.startsWith('</');

    // Strip checkbox inputs outside pure GFM disabled task lists
    if (tag === 'input') {
      if (/\btype\s*=\s*["']?checkbox["']?/i.test(rawAttrs)) {
        const isChecked = /\bchecked\b/i.test(rawAttrs);
        return `<input type="checkbox"${isChecked ? ' checked' : ''} disabled />`;
      }
      return '';
    }

    if (!ALLOWED_TAGS.has(tag)) {
      return '';
    }

    if (isClosing) {
      return `</${tag}>`;
    }

    if (tag === 'a') {
      const hrefMatch =
        rawAttrs.match(/\bhref\s*=\s*"([^"]*)"/i) ||
        rawAttrs.match(/\bhref\s*=\s*'([^']*)'/i) ||
        rawAttrs.match(/\bhref\s*=\s*([^\s>]+)/i);
      const rawHref = hrefMatch?.[1] || '';
      if (rawHref && isSafeHref(rawHref)) {
        return `<a href="${escapeHtmlAttr(rawHref)}" rel="noopener noreferrer" target="_blank">`;
      }
      return '<a>';
    }

    if (tag === 'code') {
      const classMatch = rawAttrs.match(/\bclass\s*=\s*["'](language-[a-zA-Z0-9_-]+)["']/i);
      if (classMatch?.[1]) {
        return `<code class="${classMatch[1]}">`;
      }
    }

    return `<${tag}>`;
  });

  return out;
}

/**
 * Converts Markdown into strictly sanitized HTML safe for dangerouslySetInnerHTML rendering.
 * Protects against XSS (script, iframe, svg, on* event handlers, javascript:/data: URIs).
 */
export function renderSafeMarkdown(markdownInput: string): string {
  const rawHtml = marked.parse(markdownInput || '', {
    async: false,
    gfm: true,
    breaks: true,
  }) as string;

  const fallbackCleaned = sanitizeHtmlFallback(rawHtml);

  if (typeof window !== 'undefined' && typeof DOMPurify?.sanitize === 'function') {
    const purified = DOMPurify.sanitize(fallbackCleaned, {
      ALLOWED_TAGS: Array.from(ALLOWED_TAGS),
      ALLOWED_ATTR: ['href', 'rel', 'target', 'class', 'type', 'checked', 'disabled'],
      FORBID_TAGS: [
        'script',
        'style',
        'iframe',
        'object',
        'embed',
        'svg',
        'math',
        'form',
        'button',
        'textarea',
        'select',
        'meta',
        'link',
        'base',
        'img',
      ],
      FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'style', 'srcdoc'],
      ALLOW_UNKNOWN_PROTOCOLS: false,
      ALLOWED_URI_REGEXP: SAFE_PROTOCOL_RE,
    });
    return sanitizeHtmlFallback(purified);
  }

  return fallbackCleaned;
}
