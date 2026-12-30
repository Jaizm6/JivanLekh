import {
  type EditorColorId,
  parseSafeEditorColorId,
} from './editorColors';
import { looksLikeInlineMath } from '../components/blocks/blockHelpers';

type LatexRendererFn = (
  tex: string,
  displayMode: boolean
) => { html: string; error: string | null };

let cachedRenderLatexHtml: LatexRendererFn | null = null;
let latexLoaderPromise: Promise<void> | null = null;

function ensureLatexRendererLoaded(): void {
  if (cachedRenderLatexHtml || latexLoaderPromise) return;
  latexLoaderPromise = import('../components/blocks/LatexBlock')
    .then((mod) => {
      cachedRenderLatexHtml = mod.renderLatexHtml;
      if (typeof document !== 'undefined') {
        const pending = document.querySelectorAll<HTMLElement>(
          '.jl-inline-math[data-inline-math-pending="1"]'
        );
        pending.forEach((el) => {
          const tex = el.getAttribute('data-inline-math') || '';
          const rendered = mod.renderLatexHtml(tex, false);
          if (rendered.html) {
            el.innerHTML = rendered.html;
          }
          el.removeAttribute('data-inline-math-pending');
        });
      }
    })
    .catch(() => {
      latexLoaderPromise = null;
    });
}

export type InlineMarkKind =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'superscript'
  | 'subscript'
  | 'highlight'
  | 'code'
  | 'link';

const ZWSP = '\u200B';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function unescapeHtmlEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&gt;/g, '>')
    .replace(/&lt;/g, '<')
    .replace(/&amp;/g, '&');
}

function renderInlineMathChipHtml(rawTex: string): string {
  const cleanTex = (rawTex || '').trim();
  if (cachedRenderLatexHtml) {
    const rendered = cachedRenderLatexHtml(cleanTex, false);
    const inner = rendered.html || `<code>${escapeHtml(cleanTex)}</code>`;
    return `<span class="jl-inline-math" data-inline-math="${escapeHtml(cleanTex)}" contenteditable="false">${inner}</span>`;
  }
  ensureLatexRendererLoaded();
  return `<span class="jl-inline-math" data-inline-math="${escapeHtml(cleanTex)}" data-inline-math-pending="1" contenteditable="false"><code>${escapeHtml(cleanTex)}</code></span>`;
}

export function extractNoteLinkId(href: string | null | undefined): string | null {
  if (!href) return null;
  const m = /^note:\/\/([a-zA-Z0-9_-]+(?:#[^\s)]+)?)$/i.exec(href.trim());
  return m ? m[1] : null;
}

export function sanitizeHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^note:\/\/[a-zA-Z0-9_-]+(?:#[^\s)]+)?$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^attachment:[a-zA-Z0-9_-]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^https?:\/\/[^\s]+$/i.test(trimmed)) {
    // Reject bare scheme like "https://" with no host/path
    const afterScheme = trimmed.replace(/^https?:\/\//i, '');
    if (afterScheme.length > 0 && !afterScheme.startsWith('/')) {
      return trimmed;
    }
    return null;
  }
  if (/^(mailto:|tel:)[^\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function normalizeUserUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const direct = sanitizeHref(trimmed);
  if (direct) return direct;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return `mailto:${trimmed}`;
  }
  // Auto-prepend https:// for bare domains like "google.com", "www.example.com/docs", "localhost:3000"
  if (
    !/\s/.test(trimmed) &&
    !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) &&
    (/^localhost(?::\d+)?(\/|$)/i.test(trimmed) ||
      /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(?::\d+)?(\/[^\s]*)?$/.test(trimmed))
  ) {
    return `https://${trimmed}`;
  }
  return null;
}

export function isLikelyUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  if (sanitizeHref(trimmed)) return true;
  if (/^www\.[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(\/[^\s]*)?$/i.test(trimmed)) {
    return true;
  }
  return false;
}

export function parseSafeFontSize(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const m = /^\s*(\d{1,3})(?:\.\d+)?px\s*$/i.exec(raw);
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num) || num < 6 || num > 120) return null;
  return Math.round(num);
}

const INLINE_STRIP_FAST_RE = /[\u200B<*$~=`\[]/;
const INLINE_HTML_FAST_RE = /[\u200B<*$~=`\[\n&]/;

/**
 * Returns true when the string might contain inline formatting, HTML tags,
 * entities, links, math, zero-width spaces, or newlines requiring innerHTML.
 * When false, callers can safely assign textContent directly.
 */
export function mayContainInlineHtmlOrMarkup(input: string): boolean {
  return Boolean(input) && INLINE_HTML_FAST_RE.test(input);
}

/**
 * Strips inline formatting tags & markdown markers to get clean plain text
 * for slash commands, markdown shortcuts, TOC display, and word count.
 */
export function stripInlineFormatting(input: string): string {
  if (!input) return '';
  if (!INLINE_STRIP_FAST_RE.test(input)) return input;
  return input
    .replace(/\u200B/g, '')
    .replace(/[ \t]*<!--jl:lk_[a-z0-9]{10}-->/g, '')
    .replace(/<span\b[^>]*data-inline-math="([^"]*)"[^>]*>[\s\S]*?<\/span>/gi, '$1')
    .replace(/<\/?(?:span|u|strong|b|em|i|s|del|mark|code|a|sup|sub)(?:\s[^>]*)?>/gi, '')
    .replace(/(^|[^\\$])\$(?!\s)((?:[^$\n\\]|\\.)+?)(?<!\s)\$(?!\d)/g, (m, lead, expr) =>
      looksLikeInlineMath(expr) ? `${lead}${expr}` : m
    )
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/==([^=]+)==/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^)\s]+|mailto:[^)\s]+|tel:[^)\s]+|note:\/\/[a-zA-Z0-9_-]+)\)/gi,
      '$1'
    );
}

/**
 * Converts stored inline markdown + safe inline HTML
 * (e.g. <span style="font-size:22px">, <span data-jl-color="red">, <mark data-jl-bg="green">, <u>)
 * into strictly sanitized HTML safe for rendering inside RichTextBlock.
 */
export function markdownInlineToSafeHtml(raw: string): string {
  if (!raw) return '';
  if (!INLINE_HTML_FAST_RE.test(raw)) return raw;

  const tokens: string[] = [];
  const stash = (html: string): string => {
    const idx = tokens.length;
    tokens.push(html);
    return `\uE000T${idx}\uE001`;
  };

  const sanitizeTree = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent || '').replace(/\u200B/g, '');
      return escapeHtml(text);
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const inner = Array.from(el.childNodes).map(sanitizeTree).join('');

    if (tag === 'br') return '<br>';
    if (tag === 'strong' || tag === 'b') {
      const cleanInner = inner.replace(/<\/?strong>/gi, '');
      return cleanInner ? `<strong>${cleanInner}</strong>` : '';
    }
    if (tag === 'em' || tag === 'i') {
      const cleanInner = inner.replace(/<\/?em>/gi, '');
      return cleanInner ? `<em>${cleanInner}</em>` : '';
    }
    if (tag === 'u') {
      const cleanInner = inner.replace(/<\/?u>/gi, '');
      return cleanInner ? `<u>${cleanInner}</u>` : '';
    }
    if (tag === 's' || tag === 'strike' || tag === 'del') {
      const cleanInner = inner.replace(/<\/?s>/gi, '');
      return cleanInner ? `<s>${cleanInner}</s>` : '';
    }
    if (tag === 'sup') {
      const cleanInner = inner.replace(/<\/?sup>/gi, '');
      return cleanInner ? `<sup>${cleanInner}</sup>` : '';
    }
    if (tag === 'sub') {
      const cleanInner = inner.replace(/<\/?sub>/gi, '');
      return cleanInner ? `<sub>${cleanInner}</sub>` : '';
    }
    if (tag === 'mark') {
      if (!inner) return '';
      const bg = parseSafeEditorColorId(el.getAttribute('data-jl-bg')) ?? 'yellow';
      return `<mark data-jl-bg="${bg}">${inner}</mark>`;
    }
    if (tag === 'code') {
      const cleanInner = inner.replace(/<\/?code>/gi, '');
      return cleanInner ? `<code>${cleanInner}</code>` : '';
    }
    if (tag === 'a') {
      const safeHref = sanitizeHref(el.getAttribute('href') || '');
      if (!safeHref) return inner;
      const noteLinkId = extractNoteLinkId(safeHref);
      if (noteLinkId) {
        return `<a href="${escapeHtml(safeHref)}" data-note-link="${escapeHtml(noteLinkId)}">${inner || 'Linked note'}</a>`;
      }
      if (/^attachment:[a-zA-Z0-9_-]+$/i.test(safeHref)) {
        const attId = safeHref.slice('attachment:'.length);
        return `<a href="${escapeHtml(safeHref)}" data-attachment-id="${escapeHtml(attId)}">${inner || 'Attachment'}</a>`;
      }
      return `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">${inner || escapeHtml(safeHref)}</a>`;
    }
    if (tag === 'span') {
      const mathTex = el.getAttribute('data-inline-math');
      if (mathTex !== null && mathTex.trim()) {
        return renderInlineMathChipHtml(mathTex);
      }
      if (!inner) return '';
      const fs =
        parseSafeFontSize(el.style.fontSize) ??
        parseSafeFontSize(el.getAttribute('data-jl-fs') ? `${el.getAttribute('data-jl-fs')}px` : null);
      const color = parseSafeEditorColorId(el.getAttribute('data-jl-color'));
      if (fs !== null || color !== null) {
        const attrs: string[] = [];
        if (color !== null) attrs.push(`data-jl-color="${color}"`);
        if (fs !== null) {
          attrs.push(`data-jl-fs="${fs}"`);
          attrs.push(`style="font-size:${fs}px"`);
        }
        return `<span ${attrs.join(' ')}>${inner}</span>`;
      }
      return inner;
    }

    return inner;
  };

  // Shield inline backtick code spans BEFORE DOM HTML parsing so literal tags like `<Site>` or `<br>` stay literal code text
  const rawWithCodeStashed = raw.replace(/`([^`\n]+)`/g, (_, code) =>
    stash(`<code>${escapeHtml(code)}</code>`)
  );

  let htmlWithTags: string;
  if (rawWithCodeStashed.includes('<') && typeof document !== 'undefined') {
    const template = document.createElement('template');
    const preSafe = rawWithCodeStashed.replace(
      /<(?!\/?(?:span|u|strong|b|em|i|s|strike|del|mark|code|a|sup|sub|br)(?:\s|>|\/))/gi,
      '&lt;'
    );
    template.innerHTML = preSafe;
    htmlWithTags = Array.from(template.content.childNodes).map(sanitizeTree).join('');
  } else {
    htmlWithTags = escapeHtml(rawWithCodeStashed);
  }

  // Shield existing sanitized tags (including full inline-math chips so their inner KaTeX markup isn't mutated)
  const shielded = htmlWithTags
    .replace(
      /<span class="jl-inline-math"[^>]*>[\s\S]*?<\/span>/g,
      (chip) => stash(chip)
    )
    .replace(/<[^>]+>/g, (tag) => stash(tag));

  let formatted = shielded
    .replace(
      /(^|[^\\$])\$(?!\s)((?:[^$\n\\]|\\.)+?)(?<!\s)\$(?!\d)/g,
      (full, lead, escapedExpr) => {
        const tex = unescapeHtmlEntities(escapedExpr);
        if (!looksLikeInlineMath(tex)) return full;
        return `${lead}${stash(renderInlineMathChipHtml(tex))}`;
      }
    )
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^)\s]+|mailto:[^)\s]+|tel:[^)\s]+|note:\/\/[a-zA-Z0-9_-]+(?:#[^)\s]+)?|attachment:[a-zA-Z0-9_-]+)\)/gi,
      (_, label, url) => {
        const safeHref = sanitizeHref(url);
        if (!safeHref) return label;
        const noteLinkId = extractNoteLinkId(safeHref);
        if (noteLinkId) {
          return stash(
            `<a href="${escapeHtml(safeHref)}" data-note-link="${escapeHtml(noteLinkId)}">${label}</a>`
          );
        }
        if (/^attachment:[a-zA-Z0-9_-]+$/i.test(safeHref)) {
          const attId = safeHref.slice('attachment:'.length);
          return stash(
            `<a href="${escapeHtml(safeHref)}" data-attachment-id="${escapeHtml(attId)}">${label}</a>`
          );
        }
        return stash(
          `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">${label}</a>`
        );
      }
    )
    .replace(/\*\*((?:[^\n*]|\*(?!\*))+?)\*\*/g, '<strong>$1</strong>')
    .replace(/==([^=\n]+)==/g, '<mark data-jl-bg="yellow">$1</mark>')
    .replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
    .replace(/(^|[^\w*])\*([^*\n]+)\*(?!\w)/g, '$1<em>$2</em>')
    .replace(/\n/g, '<br>');

  let guard = 0;
  while (formatted.includes('\uE000T') && guard < 5) {
    formatted = formatted.replace(/\uE000T(\d+)\uE001/g, (_, idx) => tokens[Number(idx)] ?? '');
    guard++;
  }

  return formatted;
}

