/**
 * Lightweight, zero-dependency inline markdown/HTML stripper extracted from
 * `inlineRichText.ts` so `NoteList` and `Sidebar` never pull the 95 KB editor
 * parser or block/canvas type modules into the main bundle.
 */

const INLINE_STRIP_FAST_RE = /[\u200B<*$~=`\[]/;

export function looksLikeInlineMathLite(expr: string): boolean {
  const trimmed = (expr || '').trim();
  if (!trimmed || trimmed.includes('\n')) return false;
  if (/^\s|\s$/.test(expr)) return false;
  if (/^\d+(?:[.,]\d+)?$/.test(trimmed)) return false;
  if (
    /^\d+(?:[.,]\d+)?\s+[a-zA-Z]/.test(trimmed) &&
    !/[\\^_{}=+\-*/<>|()]/.test(trimmed)
  ) {
    return false;
  }
  return /[a-zA-Z\\^_{}=+\-*/<>|∑∫√π]/.test(trimmed);
}

/**
 * Strips inline formatting tags & markdown markers to get clean plain text
 * for note list previews, sidebar display, slash commands, TOC, and word counts.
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
      looksLikeInlineMathLite(expr) ? `${lead}${expr}` : m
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
