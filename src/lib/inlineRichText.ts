export type InlineMarkKind =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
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

function sanitizeHref(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^(https?:\/\/|mailto:)/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function parseSafeFontSize(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const m = /^\s*(\d{1,2})(?:\.\d+)?px\s*$/i.exec(raw);
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num) || num < 8 || num > 64) return null;
  return Math.round(num);
}

/**
 * Strips inline formatting tags & markdown markers to get clean plain text
 * for slash commands, markdown shortcuts, TOC display, and word count.
 */
export function stripInlineFormatting(input: string): string {
  if (!input) return '';
  return input
    .replace(/\u200B/g, '')
    .replace(/<\/?(?:span|u|strong|b|em|i|s|del|mark|code|a)(?:\s[^>]*)?>/gi, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/==([^=]+)==/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+|mailto:[^)]+)\)/gi, '$1');
}

/**
 * Converts stored inline markdown + safe inline HTML (e.g. <span style="font-size:22px">, <u>)
 * into strictly sanitized HTML safe for rendering inside RichTextBlock.
 */
export function markdownInlineToSafeHtml(raw: string): string {
  if (!raw) return '';

  // Step 1: Parse via an inert DOM container if angle brackets exist, or escape pure text
  const tokens: string[] = [];
  const stash = (html: string): string => {
    const idx = tokens.length;
    tokens.push(html);
    return `\uE000T${idx}\uE001`;
  };

  // Preserve safe inline HTML tags before escaping remaining angle brackets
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
    if (tag === 'strong' || tag === 'b') return inner ? `<strong>${inner}</strong>` : '';
    if (tag === 'em' || tag === 'i') return inner ? `<em>${inner}</em>` : '';
    if (tag === 'u') return inner ? `<u>${inner}</u>` : '';
    if (tag === 's' || tag === 'strike' || tag === 'del') return inner ? `<s>${inner}</s>` : '';
    if (tag === 'mark') return inner ? `<mark>${inner}</mark>` : '';
    if (tag === 'code') return inner ? `<code>${inner}</code>` : '';
    if (tag === 'a') {
      const safeHref = sanitizeHref(el.getAttribute('href') || '');
      if (!safeHref) return inner;
      return `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">${inner || escapeHtml(safeHref)}</a>`;
    }
    if (tag === 'span') {
      const fs =
        parseSafeFontSize(el.style.fontSize) ??
        parseSafeFontSize(el.getAttribute('data-jl-fs') ? `${el.getAttribute('data-jl-fs')}px` : null);
      if (fs !== null && inner) {
        return `<span data-jl-fs="${fs}" style="font-size:${fs}px">${inner}</span>`;
      }
      return inner;
    }

    // Any unrecognized tag: keep only sanitized child content
    return inner;
  };

  // First stash safe HTML tags by parsing in an inert template element
  let htmlWithTags: string;
  if (raw.includes('<') && typeof document !== 'undefined') {
    const template = document.createElement('template');
    // Only allow our tiny whitelist of known inline tags to be parsed as HTML; escape any other '<'
    const preSafe = raw.replace(
      /<(?!\/?(?:span|u|strong|b|em|i|s|strike|del|mark|code|a|br)(?:\s|>|\/))/gi,
      '&lt;'
    );
    template.innerHTML = preSafe;
    htmlWithTags = Array.from(template.content.childNodes).map(sanitizeTree).join('');
  } else {
    htmlWithTags = escapeHtml(raw);
  }

  // Temporarily hide HTML tags while converting inline markdown markers inside text segments
  const shielded = htmlWithTags.replace(/<[^>]+>/g, (tag) => stash(tag));

  let formatted = shielded
    // Inline code `code`
    .replace(/`([^`\n]+)`/g, (_, code) => stash(`<code>${code}</code>`))
    // Links [text](https://...)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|mailto:[^)\s]+)\)/gi, (_, label, url) => {
      const safeHref = sanitizeHref(url);
      if (!safeHref) return label;
      return stash(
        `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">${label}</a>`
      );
    })
    // Bold **text**
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    // Highlight ==text==
    .replace(/==([^=\n]+)==/g, '<mark>$1</mark>')
    // Strikethrough ~~text~~
    .replace(/~~([^~\n]+)~~/g, '<s>$1</s>')
    // Italic *text* (avoid matching inside words or empty)
    .replace(/(^|[^\w*])\*([^*\n]+)\*(?!\w)/g, '$1<em>$2</em>')
    // Preserve explicit line breaks
    .replace(/\n/g, '<br>');

  // Restore stashed tags (may be nested one level)
  let guard = 0;
  while (formatted.includes('\uE000T') && guard < 5) {
    formatted = formatted.replace(/\uE000T(\d+)\uE001/g, (_, idx) => tokens[Number(idx)] ?? '');
    guard++;
  }

  return formatted;
}