/**
 * Serializes a RichTextBlock contentEditable DOM element back into clean,
 * portable stored text (Markdown + safe inline spans/marks).
 */
export function domElementToStoredInlineText(root: HTMLElement): string {
  const serializeNode = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || '').replace(/\u200B/g, '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'br') return '\n';

    if (tag === 'span' && el.hasAttribute('data-inline-math')) {
      const tex = (el.getAttribute('data-inline-math') || '').trim();
      return tex ? `$${tex}$` : '';
    }

    const inner = Array.from(el.childNodes).map(serializeNode).join('');
    if (!inner) return '';

    if (tag === 'strong' || tag === 'b') return `**${inner}**`;
    if (tag === 'em' || tag === 'i') return `*${inner}*`;
    if (tag === 'u') return `<u>${inner}</u>`;
    if (tag === 's' || tag === 'strike' || tag === 'del') return `~~${inner}~~`;
    if (tag === 'sup') return `<sup>${inner}</sup>`;
    if (tag === 'sub') return `<sub>${inner}</sub>`;
    if (tag === 'mark') {
      const bg = parseSafeEditorColorId(el.getAttribute('data-jl-bg'));
      if (!bg || bg === 'yellow') return `==${inner}==`;
      return `<mark data-jl-bg="${bg}">${inner}</mark>`;
    }
    if (tag === 'code') {
      const cleanInner = inner.replace(/`+/g, '');
      return cleanInner ? `\`${cleanInner}\`` : '';
    }
    if (tag === 'a') {
      const safeHref = sanitizeHref(el.getAttribute('href') || '');
      return safeHref ? `[${inner}](${safeHref})` : inner;
    }
    if (tag === 'span') {
      const fs =
        parseSafeFontSize(el.style.fontSize) ??
        parseSafeFontSize(el.getAttribute('data-jl-fs') ? `${el.getAttribute('data-jl-fs')}px` : null);
      const color = parseSafeEditorColorId(el.getAttribute('data-jl-color'));
      if (fs !== null && color !== null) {
        return `<span data-jl-color="${color}" style="font-size:${fs}px">${inner}</span>`;
      }
      if (color !== null) {
        return `<span data-jl-color="${color}">${inner}</span>`;
      }
      if (fs !== null) {
        return `<span style="font-size:${fs}px">${inner}</span>`;
      }
      return inner;
    }
    if (tag === 'div' || tag === 'p') {
      return `\n${inner}`;
    }
    return inner;
  };

  let out = Array.from(root.childNodes).map(serializeNode).join('');

  // Merge adjacent identical font-size spans
  out = out.replace(
    /<\/span><span style="font-size:(\d{1,3})px">/g,
    (match, _size, offset, full) => {
      const before = full.slice(0, offset);
      const lastOpen = before.lastIndexOf('<span style="font-size:');
      if (lastOpen >= 0) {
        const openMatch = /^<span style="font-size:(\d{1,3})px">/.exec(before.slice(lastOpen));
        if (openMatch && openMatch[1] === _size) {
          return '';
        }
      }
      return match;
    }
  );

  // Merge adjacent identical color spans
  out = out.replace(
    /<\/span><span data-jl-color="([a-z]+)">/g,
    (match, color, offset, full) => {
      const before = full.slice(0, offset);
      const lastOpen = before.lastIndexOf('<span data-jl-color="');
      if (lastOpen >= 0) {
        const openMatch = /^<span data-jl-color="([a-z]+)">/.exec(before.slice(lastOpen));
        if (openMatch && openMatch[1] === color) {
          return '';
        }
      }
      return match;
    }
  );

  // Merge adjacent identical colored marks
  out = out.replace(
    /<\/mark><mark data-jl-bg="([a-z]+)">/g,
    (match, bg, offset, full) => {
      const before = full.slice(0, offset);
      const lastOpen = before.lastIndexOf('<mark data-jl-bg="');
      if (lastOpen >= 0) {
        const openMatch = /^<mark data-jl-bg="([a-z]+)">/.exec(before.slice(lastOpen));
        if (openMatch && openMatch[1] === bg) {
          return '';
        }
      }
      return match;
    }
  );

  if (out.endsWith('\n') && root.lastChild?.nodeName === 'BR') {
    out = out.slice(0, -1);
  }
  return out;
}

function findClosestFontSizeSpan(node: Node | null, root: HTMLElement): HTMLSpanElement | null {
  let cur: Node | null = node;
  while (cur && cur !== root) {
    if (cur instanceof HTMLSpanElement) {
      const fs =
        parseSafeFontSize(cur.style.fontSize) ??
        parseSafeFontSize(cur.dataset.jlFs ? `${cur.dataset.jlFs}px` : null);
      if (fs !== null) return cur;
    }
    cur = cur.parentNode;
  }
  return null;
}

function findClosestColorSpan(node: Node | null, root: HTMLElement): HTMLSpanElement | null {
  let cur: Node | null = node;
  while (cur && cur !== root) {
    if (cur instanceof HTMLSpanElement) {
      if (parseSafeEditorColorId(cur.getAttribute('data-jl-color')) !== null) {
        return cur;
      }
    }
    cur = cur.parentNode;
  }
  return null;
}

function findClosestHighlightMark(node: Node | null, root: HTMLElement): HTMLElement | null {
  let cur: Node | null = node;
  while (cur && cur !== root) {
    if (cur instanceof HTMLElement && cur.tagName.toLowerCase() === 'mark') {
      return cur;
    }
    cur = cur.parentNode;
  }
  return null;
}

export function readSelectionFontSize(root: HTMLElement, fallbackPx: number): number {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return fallbackPx;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return fallbackPx;

  let probe: Node | null = resolveRangeInspectionNode(range, root);
  if (probe === root && range.startContainer.nodeType === Node.ELEMENT_NODE) {
    const containerEl = range.startContainer as HTMLElement;
    const candidate =
      (range.startOffset > 0 ? containerEl.childNodes[range.startOffset - 1] : null) ??
      containerEl.childNodes[range.startOffset] ??
      null;
    if (candidate) {
      let leaf: Node = candidate;
      while (leaf.lastChild) leaf = leaf.lastChild;
      probe = leaf;
    }
  }

  let span = findClosestFontSizeSpan(probe, root);
  if (!span && (root.textContent || '').replace(/\u200B/g, '') === '') {
    span = root.querySelector<HTMLSpanElement>('span[data-jl-fs]');
  }
  if (span) {
    const fs =
      parseSafeFontSize(span.style.fontSize) ??
      parseSafeFontSize(span.dataset.jlFs ? `${span.dataset.jlFs}px` : null);
    if (fs !== null) return fs;
  }

  const rootTypingFs = parseSafeFontSize(
    root.dataset.typingFs ? `${root.dataset.typingFs}px` : null
  );
  if (rootTypingFs !== null && (root.textContent || '').replace(/\u200B/g, '') === '') {
    return rootTypingFs;
  }

  // Measure the root block's base font size rather than relative em-scaled inline elements (code/sup/sub)
  const computed = parseFloat(window.getComputedStyle(root).fontSize);
  if (Number.isFinite(computed) && computed >= 6 && computed <= 120) {
    return Math.round(computed);
  }
  return fallbackPx;
}

/**
 * Reads active inline formatting marks (bold, italic, underline, strike, superscript, subscript, code, link)
 * at the current caret or selection inside `root` for toolbar active-state highlighting.
 */
export function readSelectionInlineMarks(
  root: HTMLElement
): Partial<Record<InlineMarkKind, boolean>> {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return {};
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return {};

  const probe = resolveRangeInspectionNode(range, root);
  const result: Partial<Record<InlineMarkKind, boolean>> = {};

  let cur: Node | null = probe;
  // Also handle element boundary caret right after an inline element when no trailing text exists
  if (
    range.collapsed &&
    range.startContainer.nodeType === Node.ELEMENT_NODE &&
    range.startOffset > 0
  ) {
    const prevChild = range.startContainer.childNodes[range.startOffset - 1];
    if (prevChild instanceof HTMLElement) {
      cur = prevChild;
    }
  }

  while (cur && cur !== root) {
    if (cur instanceof HTMLElement) {
      const tag = cur.tagName.toLowerCase();
      if (tag === 'strong' || tag === 'b') result.bold = true;
      else if (tag === 'em' || tag === 'i') result.italic = true;
      else if (tag === 'u') result.underline = true;
      else if (tag === 's' || tag === 'strike' || tag === 'del') result.strike = true;
      else if (tag === 'sup') result.superscript = true;
      else if (tag === 'sub') result.subscript = true;
      else if (tag === 'code') result.code = true;
      else if (tag === 'a') result.link = true;
      else if (tag === 'mark') result.highlight = true;
    }
    cur = cur.parentNode;
  }

  return result;
}

function resolveRangeInspectionNode(range: Range, root: HTMLElement): Node {
  if (!range.collapsed) {
    if (range.startContainer.nodeType === Node.ELEMENT_NODE) {
      const child = range.startContainer.childNodes[range.startOffset];
      if (child && root.contains(child)) {
        let deepest: Node = child;
        while (deepest.firstChild) deepest = deepest.firstChild;
        return deepest;
      }
    } else if (
      range.startContainer.nodeType === Node.TEXT_NODE &&
      range.startOffset >= (range.startContainer.textContent?.length ?? 0)
    ) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      walker.currentNode = range.startContainer;
      let next = walker.nextNode();
      while (next) {
        if ((next.textContent || '').replace(/\u200B/g, '').length > 0) {
          try {
            if (range.intersectsNode(next)) return next;
          } catch {
            // ignore
          }
          break;
        }
        next = walker.nextNode();
      }
    }
  }
  return range.startContainer;
}

/**
 * Reads active text color & highlight color at the current selection inside `root`.
 */
export function readSelectionInlineColors(root: HTMLElement): {
  textColor: EditorColorId | null;
  highlightColor: EditorColorId | null;
} {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) {
    return { textColor: null, highlightColor: null };
  }
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) {
    return { textColor: null, highlightColor: null };
  }

  const probe = resolveRangeInspectionNode(range, root);

  const colorSpan = findClosestColorSpan(probe, root);
  const textColor = colorSpan
    ? parseSafeEditorColorId(colorSpan.getAttribute('data-jl-color'))
    : null;

  const markEl = findClosestHighlightMark(probe, root);
  const highlightColor = markEl
    ? parseSafeEditorColorId(markEl.getAttribute('data-jl-bg')) ?? 'yellow'
    : null;

  return { textColor, highlightColor };
}

function unwrapElement(el: HTMLElement) {
  const parent = el.parentNode;
  if (!parent) return;
  while (el.firstChild) parent.insertBefore(el.firstChild, el);
  parent.removeChild(el);
}

function stripNestedFontSizes(container: DocumentFragment | HTMLElement) {
  const spans = Array.from(container.querySelectorAll('span'));
  for (const sp of spans) {
    sp.style.removeProperty('font-size');
    delete sp.dataset.jlFs;
    if (!sp.getAttribute('style')?.trim() && !sp.getAttribute('data-jl-color')) {
      unwrapElement(sp);
    }
  }
}

function stripNestedTextColors(container: DocumentFragment | HTMLElement) {
  const spans = Array.from(container.querySelectorAll('span[data-jl-color]'));
  for (const sp of spans) {
    sp.removeAttribute('data-jl-color');
    if (!sp.getAttribute('style')?.trim() && !sp.getAttribute('data-jl-fs')) {
      unwrapElement(sp as HTMLElement);
    }
  }
}

function stripNestedMarks(container: DocumentFragment | HTMLElement) {
  const marks = Array.from(container.querySelectorAll('mark'));
  for (const m of marks) {
    unwrapElement(m as HTMLElement);
  }
}

function cleanupEmptyInlineNodes(root: HTMLElement, keepNode?: HTMLElement | null) {
  const nodes = Array.from(
    root.querySelectorAll('span, mark, code, strong, em, u, s, sup, sub')
  );
  for (const el of nodes) {
    if (el === keepNode || (keepNode && el.contains(keepNode))) continue;
    const text = (el.textContent || '').replace(/\u200B/g, '');
    if (text === '' && !el.querySelector('br')) {
      el.remove();
    }
  }
}

function resolveRangeInRoot(
  root: HTMLElement,
  savedRange?: Range | null
): Range | null {
  const sel = window.getSelection();
  if (!sel) return null;

  if (sel.rangeCount > 0) {
    const current = sel.getRangeAt(0);
    if (root.contains(current.commonAncestorContainer)) {
      return current.cloneRange();
    }
  }
  if (savedRange && root.contains(savedRange.commonAncestorContainer)) {
    return savedRange.cloneRange();
  }
  const fallback = document.createRange();
  fallback.selectNodeContents(root);
  fallback.collapse(false);
  return fallback;
}

/**
 * Applies `sizePx` ONLY to the currently selected text inside `root`,
 * OR prepares a live typing span at the exact caret position.
 */
export function applyFontSizeAtSelection(
  root: HTMLElement,
  sizePx: number,
  savedRange?: Range | null
): boolean {
  const clamped = Math.min(120, Math.max(6, Math.round(sizePx)));
  const sel = window.getSelection();
  if (!sel) return false;

  const range = resolveRangeInRoot(root, savedRange);
  if (!range) return false;

  root.focus();

  if (!range.collapsed) {
    const enclosingSpan = findClosestFontSizeSpan(range.commonAncestorContainer, root);
    if (
      enclosingSpan &&
      enclosingSpan.textContent?.replace(/\u200B/g, '') ===
        range.toString().replace(/\u200B/g, '')
    ) {
      enclosingSpan.style.fontSize = `${clamped}px`;
      enclosingSpan.dataset.jlFs = String(clamped);
      const nextRange = document.createRange();
      nextRange.selectNodeContents(enclosingSpan);
      sel.removeAllRanges();
      sel.addRange(nextRange);
      return true;
    }

    const fragment = range.extractContents();
    stripNestedFontSizes(fragment);

    const span = document.createElement('span');
    span.dataset.jlFs = String(clamped);
    span.style.fontSize = `${clamped}px`;
    span.appendChild(fragment);

    const parentSizeSpan = findClosestFontSizeSpan(range.startContainer, root);
    if (parentSizeSpan && parentSizeSpan.parentNode) {
      const afterRange = document.createRange();
      afterRange.setStart(range.startContainer, range.startOffset);
      afterRange.setEnd(parentSizeSpan, parentSizeSpan.childNodes.length);
      const afterContent = afterRange.extractContents();

      const parentNode = parentSizeSpan.parentNode;
      const insertRef = parentSizeSpan.nextSibling;
      parentNode.insertBefore(span, insertRef);

      if ((afterContent.textContent || '').replace(/\u200B/g, '').length > 0) {
        const trailingSpan = document.createElement('span');
        trailingSpan.style.fontSize = parentSizeSpan.style.fontSize;
        if (parentSizeSpan.dataset.jlFs) {
          trailingSpan.dataset.jlFs = parentSizeSpan.dataset.jlFs;
        }
        const parentColor = parentSizeSpan.getAttribute('data-jl-color');
        if (parentColor) trailingSpan.setAttribute('data-jl-color', parentColor);
        trailingSpan.appendChild(afterContent);
        parentNode.insertBefore(trailingSpan, span.nextSibling);
      }

      if ((parentSizeSpan.textContent || '').replace(/\u200B/g, '') === '') {
        parentSizeSpan.remove();
      }
    } else {
      range.insertNode(span);
    }

    cleanupEmptyInlineNodes(root, span);

    const nextRange = document.createRange();
    nextRange.selectNodeContents(span);
    sel.removeAllRanges();
    sel.addRange(nextRange);
    return true;
  }

  const rootVisibleText = (root.textContent || '').replace(/\u200B/g, '');
  if (rootVisibleText === '') {
    root.dataset.typingFs = String(clamped);
    let span = root.querySelector<HTMLSpanElement>('span[data-jl-fs]');
    if (!span) {
      span = document.createElement('span');
      root.innerHTML = '';
      root.appendChild(span);
    }
    span.dataset.jlFs = String(clamped);
    span.style.fontSize = `${clamped}px`;
    let textNode = span.firstChild;
    if (!textNode || textNode.nodeType !== Node.TEXT_NODE) {
      span.textContent = ZWSP;
      textNode = span.firstChild!;
    } else if (!textNode.textContent) {
      textNode.textContent = ZWSP;
    }
    const caretRange = document.createRange();
    caretRange.setStart(textNode, (textNode.textContent || '').length);
    caretRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(caretRange);
    return true;
  }

  let probeNode: Node | null = range.startContainer;
  if (probeNode === root && range.startContainer.nodeType === Node.ELEMENT_NODE) {
    const containerEl = range.startContainer as HTMLElement;
    const candidate =
      (range.startOffset > 0 ? containerEl.childNodes[range.startOffset - 1] : null) ??
      containerEl.childNodes[range.startOffset] ??
      null;
    if (candidate) {
      let leaf: Node = candidate;
      while (leaf.lastChild) leaf = leaf.lastChild;
      probeNode = leaf;
    }
  }

  const existingSpan = findClosestFontSizeSpan(probeNode, root);
  if (existingSpan && (existingSpan.textContent || '').replace(/\u200B/g, '') === '') {
    existingSpan.style.fontSize = `${clamped}px`;
    existingSpan.dataset.jlFs = String(clamped);
    let textNode = existingSpan.firstChild;
    if (!textNode || textNode.nodeType !== Node.TEXT_NODE) {
      existingSpan.textContent = ZWSP;
      textNode = existingSpan.firstChild!;
    }
    const caretRange = document.createRange();
    caretRange.setStart(textNode, (textNode.textContent || '').length);
    caretRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(caretRange);
    return true;
  }

  const typingSpan = document.createElement('span');
  typingSpan.dataset.jlFs = String(clamped);
  typingSpan.style.fontSize = `${clamped}px`;
  const zwspNode = document.createTextNode(ZWSP);
  typingSpan.appendChild(zwspNode);

  if (existingSpan && existingSpan.parentNode) {
    const afterRange = document.createRange();
    afterRange.setStart(range.startContainer, range.startOffset);
    afterRange.setEnd(existingSpan, existingSpan.childNodes.length);
    const afterContent = afterRange.extractContents();

    const parentNode = existingSpan.parentNode;
    parentNode.insertBefore(typingSpan, existingSpan.nextSibling);

    if ((afterContent.textContent || '').replace(/\u200B/g, '').length > 0) {
      const trailingSpan = document.createElement('span');
      trailingSpan.style.fontSize = existingSpan.style.fontSize;
      if (existingSpan.dataset.jlFs) {
        trailingSpan.dataset.jlFs = existingSpan.dataset.jlFs;
      }
      const parentColor = existingSpan.getAttribute('data-jl-color');
      if (parentColor) trailingSpan.setAttribute('data-jl-color', parentColor);
      trailingSpan.appendChild(afterContent);
      parentNode.insertBefore(trailingSpan, typingSpan.nextSibling);
    }

    if ((existingSpan.textContent || '').replace(/\u200B/g, '') === '') {
      existingSpan.remove();
    }
  } else {
    range.insertNode(typingSpan);
  }

  cleanupEmptyInlineNodes(root, typingSpan);

  const caretRange = document.createRange();
  caretRange.setStart(zwspNode, 1);
  caretRange.collapse(true);
  sel.removeAllRanges();
  sel.addRange(caretRange);
  return true;
}

/**
 * Text Color logic:
 * - Selecting a new color applies it to selection (or starts live typing at caret).
 * - Selecting the SAME active color toggles it off (back to default).
 * - Passing `null` clears text color without disturbing font-size, highlight, or marks.
 */