/**
 * Serializes a RichTextBlock contentEditable DOM element back into clean,
 * portable stored text (Markdown + <span style="font-size:Npx"> + <u>).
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

    const inner = Array.from(el.childNodes).map(serializeNode).join('');
    if (!inner) return '';

    if (tag === 'strong' || tag === 'b') return `**${inner}**`;
    if (tag === 'em' || tag === 'i') return `*${inner}*`;
    if (tag === 'u') return `<u>${inner}</u>`;
    if (tag === 's' || tag === 'strike' || tag === 'del') return `~~${inner}~~`;
    if (tag === 'mark') return `==${inner}==`;
    if (tag === 'code') return `\`${inner}\``;
    if (tag === 'a') {
      const safeHref = sanitizeHref(el.getAttribute('href') || '');
      return safeHref ? `[${inner}](${safeHref})` : inner;
    }
    if (tag === 'span') {
      const fs =
        parseSafeFontSize(el.style.fontSize) ??
        parseSafeFontSize(el.getAttribute('data-jl-fs') ? `${el.getAttribute('data-jl-fs')}px` : null);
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
    /<\/span><span style="font-size:(\d{1,2})px">/g,
    (match, _size, offset, full) => {
      // Only merge if the preceding opening span matches the same size
      const before = full.slice(0, offset);
      const lastOpen = before.lastIndexOf('<span style="font-size:');
      if (lastOpen >= 0) {
        const openMatch = /^<span style="font-size:(\d{1,2})px">/.exec(before.slice(lastOpen));
        if (openMatch && openMatch[1] === _size) {
          return '';
        }
      }
      return match;
    }
  );

  // Strip a single trailing browser-inserted newline <br>
  if (out.endsWith('\n') && root.lastChild?.nodeName === 'BR') {
    out = out.slice(0, -1);
  }
  return out;
}

/**
 * Finds the nearest ancestor font-size span inside `root`.
 */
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

/**
 * Reads the active font size (in px) at the current DOM selection inside `root`.
 */
export function readSelectionFontSize(root: HTMLElement, fallbackPx: number): number {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return fallbackPx;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return fallbackPx;

  const span = findClosestFontSizeSpan(range.startContainer, root);
  if (span) {
    const fs =
      parseSafeFontSize(span.style.fontSize) ??
      parseSafeFontSize(span.dataset.jlFs ? `${span.dataset.jlFs}px` : null);
    if (fs !== null) return fs;
  }

  const el =
    range.startContainer.nodeType === Node.ELEMENT_NODE
      ? (range.startContainer as HTMLElement)
      : range.startContainer.parentElement;
  if (el && root.contains(el)) {
    const computed = parseFloat(window.getComputedStyle(el).fontSize);
    if (Number.isFinite(computed) && computed >= 8 && computed <= 64) {
      return Math.round(computed);
    }
  }
  return fallbackPx;
}

/**
 * Removes nested font-size styles from spans inside a fragment so we never create
 * redundant nested font-size spans when changing the size of already-sized text.
 */
function stripNestedFontSizes(container: DocumentFragment | HTMLElement) {
  const spans = Array.from(container.querySelectorAll('span'));
  for (const sp of spans) {
    sp.style.removeProperty('font-size');
    delete sp.dataset.jlFs;
    if (!sp.getAttribute('style')?.trim() && sp.attributes.length === 0) {
      const parent = sp.parentNode;
      if (parent) {
        while (sp.firstChild) parent.insertBefore(sp.firstChild, sp);
        parent.removeChild(sp);
      }
    }
  }
}

function cleanupEmptySpans(root: HTMLElement, keepSpan?: HTMLElement | null) {
  const spans = Array.from(root.querySelectorAll('span'));
  for (const sp of spans) {
    if (sp === keepSpan) continue;
    const text = (sp.textContent || '').replace(/\u200B/g, '');
    if (text === '' && !sp.querySelector('br')) {
      sp.remove();
    }
  }
}

/**
 * Applies `sizePx` ONLY to the currently selected word/alphabets/numbers inside `root`,
 * OR (when caret is collapsed) prepares a live typing span at the exact caret position
 * so the next characters typed render at `sizePx` without altering existing text or other blocks.
 */