export function applyTextColorAtSelection(
  root: HTMLElement,
  colorId: EditorColorId | null,
  savedRange?: Range | null
): boolean {
  const sel = window.getSelection();
  if (!sel) return false;

  const range = resolveRangeInRoot(root, savedRange);
  if (!range) return false;

  root.focus();

  // CASE 1: Non-collapsed selection
  if (!range.collapsed) {
    const enclosingColorSpan = findClosestColorSpan(range.commonAncestorContainer, root);
    const currentColor = enclosingColorSpan
      ? parseSafeEditorColorId(enclosingColorSpan.getAttribute('data-jl-color'))
      : null;

    // Toggle: clicking same color on already-colored selection clears it
    const effectiveColor: EditorColorId | null =
      colorId !== null && currentColor === colorId ? null : colorId;

    const fullEnclosingSelected =
      enclosingColorSpan &&
      enclosingColorSpan.textContent?.replace(/\u200B/g, '') ===
        range.toString().replace(/\u200B/g, '');

    if (fullEnclosingSelected && enclosingColorSpan) {
      if (effectiveColor === null) {
        enclosingColorSpan.removeAttribute('data-jl-color');
        const first = enclosingColorSpan.firstChild;
        const last = enclosingColorSpan.lastChild;
        if (!enclosingColorSpan.getAttribute('style')?.trim() && !enclosingColorSpan.getAttribute('data-jl-fs')) {
          unwrapElement(enclosingColorSpan);
          if (first && last) {
            const nextRange = document.createRange();
            nextRange.setStartBefore(first);
            nextRange.setEndAfter(last);
            sel.removeAllRanges();
            sel.addRange(nextRange);
          }
        } else {
          const nextRange = document.createRange();
          nextRange.selectNodeContents(enclosingColorSpan);
          sel.removeAllRanges();
          sel.addRange(nextRange);
        }
        return true;
      }

      enclosingColorSpan.setAttribute('data-jl-color', effectiveColor);
      const nextRange = document.createRange();
      nextRange.selectNodeContents(enclosingColorSpan);
      sel.removeAllRanges();
      sel.addRange(nextRange);
      return true;
    }

    const fragment = range.extractContents();
    stripNestedTextColors(fragment);

    const parentColorSpan = findClosestColorSpan(range.startContainer, root);

    // Helper to split parent color span cleanly at range.startContainer
    const insertWithSplit = (nodeToInsert: Node, selectInside?: HTMLElement | null) => {
      if (parentColorSpan && parentColorSpan.parentNode) {
        const afterRange = document.createRange();
        afterRange.setStart(range.startContainer, range.startOffset);
        afterRange.setEnd(parentColorSpan, parentColorSpan.childNodes.length);
        const afterContent = afterRange.extractContents();

        const parentNode = parentColorSpan.parentNode;
        const insertRef = parentColorSpan.nextSibling;

        // Track first/last inserted nodes when inserting a DocumentFragment
        const firstInserted =
          nodeToInsert instanceof DocumentFragment ? nodeToInsert.firstChild : nodeToInsert;
        const lastInserted =
          nodeToInsert instanceof DocumentFragment ? nodeToInsert.lastChild : nodeToInsert;

        parentNode.insertBefore(nodeToInsert, insertRef);

        if ((afterContent.textContent || '').replace(/\u200B/g, '').length > 0) {
          const trailingSpan = document.createElement('span');
          const pColor = parentColorSpan.getAttribute('data-jl-color');
          if (pColor) trailingSpan.setAttribute('data-jl-color', pColor);
          if (parentColorSpan.style.fontSize) {
            trailingSpan.style.fontSize = parentColorSpan.style.fontSize;
          }
          if (parentColorSpan.dataset.jlFs) {
            trailingSpan.dataset.jlFs = parentColorSpan.dataset.jlFs;
          }
          trailingSpan.appendChild(afterContent);
          parentNode.insertBefore(trailingSpan, lastInserted?.nextSibling ?? null);
        }

        if ((parentColorSpan.textContent || '').replace(/\u200B/g, '') === '') {
          parentColorSpan.remove();
        }

        cleanupEmptyInlineNodes(root, selectInside ?? null);

        if (selectInside) {
          const nextRange = document.createRange();
          nextRange.selectNodeContents(selectInside);
          sel.removeAllRanges();
          sel.addRange(nextRange);
        } else if (firstInserted && lastInserted) {
          const nextRange = document.createRange();
          nextRange.setStartBefore(firstInserted);
          nextRange.setEndAfter(lastInserted);
          sel.removeAllRanges();
          sel.addRange(nextRange);
        }
      } else {
        const firstInserted =
          nodeToInsert instanceof DocumentFragment ? nodeToInsert.firstChild : nodeToInsert;
        const lastInserted =
          nodeToInsert instanceof DocumentFragment ? nodeToInsert.lastChild : nodeToInsert;

        range.insertNode(nodeToInsert);
        cleanupEmptyInlineNodes(root, selectInside ?? null);

        if (selectInside) {
          const nextRange = document.createRange();
          nextRange.selectNodeContents(selectInside);
          sel.removeAllRanges();
          sel.addRange(nextRange);
        } else if (firstInserted && lastInserted) {
          const nextRange = document.createRange();
          nextRange.setStartBefore(firstInserted);
          nextRange.setEndAfter(lastInserted);
          sel.removeAllRanges();
          sel.addRange(nextRange);
        }
      }
    };

    if (effectiveColor === null) {
      // Preserve parent font-size if parent color span also carried a font-size
      if (parentColorSpan?.dataset.jlFs) {
        const fsSpan = document.createElement('span');
        fsSpan.dataset.jlFs = parentColorSpan.dataset.jlFs;
        fsSpan.style.fontSize = `${parentColorSpan.dataset.jlFs}px`;
        fsSpan.appendChild(fragment);
        insertWithSplit(fsSpan, fsSpan);
      } else {
        insertWithSplit(fragment, null);
      }
      return true;
    }

    const span = document.createElement('span');
    span.setAttribute('data-jl-color', effectiveColor);
    if (parentColorSpan?.dataset.jlFs) {
      span.dataset.jlFs = parentColorSpan.dataset.jlFs;
      span.style.fontSize = `${parentColorSpan.dataset.jlFs}px`;
    }
    span.appendChild(fragment);
    insertWithSplit(span, span);
    return true;
  }

  // CASE 2: Collapsed caret -> live typing mode
  const existingColorSpan = findClosestColorSpan(range.startContainer, root);
  const existingColor = existingColorSpan
    ? parseSafeEditorColorId(existingColorSpan.getAttribute('data-jl-color'))
    : null;
  const effectiveColor: EditorColorId | null =
    colorId !== null && existingColor === colorId ? null : colorId;

  // Empty ZWSP anchor already present -> update or remove in place
  if (
    existingColorSpan &&
    (existingColorSpan.textContent || '').replace(/\u200B/g, '') === ''
  ) {
    if (effectiveColor === null) {
      const parent = existingColorSpan.parentNode;
      const zwsp = document.createTextNode(ZWSP);
      if (parent) {
        parent.insertBefore(zwsp, existingColorSpan);
        existingColorSpan.remove();
        const r = document.createRange();
        r.setStart(zwsp, 1);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
      }
      return true;
    }

    existingColorSpan.setAttribute('data-jl-color', effectiveColor);
    let textNode = existingColorSpan.firstChild;
    if (!textNode || textNode.nodeType !== Node.TEXT_NODE) {
      existingColorSpan.textContent = ZWSP;
      textNode = existingColorSpan.firstChild!;
    }
    const r = document.createRange();
    r.setStart(textNode, (textNode.textContent || '').length);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
    return true;
  }

  // Insert live typing anchor (or plain ZWSP outside color span if clearing)
  const zwspNode = document.createTextNode(ZWSP);
  let anchorToInsert: Node = zwspNode;
  let keepEl: HTMLElement | null = null;

  if (effectiveColor !== null) {
    const typingSpan = document.createElement('span');
    typingSpan.setAttribute('data-jl-color', effectiveColor);
    typingSpan.appendChild(zwspNode);
    anchorToInsert = typingSpan;
    keepEl = typingSpan;
  }

  if (existingColorSpan && existingColorSpan.parentNode) {
    const afterRange = document.createRange();
    afterRange.setStart(range.startContainer, range.startOffset);
    afterRange.setEnd(existingColorSpan, existingColorSpan.childNodes.length);
    const afterContent = afterRange.extractContents();

    const parentNode = existingColorSpan.parentNode;
    parentNode.insertBefore(anchorToInsert, existingColorSpan.nextSibling);

    if ((afterContent.textContent || '').replace(/\u200B/g, '').length > 0) {
      const trailingSpan = document.createElement('span');
      const pColor = existingColorSpan.getAttribute('data-jl-color');
      if (pColor) trailingSpan.setAttribute('data-jl-color', pColor);
      if (existingColorSpan.style.fontSize) {
        trailingSpan.style.fontSize = existingColorSpan.style.fontSize;
      }
      if (existingColorSpan.dataset.jlFs) {
        trailingSpan.dataset.jlFs = existingColorSpan.dataset.jlFs;
      }
      trailingSpan.appendChild(afterContent);
      parentNode.insertBefore(trailingSpan, anchorToInsert.nextSibling);
    }

    if ((existingColorSpan.textContent || '').replace(/\u200B/g, '') === '') {
      existingColorSpan.remove();
    }
  } else if (effectiveColor !== null) {
    range.insertNode(anchorToInsert);
  } else {
    return true;
  }

  cleanupEmptyInlineNodes(root, keepEl);

  const caretRange = document.createRange();
  caretRange.setStart(zwspNode, 1);
  caretRange.collapse(true);
  sel.removeAllRanges();
  sel.addRange(caretRange);
  return true;
}

/**
 * Highlight Color logic:
 * - Applies any highlight color to selected text (or live typing at caret).
 * - Clicking the same active highlight toggles it off cleanly.
 * - Passing `null` removes highlight without disturbing text color, font-size, or marks.
 */
export function applyHighlightColorAtSelection(
  root: HTMLElement,
  colorId: EditorColorId | null,
  savedRange?: Range | null
): boolean {
  const sel = window.getSelection();
  if (!sel) return false;

  const range = resolveRangeInRoot(root, savedRange);
  if (!range) return false;

  root.focus();

  // CASE 1: Non-collapsed selection
  if (!range.collapsed) {
    const enclosingMark = findClosestHighlightMark(range.commonAncestorContainer, root);
    const currentBg = enclosingMark
      ? parseSafeEditorColorId(enclosingMark.getAttribute('data-jl-bg')) ?? 'yellow'
      : null;

    const effectiveBg: EditorColorId | null =
      colorId !== null && currentBg === colorId ? null : colorId;

    const fullEnclosingSelected =
      enclosingMark &&
      enclosingMark.textContent?.replace(/\u200B/g, '') ===
        range.toString().replace(/\u200B/g, '');

    if (fullEnclosingSelected && enclosingMark) {
      if (effectiveBg === null) {
        const first = enclosingMark.firstChild;
        const last = enclosingMark.lastChild;
        unwrapElement(enclosingMark);
        if (first && last) {
          const nextRange = document.createRange();
          nextRange.setStartBefore(first);
          nextRange.setEndAfter(last);
          sel.removeAllRanges();
          sel.addRange(nextRange);
        }
        return true;
      }

      enclosingMark.setAttribute('data-jl-bg', effectiveBg);
      const nextRange = document.createRange();
      nextRange.selectNodeContents(enclosingMark);
      sel.removeAllRanges();
      sel.addRange(nextRange);
      return true;
    }

    const fragment = range.extractContents();
    stripNestedMarks(fragment);

    const parentMark = findClosestHighlightMark(range.startContainer, root);

    const insertWithSplit = (nodeToInsert: Node, selectInside?: HTMLElement | null) => {
      if (parentMark && parentMark.parentNode) {
        const afterRange = document.createRange();
        afterRange.setStart(range.startContainer, range.startOffset);
        afterRange.setEnd(parentMark, parentMark.childNodes.length);
        const afterContent = afterRange.extractContents();

        const parentNode = parentMark.parentNode;
        const insertRef = parentMark.nextSibling;

        const firstInserted =
          nodeToInsert instanceof DocumentFragment ? nodeToInsert.firstChild : nodeToInsert;
        const lastInserted =
          nodeToInsert instanceof DocumentFragment ? nodeToInsert.lastChild : nodeToInsert;

        parentNode.insertBefore(nodeToInsert, insertRef);

        if ((afterContent.textContent || '').replace(/\u200B/g, '').length > 0) {
          const trailingMark = document.createElement('mark');
          const pBg =
            parseSafeEditorColorId(parentMark.getAttribute('data-jl-bg')) ?? 'yellow';
          trailingMark.setAttribute('data-jl-bg', pBg);
          trailingMark.appendChild(afterContent);
          parentNode.insertBefore(trailingMark, lastInserted?.nextSibling ?? null);
        }

        if ((parentMark.textContent || '').replace(/\u200B/g, '') === '') {
          parentMark.remove();
        }

        cleanupEmptyInlineNodes(root, selectInside ?? null);

        if (selectInside) {
          const nextRange = document.createRange();
          nextRange.selectNodeContents(selectInside);
          sel.removeAllRanges();
          sel.addRange(nextRange);
        } else if (firstInserted && lastInserted) {
          const nextRange = document.createRange();
          nextRange.setStartBefore(firstInserted);
          nextRange.setEndAfter(lastInserted);
          sel.removeAllRanges();
          sel.addRange(nextRange);
        }
      } else {
        const firstInserted =
          nodeToInsert instanceof DocumentFragment ? nodeToInsert.firstChild : nodeToInsert;
        const lastInserted =
          nodeToInsert instanceof DocumentFragment ? nodeToInsert.lastChild : nodeToInsert;

        range.insertNode(nodeToInsert);
        cleanupEmptyInlineNodes(root, selectInside ?? null);

        if (selectInside) {
          const nextRange = document.createRange();
          nextRange.selectNodeContents(selectInside);
          sel.removeAllRanges();
          sel.addRange(nextRange);
        } else if (firstInserted && lastInserted) {
          const nextRange = document.createRange();
          nextRange.setStartBefore(firstInserted);
          nextRange.setEndAfter(lastInserted);
          sel.removeAllRanges();
          sel.addRange(nextRange);
        }
      }
    };

    if (effectiveBg === null) {
      insertWithSplit(fragment, null);
      return true;
    }

    const mark = document.createElement('mark');
    mark.setAttribute('data-jl-bg', effectiveBg);
    mark.appendChild(fragment);
    insertWithSplit(mark, mark);
    return true;
  }

  // CASE 2: Collapsed caret -> live typing mode
  const existingMark = findClosestHighlightMark(range.startContainer, root);
  const existingBg = existingMark
    ? parseSafeEditorColorId(existingMark.getAttribute('data-jl-bg')) ?? 'yellow'
    : null;
  const effectiveBg: EditorColorId | null =
    colorId !== null && existingBg === colorId ? null : colorId;

  if (existingMark && (existingMark.textContent || '').replace(/\u200B/g, '') === '') {
    if (effectiveBg === null) {
      const parent = existingMark.parentNode;
      const zwsp = document.createTextNode(ZWSP);
      if (parent) {
        parent.insertBefore(zwsp, existingMark);
        existingMark.remove();
        const r = document.createRange();
        r.setStart(zwsp, 1);
        r.collapse(true);
        sel.removeAllRanges();
        sel.addRange(r);
      }
      return true;
    }

    existingMark.setAttribute('data-jl-bg', effectiveBg);
    let textNode = existingMark.firstChild;
    if (!textNode || textNode.nodeType !== Node.TEXT_NODE) {
      existingMark.textContent = ZWSP;
      textNode = existingMark.firstChild!;
    }
    const r = document.createRange();
    r.setStart(textNode, (textNode.textContent || '').length);
    r.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r);
    return true;
  }

  const zwspNode = document.createTextNode(ZWSP);
  let anchorToInsert: Node = zwspNode;
  let keepEl: HTMLElement | null = null;

  if (effectiveBg !== null) {
    const typingMark = document.createElement('mark');
    typingMark.setAttribute('data-jl-bg', effectiveBg);
    typingMark.appendChild(zwspNode);
    anchorToInsert = typingMark;
    keepEl = typingMark;
  }

  if (existingMark && existingMark.parentNode) {
    const afterRange = document.createRange();
    afterRange.setStart(range.startContainer, range.startOffset);
    afterRange.setEnd(existingMark, existingMark.childNodes.length);
    const afterContent = afterRange.extractContents();

    const parentNode = existingMark.parentNode;
    parentNode.insertBefore(anchorToInsert, existingMark.nextSibling);

    if ((afterContent.textContent || '').replace(/\u200B/g, '').length > 0) {
      const trailingMark = document.createElement('mark');
      const pBg =
        parseSafeEditorColorId(existingMark.getAttribute('data-jl-bg')) ?? 'yellow';
      trailingMark.setAttribute('data-jl-bg', pBg);
      trailingMark.appendChild(afterContent);
      parentNode.insertBefore(trailingMark, anchorToInsert.nextSibling);
    }

    if ((existingMark.textContent || '').replace(/\u200B/g, '') === '') {
      existingMark.remove();
    }
  } else if (effectiveBg !== null) {
    range.insertNode(anchorToInsert);
  } else {
    return true;
  }

  cleanupEmptyInlineNodes(root, keepEl);

  const caretRange = document.createRange();
  caretRange.setStart(zwspNode, 1);
  caretRange.collapse(true);
  sel.removeAllRanges();
  sel.addRange(caretRange);
  return true;
}

/**
 * Applies inline rich-text formatting (bold, italic, underline, strike, highlight, code, link)
 * to the selected text or upcoming typing position inside `root`.
 */
export function applyInlineMarkAtSelection(
  root: HTMLElement,
  kind: InlineMarkKind,
  savedRange?: Range | null
): boolean {
  if (kind === 'highlight') {
    return applyHighlightColorAtSelection(root, 'yellow', savedRange);
  }

  const sel = window.getSelection();
  if (!sel) return false;

  const range = resolveRangeInRoot(root, savedRange);
  if (!range) return false;

  root.focus();

  const tagMap: Record<Exclude<InlineMarkKind, 'highlight'>, string> = {
    bold: 'strong',
    italic: 'em',
    underline: 'u',
    strike: 's',
    superscript: 'sup',
    subscript: 'sub',
    code: 'code',
    link: 'a',
  };
  const targetTag = tagMap[kind];

  const findOutermostAncestor = (
    node: Node | null,
    tagName = targetTag
  ): HTMLElement | null => {
    let cur: Node | null = node;
    let found: HTMLElement | null = null;
    while (cur && cur !== root) {
      if (cur instanceof HTMLElement && cur.tagName.toLowerCase() === tagName) {
        found = cur;
      }
      cur = cur.parentNode;
    }
    return found;
  };

  // Flatten any pre-existing nested duplicate tags of targetTag inside root
  root.querySelectorAll(`${targetTag} ${targetTag}`).forEach((nested) => {
    unwrapElement(nested as HTMLElement);
  });

  // Superscript & Subscript are mutually exclusive: remove opposite tag if nested
  if (kind === 'superscript' || kind === 'subscript') {
    const oppositeTag = kind === 'superscript' ? 'sub' : 'sup';
    const oppositeAncestor =
      findOutermostAncestor(range.commonAncestorContainer, oppositeTag) ??
      findOutermostAncestor(range.startContainer, oppositeTag);
    if (oppositeAncestor && oppositeAncestor.parentNode) {
      unwrapElement(oppositeAncestor);
    }
  }

  let existingMark =
    findOutermostAncestor(range.commonAncestorContainer) ??
    findOutermostAncestor(range.startContainer) ??
    findOutermostAncestor(range.endContainer);

  // If collapsed at element boundary right after <targetTag> (e.g. startContainer === root, childNodes[startOffset-1] === <code>),
  // treat the caret as being at the end of that <targetTag> so toggling exits it cleanly.
  if (
    !existingMark &&
    range.collapsed &&
    range.startContainer.nodeType === Node.ELEMENT_NODE &&
    range.startOffset > 0
  ) {
    const prevNode = range.startContainer.childNodes[range.startOffset - 1];
    if (
      prevNode instanceof HTMLElement &&
      prevNode.tagName.toLowerCase() === targetTag
    ) {
      existingMark = prevNode;
      range.selectNodeContents(existingMark);
      range.collapse(false);
    }
  }

  if (existingMark && !range.collapsed && existingMark.parentNode) {
    existingMark.querySelectorAll(targetTag).forEach((el) => {
      unwrapElement(el as HTMLElement);
    });
    const fullMarkText = (existingMark.textContent || '').replace(/\u200B/g, '');
    const selectedText = range.toString().replace(/\u200B/g, '');

    // Partial selection inside existingMark: split existingMark so only the selected range is unformatted
    if (
      selectedText.length > 0 &&
      selectedText.length < fullMarkText.length &&
      existingMark.contains(range.startContainer) &&
      existingMark.contains(range.endContainer)
    ) {
      const afterRange = document.createRange();
      afterRange.setStart(range.endContainer, range.endOffset);
      afterRange.setEnd(existingMark, existingMark.childNodes.length);
      const afterFrag = afterRange.extractContents();

      const midFrag = range.extractContents();
      const firstMid = midFrag.firstChild;
      const lastMid = midFrag.lastChild;

      const parent = existingMark.parentNode;
      let refNode: Node | null = existingMark.nextSibling;

      if ((afterFrag.textContent || '').replace(/\u200B/g, '').length > 0) {
        const afterEl = existingMark.cloneNode(false) as HTMLElement;
        afterEl.appendChild(afterFrag);
        parent.insertBefore(afterEl, refNode);
        refNode = afterEl;
      }

      parent.insertBefore(midFrag, refNode);

      if ((existingMark.textContent || '').replace(/\u200B/g, '').length === 0) {
        existingMark.remove();
      }

      cleanupEmptyInlineNodes(root);

      if (firstMid && lastMid) {
        const nextRange = document.createRange();
        nextRange.setStartBefore(firstMid);
        nextRange.setEndAfter(lastMid);
        sel.removeAllRanges();
        sel.addRange(nextRange);
      }
      return true;
    }

    const parent = existingMark.parentNode;
    const first = existingMark.firstChild;
    const last = existingMark.lastChild;
    while (existingMark.firstChild) {
      parent.insertBefore(existingMark.firstChild, existingMark);
    }
    parent.removeChild(existingMark);
    if (first && last) {
      const nextRange = document.createRange();
      nextRange.setStartBefore(first);
      nextRange.setEndAfter(last);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    }
    return true;
  }

  // Collapsed caret inside an existing mark (code, bold, italic, underline, strike, sup, sub, link):
  // Toggle OFF cleanly instead of nesting a duplicate tag inside existingMark!
  if (existingMark && range.collapsed && existingMark.parentNode) {
    existingMark.querySelectorAll(targetTag).forEach((el) => {
      unwrapElement(el as HTMLElement);
    });
    const visibleExisting = (existingMark.textContent || '').replace(
      /\u200B/g,
      ''
    );
    if (visibleExisting === '') {
      const parent = existingMark.parentNode;
      const zwsp = document.createTextNode(ZWSP);
      parent.insertBefore(zwsp, existingMark);
      existingMark.remove();
      const r = document.createRange();
      r.setStart(zwsp, 1);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      return true;
    }

    const afterRange = document.createRange();
    afterRange.setStart(range.startContainer, range.startOffset);
    afterRange.setEnd(existingMark, existingMark.childNodes.length);
    const afterContent = afterRange.extractContents();

    const parentNode = existingMark.parentNode;
    const exitText = document.createTextNode(ZWSP);
    parentNode.insertBefore(exitText, existingMark.nextSibling);

    if ((afterContent.textContent || '').replace(/\u200B/g, '').length > 0) {
      const trailingMark = document.createElement(targetTag);
      if (kind === 'link') {
        const href = existingMark.getAttribute('href');
        if (href) trailingMark.setAttribute('href', href);
        trailingMark.setAttribute('target', '_blank');
        trailingMark.setAttribute('rel', 'noopener noreferrer');
      }
      trailingMark.appendChild(afterContent);
      parentNode.insertBefore(trailingMark, exitText.nextSibling);
    }

    if ((existingMark.textContent || '').replace(/\u200B/g, '') === '') {
      existingMark.remove();
    }

    cleanupEmptyInlineNodes(root);

    const exitRange = document.createRange();
    exitRange.setStart(exitText, 1);
    exitRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(exitRange);
    return true;
  }

  // If collapsed in an empty ZWSP exit node immediately after <targetTag>, re-enter the end of that <targetTag>
  // instead of creating a second adjacent <targetTag> box!
  if (
    range.collapsed &&
    range.startContainer.nodeType === Node.TEXT_NODE &&
    (range.startContainer.textContent || '').replace(/\u200B/g, '') === '' &&
    range.startContainer.previousSibling instanceof HTMLElement &&
    range.startContainer.previousSibling.tagName.toLowerCase() === targetTag
  ) {
    const prevMark = range.startContainer.previousSibling;
    const emptyExitNode = range.startContainer;
    emptyExitNode.parentNode?.removeChild(emptyExitNode);
    const reenterRange = document.createRange();
    reenterRange.selectNodeContents(prevMark);
    reenterRange.collapse(false);
    sel.removeAllRanges();
    sel.addRange(reenterRange);
    return true;
  }

  const wrapper = document.createElement(targetTag);
  if (kind === 'link') {
    wrapper.setAttribute('href', 'https://');
    wrapper.setAttribute('target', '_blank');
    wrapper.setAttribute('rel', 'noopener noreferrer');
  }

  if (!range.collapsed) {
    const frag = range.extractContents();
    if (kind === 'superscript' || kind === 'subscript') {
      const oppositeTag = kind === 'superscript' ? 'sub' : 'sup';
      frag
        .querySelectorAll(oppositeTag)
        .forEach((el) => unwrapElement(el as HTMLElement));
    }
    const innerTargets = Array.from(frag.querySelectorAll(targetTag));
    if (innerTargets.length > 0) {
      const totalFragText = (frag.textContent || '').replace(/\u200B/g, '').trim();
      const targetText = innerTargets
        .map((el) => (el.textContent || '').replace(/\u200B/g, ''))
        .join('')
        .trim();
      innerTargets.forEach((el) => unwrapElement(el as HTMLElement));
      // If the selection was already entirely formatted with targetTag, unwrapping toggles it OFF
      if (totalFragText.length > 0 && totalFragText === targetText) {
        const first = frag.firstChild;
        const last = frag.lastChild;
        range.insertNode(frag);
        cleanupEmptyInlineNodes(root);
        if (first && last) {
          const nextRange = document.createRange();
          nextRange.setStartBefore(first);
          nextRange.setEndAfter(last);
          sel.removeAllRanges();
          sel.addRange(nextRange);
        }
        return true;
      }
    }
    wrapper.appendChild(frag);
    range.insertNode(wrapper);
    cleanupEmptyInlineNodes(root, wrapper);
    const nextRange = document.createRange();
    nextRange.selectNodeContents(wrapper);
    sel.removeAllRanges();
    sel.addRange(nextRange);
    return true;
  }

  const textNode = document.createTextNode(kind === 'link' ? 'link' : ZWSP);
  wrapper.appendChild(textNode);
  range.insertNode(wrapper);
  cleanupEmptyInlineNodes(root, wrapper);

  const nextRange = document.createRange();
  if (kind === 'link') {
    nextRange.selectNodeContents(wrapper);
  } else {
    nextRange.setStart(textNode, 1);
    nextRange.collapse(true);
  }
  sel.removeAllRanges();
  sel.addRange(nextRange);
  return true;
}