export function applyFontSizeAtSelection(
  root: HTMLElement,
  sizePx: number,
  savedRange?: Range | null
): boolean {
  const clamped = Math.min(48, Math.max(8, Math.round(sizePx)));
  const sel = window.getSelection();
  if (!sel) return false;

  let range: Range | null = null;
  if (sel.rangeCount > 0) {
    const current = sel.getRangeAt(0);
    if (root.contains(current.commonAncestorContainer)) {
      range = current.cloneRange();
    }
  }
  if (!range && savedRange && root.contains(savedRange.commonAncestorContainer)) {
    range = savedRange.cloneRange();
  }
  if (!range) {
    // Fallback: place caret at end of this focused block so upcoming typing gets the size
    range = document.createRange();
    range.selectNodeContents(root);
    range.collapse(false);
  }

  root.focus();

  // CASE 1: Non-collapsed selection -> resize ONLY the selected characters/words/numbers
  if (!range.collapsed) {
    const enclosingSpan = findClosestFontSizeSpan(range.commonAncestorContainer, root);
    if (
      enclosingSpan &&
      enclosingSpan.textContent?.replace(/\u200B/g, '') ===
        range.toString().replace(/\u200B/g, '')
    ) {
      // Entire enclosing font-size span is selected -> update it cleanly in place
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

    // If we extracted from the middle of an existing font-size span, split cleanly so the new span is a sibling
    const parentSizeSpan = findClosestFontSizeSpan(range.startContainer, root);
    if (parentSizeSpan && parentSizeSpan.parentNode) {
      const afterRange = document.createRange();
      afterRange.setStart(range.startContainer, range.startOffset);
      afterRange.setEnd(parentSizeSpan, parentSizeSpan.childNodes.length);
      const afterContent = afterRange.extractContents();

      const parentNode = parentSizeSpan.parentNode;
      const insertRef = parentSizeSpan.nextSibling;

      // Insert the newly sized span right after the "before" portion
      parentNode.insertBefore(span, insertRef);

      // Re-insert any remaining "after" text with the original parent span's size
      if ((afterContent.textContent || '').replace(/\u200B/g, '').length > 0) {
        const trailingSpan = document.createElement('span');
        trailingSpan.style.fontSize = parentSizeSpan.style.fontSize;
        if (parentSizeSpan.dataset.jlFs) {
          trailingSpan.dataset.jlFs = parentSizeSpan.dataset.jlFs;
        }
        trailingSpan.appendChild(afterContent);
        parentNode.insertBefore(trailingSpan, span.nextSibling);
      }

      // Remove original span if it's now empty
      if ((parentSizeSpan.textContent || '').replace(/\u200B/g, '') === '') {
        parentSizeSpan.remove();
      }
    } else {
      range.insertNode(span);
    }

    cleanupEmptySpans(root, span);

    // Keep the exact resized word/digits selected so user can press + / - repeatedly
    const nextRange = document.createRange();
    nextRange.selectNodeContents(span);
    sel.removeAllRanges();
    sel.addRange(nextRange);
    return true;
  }

  // CASE 2: Collapsed caret -> apply font size to what the user is ABOUT TO TYPE
  const existingSpan = findClosestFontSizeSpan(range.startContainer, root);

  // Subcase 2a: Already sitting inside an empty ZWSP typing anchor -> update its size in place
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

  // Create fresh typing span with ZWSP anchor so upcoming keystrokes inherit `clamped` px
  const typingSpan = document.createElement('span');
  typingSpan.dataset.jlFs = String(clamped);
  typingSpan.style.fontSize = `${clamped}px`;
  const zwspNode = document.createTextNode(ZWSP);
  typingSpan.appendChild(zwspNode);

  if (existingSpan && existingSpan.parentNode) {
    // Split existing font-size span at caret so typing continues cleanly at the new size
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
      trailingSpan.appendChild(afterContent);
      parentNode.insertBefore(trailingSpan, typingSpan.nextSibling);
    }

    if ((existingSpan.textContent || '').replace(/\u200B/g, '') === '') {
      existingSpan.remove();
    }
  } else {
    range.insertNode(typingSpan);
  }

  cleanupEmptySpans(root, typingSpan);

  // Place collapsed caret right after ZWSP inside the new typing span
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
  const sel = window.getSelection();
  if (!sel) return false;

  let range: Range | null = null;
  if (sel.rangeCount > 0) {
    const cur = sel.getRangeAt(0);
    if (root.contains(cur.commonAncestorContainer)) {
      range = cur.cloneRange();
    }
  }
  if (!range && savedRange && root.contains(savedRange.commonAncestorContainer)) {
    range = savedRange.cloneRange();
  }
  if (!range) {
    range = document.createRange();
    range.selectNodeContents(root);
    range.collapse(false);
  }

  root.focus();

  const tagMap: Record<InlineMarkKind, string> = {
    bold: 'strong',
    italic: 'em',
    underline: 'u',
    strike: 's',
    highlight: 'mark',
    code: 'code',
    link: 'a',
  };
  const targetTag = tagMap[kind];

  // Check if selection is already inside the same mark -> unwrap to toggle off
  const checkAncestor = (node: Node | null): HTMLElement | null => {
    let cur: Node | null = node;
    while (cur && cur !== root) {
      if (cur instanceof HTMLElement && cur.tagName.toLowerCase() === targetTag) {
        return cur;
      }
      cur = cur.parentNode;
    }
    return null;
  };

  const existingMark = checkAncestor(range.commonAncestorContainer);
  if (existingMark && !range.collapsed && existingMark.parentNode) {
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

  const wrapper = document.createElement(targetTag);
  if (kind === 'link') {
    wrapper.setAttribute('href', 'https://');
    wrapper.setAttribute('target', '_blank');
    wrapper.setAttribute('rel', 'noopener noreferrer');
  }

  if (!range.collapsed) {
    const frag = range.extractContents();
    wrapper.appendChild(frag);
    range.insertNode(wrapper);
    const nextRange = document.createRange();
    nextRange.selectNodeContents(wrapper);
    sel.removeAllRanges();
    sel.addRange(nextRange);
    return true;
  }

  // Collapsed caret -> insert live typing anchor for next words
  const textNode = document.createTextNode(kind === 'link' ? 'link' : ZWSP);
  wrapper.appendChild(textNode);
  range.insertNode(wrapper);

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