export interface LinkSelectionInfo {
  anchorEl: HTMLAnchorElement | null;
  href: string;
  text: string;
  noteId: string | null;
}

function findClosestAnchorInRoot(
  node: Node | null,
  root: HTMLElement
): HTMLAnchorElement | null {
  let cur: Node | null = node;
  while (cur && cur !== root) {
    if (cur instanceof HTMLAnchorElement) return cur;
    cur = cur.parentNode;
  }
  return null;
}

export function getLinkInfoAtSelection(
  root: HTMLElement,
  savedRange?: Range | null
): LinkSelectionInfo {
  const range = resolveRangeInRoot(root, savedRange);
  if (!range) {
    return { anchorEl: null, href: '', text: '', noteId: null };
  }
  const probe = resolveRangeInspectionNode(range, root);
  let anchorEl =
    findClosestAnchorInRoot(probe, root) ??
    findClosestAnchorInRoot(range.commonAncestorContainer, root);
  if (!anchorEl && !range.collapsed) {
    const anchors = Array.from(root.querySelectorAll('a'));
    anchorEl =
      anchors.find((a) => {
        try {
          return range.intersectsNode(a);
        } catch {
          return false;
        }
      }) ?? null;
  }
  if (anchorEl) {
    const href = anchorEl.getAttribute('href') || '';
    return {
      anchorEl,
      href,
      text: (anchorEl.textContent || '').replace(/\u200B/g, ''),
      noteId: extractNoteLinkId(href),
    };
  }
  const selectedText = range.collapsed
    ? ''
    : range.toString().replace(/\u200B/g, '');
  return {
    anchorEl: null,
    href: '',
    text: selectedText,
    noteId: null,
  };
}

export function upsertLinkAtSelection(
  root: HTMLElement,
  opts: {
    href: string;
    text?: string;
    anchorEl?: HTMLAnchorElement | null;
  },
  savedRange?: Range | null
): boolean {
  const safeHref = normalizeUserUrl(opts.href);
  if (!safeHref) return false;
  const noteLinkId = extractNoteLinkId(safeHref);
  const customLabel = (opts.text ?? '').trim();

  const applyAnchorAttrs = (a: HTMLAnchorElement) => {
    a.setAttribute('href', safeHref);
    if (noteLinkId) {
      a.setAttribute('data-note-link', noteLinkId);
      a.removeAttribute('target');
      a.removeAttribute('rel');
    } else {
      a.removeAttribute('data-note-link');
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    }
  };

  const sel = window.getSelection();
  const range = resolveRangeInRoot(root, savedRange);
  const existingAnchor =
    (opts.anchorEl && root.contains(opts.anchorEl) ? opts.anchorEl : null) ??
    (range
      ? findClosestAnchorInRoot(resolveRangeInspectionNode(range, root), root) ??
        findClosestAnchorInRoot(range.commonAncestorContainer, root)
      : null);

  if (existingAnchor) {
    applyAnchorAttrs(existingAnchor);
    if (customLabel) {
      existingAnchor.textContent = customLabel;
    } else if (!(existingAnchor.textContent || '').replace(/\u200B/g, '').trim()) {
      existingAnchor.textContent = noteLinkId ? 'Linked note' : safeHref.replace(/^https?:\/\//i, '');
    }
    if (sel) {
      const afterRange = document.createRange();
      afterRange.setStartAfter(existingAnchor);
      afterRange.collapse(true);
      sel.removeAllRanges();
      sel.addRange(afterRange);
    }
    return true;
  }

  if (!range) return false;

  const anchor = document.createElement('a');
  applyAnchorAttrs(anchor);

  if (!range.collapsed) {
    const origText = range.toString().replace(/\u200B/g, '').trim();
    const frag = range.extractContents();
    // Unwrap any nested <a> inside the extracted fragment
    frag.querySelectorAll('a').forEach((nested) => unwrapElement(nested));
    if (customLabel && customLabel !== origText) {
      anchor.textContent = customLabel;
    } else if ((frag.textContent || '').replace(/\u200B/g, '').trim()) {
      anchor.appendChild(frag);
    } else {
      anchor.textContent =
        customLabel || (noteLinkId ? 'Linked note' : safeHref.replace(/^https?:\/\//i, ''));
    }
    range.insertNode(anchor);
  } else {
    const label =
      customLabel ||
      (noteLinkId ? 'Linked note' : safeHref.replace(/^https?:\/\//i, ''));
    anchor.textContent = label;
    range.insertNode(anchor);
  }

  // Insert trailing non-link space so user naturally types outside the link
  const nextSibling = anchor.nextSibling;
  let caretTextNode: Text;
  let caretOffset = 1;
  if (
    nextSibling &&
    nextSibling.nodeType === Node.TEXT_NODE &&
    (nextSibling.textContent || '').length > 0
  ) {
    caretTextNode = nextSibling as Text;
    caretOffset = (caretTextNode.textContent || '').startsWith(' ') ? 1 : 0;
  } else {
    caretTextNode = document.createTextNode(' ');
    anchor.parentNode?.insertBefore(caretTextNode, anchor.nextSibling);
    caretOffset = 1;
  }

  if (sel) {
    const afterRange = document.createRange();
    afterRange.setStart(caretTextNode, caretOffset);
    afterRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(afterRange);
  }
  return true;
}

export function removeLinkAtSelection(
  root: HTMLElement,
  anchorEl?: HTMLAnchorElement | null,
  savedRange?: Range | null
): boolean {
  const range = resolveRangeInRoot(root, savedRange);
  const targetAnchor =
    (anchorEl && root.contains(anchorEl) ? anchorEl : null) ??
    (range
      ? findClosestAnchorInRoot(resolveRangeInspectionNode(range, root), root) ??
        findClosestAnchorInRoot(range.commonAncestorContainer, root)
      : null);
  if (!targetAnchor || !targetAnchor.parentNode) return false;

  const first = targetAnchor.firstChild;
  const last = targetAnchor.lastChild;
  unwrapElement(targetAnchor);

  const sel = window.getSelection();
  if (sel && first && last) {
    try {
      const nextRange = document.createRange();
      nextRange.setStartBefore(first);
      nextRange.setEndAfter(last);
      sel.removeAllRanges();
      sel.addRange(nextRange);
    } catch {
      // ignore
    }
  }
  return true;
}

export function buildInlineMathSpan(tex: string): HTMLSpanElement {
  const cleanTex = (tex || '').trim();
  const span = document.createElement('span');
  span.className = 'jl-inline-math';
  span.setAttribute('data-inline-math', cleanTex);
  span.setAttribute('contenteditable', 'false');
  if (cachedRenderLatexHtml) {
    const rendered = cachedRenderLatexHtml(cleanTex, false);
    span.innerHTML = rendered.html || `<code>${escapeHtml(cleanTex)}</code>`;
  } else {
    span.setAttribute('data-inline-math-pending', '1');
    span.innerHTML = `<code>${escapeHtml(cleanTex)}</code>`;
    ensureLatexRendererLoaded();
  }
  return span;
}

export function upsertInlineMathAtSelection(
  root: HTMLElement,
  tex: string,
  targetSpan?: HTMLSpanElement | null,
  savedRange?: Range | null
): HTMLSpanElement | null {
  const cleanTex = (tex || '').trim();
  const sel = window.getSelection();

  if (targetSpan && root.contains(targetSpan)) {
    if (!cleanTex) {
      targetSpan.remove();
      return null;
    }
    targetSpan.setAttribute('data-inline-math', cleanTex);
    if (cachedRenderLatexHtml) {
      const rendered = cachedRenderLatexHtml(cleanTex, false);
      targetSpan.innerHTML =
        rendered.html || `<code>${escapeHtml(cleanTex)}</code>`;
      targetSpan.removeAttribute('data-inline-math-pending');
    } else {
      targetSpan.setAttribute('data-inline-math-pending', '1');
      targetSpan.innerHTML = `<code>${escapeHtml(cleanTex)}</code>`;
      ensureLatexRendererLoaded();
    }
    if (sel) {
      const after = document.createRange();
      after.setStartAfter(targetSpan);
      after.collapse(true);
      sel.removeAllRanges();
      sel.addRange(after);
    }
    return targetSpan;
  }

  if (!cleanTex) return null;
  const range = resolveRangeInRoot(root, savedRange);
  if (!range) return null;

  const span = buildInlineMathSpan(cleanTex);
  if (!range.collapsed) {
    range.deleteContents();
  }
  range.insertNode(span);

  const afterNode = document.createTextNode(' ');
  span.parentNode?.insertBefore(afterNode, span.nextSibling);
  if (sel) {
    const nextRange = document.createRange();
    nextRange.setStart(afterNode, 1);
    nextRange.collapse(true);
    sel.removeAllRanges();
    sel.addRange(nextRange);
  }
  return span;
}

export function removeInlineMathSpan(
  root: HTMLElement,
  span: HTMLSpanElement,
  keepAsText = false
): boolean {
  if (!root.contains(span) || !span.parentNode) return false;
  const tex = (span.getAttribute('data-inline-math') || '').trim();
  const sel = window.getSelection();
  if (keepAsText && tex) {
    const txt = document.createTextNode(tex);
    span.parentNode.replaceChild(txt, span);
    if (sel) {
      const r = document.createRange();
      r.setStart(txt, txt.data.length);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
    }
  } else {
    const prev = span.previousSibling;
    span.remove();
    if (sel && prev) {
      const r = document.createRange();
      r.setStartAfter(prev);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
    }
  }
  return true;
}

const COLOR_RGB_ANCHORS: { id: EditorColorId; rgb: [number, number, number] }[] = [
  { id: 'red', rgb: [217, 45, 32] },
  { id: 'red', rgb: [224, 62, 62] },
  { id: 'red', rgb: [255, 107, 107] },
  { id: 'red', rgb: [254, 202, 202] },
  { id: 'orange', rgb: [217, 107, 22] },
  { id: 'orange', rgb: [230, 126, 34] },
  { id: 'orange', rgb: [255, 169, 77] },
  { id: 'orange', rgb: [254, 215, 170] },
  { id: 'yellow', rgb: [183, 121, 7] },
  { id: 'yellow', rgb: [202, 138, 4] },
  { id: 'yellow', rgb: [250, 204, 21] },
  { id: 'yellow', rgb: [254, 240, 138] },
  { id: 'green', rgb: [21, 128, 61] },
  { id: 'green', rgb: [22, 163, 74] },
  { id: 'green', rgb: [74, 222, 128] },
  { id: 'green', rgb: [187, 247, 208] },
  { id: 'blue', rgb: [37, 99, 235] },
  { id: 'blue', rgb: [96, 165, 250] },
  { id: 'blue', rgb: [191, 219, 254] },
  { id: 'pink', rgb: [219, 39, 119] },
  { id: 'pink', rgb: [244, 114, 182] },
  { id: 'pink', rgb: [251, 207, 232] },
  { id: 'purple', rgb: [124, 58, 237] },
  { id: 'purple', rgb: [167, 139, 250] },
  { id: 'purple', rgb: [221, 214, 254] },
  { id: 'gray', rgb: [100, 116, 139] },
  { id: 'gray', rgb: [148, 163, 184] },
  { id: 'gray', rgb: [226, 232, 240] },
  { id: 'brown', rgb: [151, 109, 87] },
  { id: 'brown', rgb: [196, 149, 126] },
  { id: 'brown', rgb: [235, 216, 206] },
];

function parseCssRgb(raw: string): [number, number, number, number] | null {
  const s = raw.trim().toLowerCase();
  if (!s || s === 'transparent' || s === 'inherit' || s === 'initial' || s === 'currentcolor') {
    return null;
  }
  const rgbMatch = /^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})(?:\s*[,/]\s*([\d.]+))?\s*\)$/i.exec(s);
  if (rgbMatch) {
    const alpha = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
    if (alpha <= 0.05) return null;
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3]), alpha];
  }
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(s);
  if (hexMatch) {
    const h = hexMatch[1];
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
    return [
      parseInt(full.slice(0, 2), 16),
      parseInt(full.slice(2, 4), 16),
      parseInt(full.slice(4, 6), 16),
      1,
    ];
  }
  return null;
}

/** Maps a pasted CSS `color` or `background-color` string back to an `EditorColorId` if chromatic/tinted. */
export function parseCssColorToEditorColorId(
  raw: string | null | undefined,
  mode: 'text' | 'bg'
): EditorColorId | null {
  if (!raw) return null;
  const parsed = parseCssRgb(raw);
  if (!parsed) return null;
  const [r, g, b] = parsed;

  // Ignore neutral page backgrounds / default body ink
  if (mode === 'bg' && r > 246 && g > 246 && b > 246) return null;
  if (mode === 'text') {
    const isNearBlack = r < 45 && g < 55 && b < 70;
    const isNearWhite = r > 235 && g > 235 && b > 245;
    if (isNearBlack || isNearWhite) return null;
  }

  let best: EditorColorId | null = null;
  let bestDist = Infinity;
  for (const anchor of COLOR_RGB_ANCHORS) {
    const dr = r - anchor.rgb[0];
    const dg = g - anchor.rgb[1];
    const db = b - anchor.rgb[2];
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = anchor.id;
    }
  }
  // Max color distance threshold (~115 per channel squared sum)
  return bestDist < 18000 ? best : null;
}

const CLIPBOARD_TEXT_HEX: Record<EditorColorId, string> = {
  red: '#d92d20',
  orange: '#d96b16',
  yellow: '#b77907',
  green: '#15803d',
  blue: '#2563eb',
  pink: '#db2777',
  purple: '#7c3aed',
  gray: '#64748b',
  brown: '#976d57',
};

const CLIPBOARD_BG_HEX: Record<EditorColorId, string> = {
  red: '#fecaca',
  orange: '#fed7aa',
  yellow: '#fef08a',
  green: '#bbf7d0',
  blue: '#bfdbfe',
  pink: '#fbcfe8',
  purple: '#ddd6fe',
  gray: '#e2e8f0',
  brown: '#ebd8ce',
};

/**
 * Serializes a stored inline string (or extracted DOM fragment) into portable clipboard HTML
 * carrying both JivanLekh `data-jl-*` attributes and standard inline CSS (`color`, `background-color`, `font-size`)
 * so formatting survives copy/paste inside JivanLekh AND into external documents.
 */
export function storedInlineTextToClipboardHtml(raw: string): string {
  const safeHtml = markdownInlineToSafeHtml(raw);
  if (typeof document === 'undefined' || !safeHtml) return safeHtml;
  const tpl = document.createElement('template');
  tpl.innerHTML = safeHtml;
  tpl.content.querySelectorAll('span[data-jl-color]').forEach((el) => {
    const c = parseSafeEditorColorId(el.getAttribute('data-jl-color'));
    if (c && el instanceof HTMLElement) {
      el.style.color = CLIPBOARD_TEXT_HEX[c];
    }
  });
  tpl.content.querySelectorAll('mark').forEach((el) => {
    const bg = parseSafeEditorColorId(el.getAttribute('data-jl-bg')) ?? 'yellow';
    if (el instanceof HTMLElement) {
      el.setAttribute('data-jl-bg', bg);
      el.style.backgroundColor = CLIPBOARD_BG_HEX[bg];
      el.style.borderRadius = '3px';
      el.style.padding = '0 2px';
    }
  });
  return tpl.innerHTML;
}

/**
 * Converts a live DOM fragment (from a selected range inside RichTextBlock)
 * into stored inline text + portable clipboard HTML + plain text.
 */
export function extractFragmentClipboardPayload(fragment: DocumentFragment): {
  storedText: string;
  html: string;
  plainText: string;
} {
  const temp = document.createElement('div');
  temp.appendChild(fragment.cloneNode(true));
  const storedText = domElementToStoredInlineText(temp).replace(/\u200B/g, '');
  const html = storedInlineTextToClipboardHtml(storedText);
  const plainText = (temp.textContent || '').replace(/\u200B/g, '');
  return { storedText, html, plainText };
}

export interface PastedClipboardBlock {
  type:
    | 'paragraph'
    | 'h1'
    | 'h2'
    | 'h3'
    | 'h4'
    | 'h5'
    | 'h6'
    | 'bullet'
    | 'numbered'
    | 'todo'
    | 'quote'
    | 'code'
    | 'table'
    | 'divider';
  text: string;
  checked?: boolean;
  rows?: string[][];
  language?: string;
  listStart?: number;
}

/**
 * Sanitizes external or internal clipboard HTML into structured JivanLekh inline text
 * and multi-block chunks, preserving bold, italic, underline, strikethrough, inline code,
 * links, font colors, highlight colors, and inline font sizes.
 */
export function clipboardHtmlToStoredBlocks(html: string): PastedClipboardBlock[] {
  if (!html || typeof document === 'undefined') return [];

  const tpl = document.createElement('template');
  tpl.innerHTML = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const serializeInlineChild = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent || '').replace(/\u200B/g, '');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (
      tag === 'script' ||
      tag === 'style' ||
      tag === 'meta' ||
      tag === 'link' ||
      tag === 'button' ||
      tag === 'svg' ||
      tag === 'noscript' ||
      tag === 'template' ||
      tag === 'select' ||
      tag === 'textarea' ||
      tag === 'nav'
    ) {
      return '';
    }
    if (tag === 'br') return '\n';

    if (tag === 'span' && el.hasAttribute('data-inline-math')) {
      const tex = (el.getAttribute('data-inline-math') || '').trim();
      return tex ? `$${tex}$` : '';
    }
    if (el.classList?.contains('katex')) {
      const ann = el.querySelector('annotation[encoding="application/x-tex"]');
      const tex = (ann?.textContent || '').trim();
      if (tex) return `$${tex}$`;
    }

    let inner = Array.from(el.childNodes).map(serializeInlineChild).join('');
    if (!inner) return '';

    // Semantic tags
    if (tag === 'strong' || tag === 'b') {
      inner = `**${inner}**`;
    } else if (tag === 'em' || tag === 'i') {
      inner = `*${inner}*`;
    } else if (tag === 'u') {
      inner = `<u>${inner}</u>`;
    } else if (tag === 's' || tag === 'strike' || tag === 'del') {
      inner = `~~${inner}~~`;
    } else if (tag === 'sup') {
      inner = `<sup>${inner}</sup>`;
    } else if (tag === 'sub') {
      inner = `<sub>${inner}</sub>`;
    } else if (tag === 'code') {
      if (inner.includes('\n') || inner.includes('`')) {
        // Avoid wrapping multi-line code or raw backtick fence tokens in broken inline backticks
        return inner;
      }
      inner = `\`${inner}\``;
    } else if (tag === 'a') {
      const safeHref = sanitizeHref(el.getAttribute('href') || '');
      inner = safeHref ? `[${inner}](${safeHref})` : inner;
    } else {
      // Check CSS font/text-decoration formatting on spans/font tags
      const fw = el.style?.fontWeight;
      if (fw && (fw === 'bold' || fw === 'bolder' || Number(fw) >= 600)) {
        inner = `**${inner}**`;
      }
      if (el.style?.fontStyle === 'italic') {
        inner = `*${inner}*`;
      }
      const td = `${el.style?.textDecoration || ''} ${el.style?.textDecorationLine || ''}`;
      if (td.includes('underline')) {
        inner = `<u>${inner}</u>`;
      }
      if (td.includes('line-through')) {
        inner = `~~${inner}~~`;
      }
    }

    // Highlight color (<mark> or background-color)
    const explicitBg = parseSafeEditorColorId(el.getAttribute('data-jl-bg'));
    const styleBg = parseCssColorToEditorColorId(el.style?.backgroundColor, 'bg');
    const resolvedBg = tag === 'mark' ? explicitBg ?? styleBg ?? 'yellow' : explicitBg ?? styleBg;
    if (resolvedBg) {
      inner =
        resolvedBg === 'yellow'
          ? `==${inner}==`
          : `<mark data-jl-bg="${resolvedBg}">${inner}</mark>`;
    }

    // Text color & font-size
    const explicitColor = parseSafeEditorColorId(el.getAttribute('data-jl-color'));
    const styleColor = parseCssColorToEditorColorId(el.style?.color, 'text');
    const resolvedColor = explicitColor ?? styleColor;

    const explicitFs = parseSafeFontSize(
      el.getAttribute('data-jl-fs') ? `${el.getAttribute('data-jl-fs')}px` : null
    );
    const styleFs = parseSafeFontSize(el.style?.fontSize);
    const resolvedFs = explicitFs ?? styleFs;

    if (resolvedColor !== null && resolvedFs !== null) {
      inner = `<span data-jl-color="${resolvedColor}" style="font-size:${resolvedFs}px">${inner}</span>`;
    } else if (resolvedColor !== null) {
      inner = `<span data-jl-color="${resolvedColor}">${inner}</span>`;
    } else if (resolvedFs !== null) {
      inner = `<span style="font-size:${resolvedFs}px">${inner}</span>`;
    }

    return inner;
  };

  const blocks: PastedClipboardBlock[] = [];
  let inlineBuffer = '';

  const flushInlineBuffer = () => {
    const cleaned = inlineBuffer.replace(/^\n+|\n+$/g, '');
    if (cleaned.trim()) {
      for (const line of cleaned.split('\n')) {
        if (line.trim()) {
          blocks.push({ type: 'paragraph', text: line });
        }
      }
    }
    inlineBuffer = '';
  };

  const serializeTableCell = (cellEl: HTMLElement): string => {
    const parts: string[] = [];
    for (const child of Array.from(cellEl.childNodes)) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const tag = (child as HTMLElement).tagName.toLowerCase();
        if (tag === 'p' || tag === 'div' || tag === 'li') {
          const inner = Array.from(child.childNodes).map(serializeInlineChild).join('').trim();
          if (inner) parts.push(inner);
          continue;
        }
      }
      const txt = serializeInlineChild(child);
      if (txt) parts.push(txt);
    }
    return parts
      .join('\n')
      .replace(/[ \t]*\n[ \t]*/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  };

  const extractListItems = (listEl: HTMLElement, isOrdered: boolean) => {
    const startAttr = isOrdered ? Number(listEl.getAttribute('start') || '1') : 1;
    let firstOrderedPending = isOrdered && Number.isFinite(startAttr) && startAttr > 1;
    for (const li of Array.from(listEl.children)) {
      if (li.tagName.toLowerCase() !== 'li') continue;
      const checkbox = li.querySelector<HTMLInputElement>(
        ':scope > input[type="checkbox"], :scope > p > input[type="checkbox"]'
      );
      const inlineNodes: Node[] = [];
      const nestedBlocks: HTMLElement[] = [];

      const NESTED_LI_BLOCK_SELECTOR =
        'ul, ol, pre, table, blockquote, code-block, ms-code-block';

      for (const child of Array.from(li.childNodes)) {
        if (child === checkbox) continue;
        if (child.nodeType === Node.ELEMENT_NODE) {
          const cEl = child as HTMLElement;
          const cTag = cEl.tagName.toLowerCase();
          if (
            cTag === 'ul' ||
            cTag === 'ol' ||
            cTag === 'pre' ||
            cTag === 'table' ||
            cTag === 'blockquote' ||
            cTag === 'code-block' ||
            cTag === 'ms-code-block' ||
            cTag === 'figure' ||
            cEl.classList?.contains('code-block')
          ) {
            nestedBlocks.push(cEl);
            continue;
          }
          if (cEl.querySelector(NESTED_LI_BLOCK_SELECTOR) !== null) {
            nestedBlocks.push(cEl);
            continue;
          }
          if (cTag === 'p' || cTag === 'div') {
            // Regular <p>/<div> inside <li> without nested block structures: serialize its children inline
            for (const n of Array.from(cEl.childNodes)) {
              if (n !== checkbox) inlineNodes.push(n);
            }
            continue;
          }
        }
        inlineNodes.push(child);
      }

      const text = inlineNodes
        .map(serializeInlineChild)
        .join('')
        .replace(/^\n+|\n+$/g, '')
        .trim();

      if (checkbox) {
        blocks.push({ type: 'todo', checked: checkbox.checked, text });
      } else if (text) {
        const listStart = firstOrderedPending ? startAttr : undefined;
        if (isOrdered) firstOrderedPending = false;
        blocks.push({
          type: isOrdered ? 'numbered' : 'bullet',
          text,
          ...(listStart ? { listStart } : {}),
        });
      }

      for (const nested of nestedBlocks) {
        const nTag = nested.tagName.toLowerCase();
        if (nTag === 'ul' || nTag === 'ol') {
          extractListItems(nested, nTag === 'ol');
        } else {
          walkBlockNodes(nested.parentElement === li ? { childNodes: [nested] } as unknown as Node : nested);
        }
      }
    }
  };

  const KNOWN_CODE_LANG_LABELS = new Set([
    'text',
    'txt',
    'plain',
    'plain text',
    'plaintext',
    'markdown',
    'md',
    'bash',
    'sh',
    'shell',
    'zsh',
    'json',
    'xml',
    'html',
    'css',
    'javascript',
    'js',
    'typescript',
    'ts',
    'python',
    'py',
    'sql',
    'yaml',
    'yml',
    'diff',
    'java',
    'c',
    'cpp',
    'c++',
    'csharp',
    'c#',
    'go',
    'rust',
    'php',
    'ruby',
    'swift',
    'kotlin',
    'dart',
    'code',
    'code snippet',
  ]);

  const IGNORED_BLOCK_TAGS = new Set([
    'script',
    'style',
    'meta',
    'link',
    'button',
    'svg',
    'noscript',
    'template',
    'select',
    'textarea',
    'nav',
  ]);

  const BLOCK_DESCENDANT_SELECTOR =
    'pre, table, ul, ol, h1, h2, h3, h4, h5, h6, blockquote, hr, p, div, li, section, article, figure, aside, details, code-block, ms-code-block';

  const extractCodeLanguage = (preEl: HTMLElement): string | undefined => {
    const codeEl = preEl.querySelector('code');
    const cls = `${preEl.className || ''} ${codeEl?.className || ''}`;
    const langMatch = /(?:language-|lang-)([a-zA-Z0-9_+#.-]+)/i.exec(cls);
    return langMatch ? langMatch[1].toLowerCase() : undefined;
  };

  const extractCodeText = (el: HTMLElement): string => {
    const clone = el.cloneNode(true) as HTMLElement;
    clone
      .querySelectorAll('button, svg, [aria-hidden="true"]')
      .forEach((n) => n.remove());
    clone.querySelectorAll('br').forEach((br) => {
      br.replaceWith(document.createTextNode('\n'));
    });
    return (clone.textContent || '')
      .replace(/\u200B/g, '')
      .replace(/\r\n/g, '\n')
      .replace(/^\n+|\n+$/g, '');
  };

  const walkBlockNodes = (parent: Node) => {
    for (const child of Array.from(parent.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const txt = (child.textContent || '').replace(/\u200B/g, '');
        if (txt.trim() || inlineBuffer) {
          inlineBuffer += txt;
        }
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;

      const el = child as HTMLElement;
      const tag = el.tagName.toLowerCase();
      if (IGNORED_BLOCK_TAGS.has(tag)) {
        continue;
      }

      // Recognize dedicated code-block wrapper elements (e.g. Gemini <code-block>, AI Studio <ms-code-block>, ChatGPT/Notion code containers)
      if (
        (tag === 'code-block' ||
          tag === 'ms-code-block' ||
          tag === 'figure' ||
          el.classList?.contains('code-block')) &&
        el.querySelector('pre')
      ) {
        const preEl = el.querySelector('pre') as HTMLElement;
        flushInlineBuffer();
        let lang = extractCodeLanguage(preEl);
        if (!lang) {
          // Check if wrapper has a language label outside <pre>
          const labelClone = el.cloneNode(true) as HTMLElement;
          labelClone.querySelectorAll('pre, button, svg').forEach((n) => n.remove());
          const headerTxt = (labelClone.textContent || '').trim().toLowerCase();
          if (headerTxt && KNOWN_CODE_LANG_LABELS.has(headerTxt)) {
            lang = headerTxt === 'plain text' ? 'plaintext' : headerTxt;
          }
        }
        const codeTxt = extractCodeText(preEl);
        blocks.push({
          type: 'code',
          text: codeTxt,
          ...(lang && lang !== 'code' && lang !== 'code snippet'
            ? { language: lang }
            : {}),
        });
        continue;
      }

      if (tag === 'table') {
        flushInlineBuffer();
        const rows: string[][] = [];
        const trs = Array.from(el.querySelectorAll('tr'));
        for (const tr of trs) {
          const cells = Array.from(tr.children).filter((c) => {
            const ct = c.tagName.toLowerCase();
            return ct === 'th' || ct === 'td';
          }) as HTMLElement[];
          if (cells.length === 0) continue;
          rows.push(cells.map(serializeTableCell));
        }
        if (rows.length > 0) {
          const maxCols = Math.max(...rows.map((r) => r.length), 1);
          const normalizedRows = rows.map((r) =>
            r.length < maxCols ? [...r, ...Array(maxCols - r.length).fill('')] : r
          );
          blocks.push({ type: 'table', text: '', rows: normalizedRows });
        }
        continue;
      }

      if (tag === 'ul' || tag === 'ol') {
        flushInlineBuffer();
        extractListItems(el, tag === 'ol');
        continue;
      }

      if (tag === 'hr') {
        flushInlineBuffer();
        blocks.push({ type: 'divider', text: '' });
        continue;
      }

      if (tag === 'pre') {
        flushInlineBuffer();
        const lang = extractCodeLanguage(el);
        blocks.push({
          type: 'code',
          text: extractCodeText(el),
          ...(lang ? { language: lang } : {}),
        });
        continue;
      }

      // Standalone multi-line <code> block without <pre>
      if (tag === 'code' && (el.textContent || '').includes('\n')) {
        flushInlineBuffer();
        const cls = el.className || '';
        const langMatch = /(?:language-|lang-)([a-zA-Z0-9_+#.-]+)/i.exec(cls);
        blocks.push({
          type: 'code',
          text: extractCodeText(el),
          ...(langMatch ? { language: langMatch[1].toLowerCase() } : {}),
        });
        continue;
      }

      if (tag === 'blockquote') {
        flushInlineBuffer();
        const lines: string[] = [];
        const extractQuoteParts = (container: HTMLElement) => {
          for (const qChild of Array.from(container.childNodes)) {
            if (qChild.nodeType === Node.ELEMENT_NODE) {
              const qEl = qChild as HTMLElement;
              const qTag = qEl.tagName.toLowerCase();
              if (qTag === 'ul' || qTag === 'ol') {
                for (const li of Array.from(qEl.children)) {
                  const t = Array.from(li.childNodes).map(serializeInlineChild).join('').trim();
                  if (t) lines.push(`• ${t}`);
                }
                continue;
              }
              if (qTag === 'p' || qTag === 'div') {
                const t = Array.from(qEl.childNodes).map(serializeInlineChild).join('').trim();
                if (t) lines.push(t);
                continue;
              }
            }
            const t = serializeInlineChild(qChild).trim();
            if (t) lines.push(t);
          }
        };
        extractQuoteParts(el);
        for (const ql of lines) {
          blocks.push({ type: 'quote', text: ql });
        }
        continue;
      }

      if (/^h[1-6]$/.test(tag)) {
        flushInlineBuffer();
        const text = Array.from(el.childNodes).map(serializeInlineChild).join('').trim();
        if (text) {
          blocks.push({ type: tag as PastedClipboardBlock['type'], text });
        }
        continue;
      }

      if (tag === 'li') {
        flushInlineBuffer();
        const text = Array.from(el.childNodes).map(serializeInlineChild).join('').trim();
        if (text) blocks.push({ type: 'bullet', text });
        continue;
      }

      // Deep check: ANY container (including custom web components, <span>, <div>, <p>, <section>, <figure>, etc.)
      // that contains block descendants MUST be traversed recursively instead of flattened into inlineBuffer!
      if (el.querySelector(BLOCK_DESCENDANT_SELECTOR) !== null) {
        flushInlineBuffer();
        walkBlockNodes(el);
        continue;
      }

      if (
        tag === 'p' ||
        tag === 'div' ||
        tag === 'section' ||
        tag === 'article' ||
        tag === 'header' ||
        tag === 'main' ||
        tag === 'aside' ||
        tag === 'figure'
      ) {
        flushInlineBuffer();
        if (
          el.children.length === 1 &&
          el.children[0].tagName.toLowerCase() === 'code' &&
          (el.children[0].textContent || '').includes('\n') &&
          (el.textContent || '').trim() === (el.children[0].textContent || '').trim()
        ) {
          const codeChild = el.children[0] as HTMLElement;
          const langMatch = /(?:language-|lang-)([a-zA-Z0-9_+#.-]+)/i.exec(
            codeChild.className || ''
          );
          blocks.push({
            type: 'code',
            text: extractCodeText(codeChild),
            ...(langMatch ? { language: langMatch[1].toLowerCase() } : {}),
          });
          continue;
        }
        const text = Array.from(el.childNodes).map(serializeInlineChild).join('').replace(/\n+$/g, '');
        if (text.trim()) {
          blocks.push({ type: 'paragraph', text });
        }
        continue;
      }

      inlineBuffer += serializeInlineChild(el);
    }
  };

  walkBlockNodes(tpl.content);
  flushInlineBuffer();

  // Post-pass 1: Absorb stray code-block header labels (e.g. a lone "markdown" / "text" / "Copy code" paragraph right before a code block)
  const cleanedBlocks: PastedClipboardBlock[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const cur = blocks[i];
    const next = blocks[i + 1];
    if (cur.type === 'paragraph' && next?.type === 'code') {
      const t = cur.text.trim().toLowerCase();
      if (
        t === 'copy code' ||
        t === 'copy' ||
        KNOWN_CODE_LANG_LABELS.has(t)
      ) {
        if (!next.language && KNOWN_CODE_LANG_LABELS.has(t) && t !== 'code' && t !== 'code snippet') {
          next.language = t === 'plain text' ? 'plaintext' : t;
        }
        continue;
      }
    }
    cleanedBlocks.push(cur);
  }

  // Post-pass 2: Collapse fenced ``` ... ``` paragraph runs (when web HTML wrapped raw markdown fences in <p> tags)
  const finalBlocks: PastedClipboardBlock[] = [];
  let idx = 0;
  while (idx < cleanedBlocks.length) {
    const blk = cleanedBlocks[idx];
    if (blk.type === 'paragraph') {
      const t = blk.text.trim();
      const openFence = /^(`{3,}|~{3,})(.*)$/.exec(t);
      if (openFence && !(openFence[1][0] === '`' && openFence[2].includes('`'))) {
        const fChar = openFence[1][0];
        const fLen = openFence[1].length;
        const lang = openFence[2].trim();
        const closeRe = new RegExp(`^${fChar}{${fLen},}\\s*$`);
        let closeIdx = -1;
        for (let j = idx + 1; j < cleanedBlocks.length; j++) {
          if (
            cleanedBlocks[j].type === 'paragraph' &&
            closeRe.test(cleanedBlocks[j].text.trim())
          ) {
            closeIdx = j;
            break;
          }
        }
        if (closeIdx > idx) {
          const codeText = cleanedBlocks
            .slice(idx + 1, closeIdx)
            .map((b) => b.text)
            .join('\n');
          finalBlocks.push({
            type: 'code',
            text: codeText,
            ...(lang ? { language: lang } : {}),
          });
          idx = closeIdx + 1;
          continue;
        }
        // CommonMark §4.5: an unclosed fenced code block extends to the end of the document
        if (closeIdx === -1 && idx + 1 < cleanedBlocks.length) {
          const codeText = cleanedBlocks
            .slice(idx + 1)
            .map((b) => b.text)
            .join('\n');
          finalBlocks.push({
            type: 'code',
            text: codeText,
            ...(lang ? { language: lang } : {}),
          });
          idx = cleanedBlocks.length;
          continue;
        }
      }
    }
    finalBlocks.push(blk);
    idx++;
  }

  return finalBlocks;
}

