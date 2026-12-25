/**
 * Minimal zero-dependency helpers for JivanOS inline block link markers (`<!--jl:lk_xxxxxxxxxx-->`).
 * Kept isolated so BlockEditor, NoteList, workers, and metadataIndex can strip/detect markers
 * without pulling the JivanOS handoff builder into the main bundle.
 */

export const LINK_ID_RE = /^lk_[a-z0-9]{10}$/;

export const TRAILING_LINK_MARKER_RE = /\s*<!--jl:(lk_[a-z0-9]{10})-->\s*$/;

export const ANY_LINK_MARKER_RE = /[ \t]*<!--jl:lk_[a-z0-9]{10}-->/g;

export const LINK_MARKER_FAST_CHAR = '<!--jl:';

const LINK_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

export const ALLOWED_LINK_BLOCK_TYPES = new Set([
  'todo',
  'bullet',
  'numbered',
  'paragraph',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
]);

export function isValidLinkId(value: string | null | undefined): value is string {
  return typeof value === 'string' && LINK_ID_RE.test(value);
}

export function generateLinkId(): string {
  const bytes = new Uint8Array(10);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 10; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let suffix = '';
  for (let i = 0; i < 10; i++) {
    suffix += LINK_ALPHABET[bytes[i] % LINK_ALPHABET.length];
  }
  return `lk_${suffix}`;
}

export function extractTrailingLinkMarker(firstLine: string): {
  text: string;
  linkId?: string;
} {
  if (!firstLine || firstLine.indexOf(LINK_MARKER_FAST_CHAR) === -1) {
    return { text: firstLine };
  }
  const m = TRAILING_LINK_MARKER_RE.exec(firstLine);
  if (!m) {
    return { text: firstLine };
  }
  return {
    text: firstLine.slice(0, m.index).replace(/[ \t]+$/, ''),
    linkId: m[1],
  };
}

export function stripLinkMarkers(text: string): string {
  if (!text || text.indexOf(LINK_MARKER_FAST_CHAR) === -1) {
    return text;
  }
  return text.replace(ANY_LINK_MARKER_RE, '');
}

export function attachLinkMarker(firstLine: string, linkId?: string): string {
  if (!isValidLinkId(linkId)) return firstLine;
  const clean = stripLinkMarkers(firstLine).replace(/[ \t]+$/, '');
  return clean ? `${clean} <!--jl:${linkId}-->` : `<!--jl:${linkId}-->`;
}

const VALID_INCOMING_REF_RE = /^[a-zA-Z0-9._:@/-]+$/;
const MAX_INCOMING_REF_LEN = 128;

export interface ParsedIncomingNoteLink {
  noteId: string;
  linkId?: string;
}

/**
 * Safely extracts `{ noteId, linkId? }` from incoming deep links or URL query strings:
 * - `?note=<noteId>&block=<LINKID>`
 * - `jivanlekh://open?note=<noteId>&block=<LINKID>`
 * - `https://jivanlekh.app/?note=<noteId>&block=<LINKID>`
 */
export function parseIncomingNoteLink(
  rawInput: string | null | undefined
): ParsedIncomingNoteLink | null {
  const raw = (rawInput || '').trim();
  if (!raw) return null;

  let searchParams: URLSearchParams | null = null;
  if (raw.startsWith('?')) {
    searchParams = new URLSearchParams(raw);
  } else {
    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      return null;
    }
    const proto = parsed.protocol.toLowerCase();
    if (proto === 'jivanlekh:') {
      const target = `${parsed.hostname}${parsed.pathname}`
        .replace(/^\/+|\/+$/g, '')
        .toLowerCase();
      if (target && target !== 'open') {
        return null;
      }
      searchParams = parsed.searchParams;
    } else if (proto === 'https:' || proto === 'http:') {
      searchParams = parsed.searchParams;
    } else {
      return null;
    }
  }

  if (!searchParams) return null;
  const noteId = (searchParams.get('note') || '').trim();
  if (
    !noteId ||
    noteId.length > MAX_INCOMING_REF_LEN ||
    !VALID_INCOMING_REF_RE.test(noteId)
  ) {
    return null;
  }

  const rawBlock = (searchParams.get('block') || '').trim();
  let linkId: string | undefined;
  if (rawBlock) {
    if (
      LINK_ID_RE.test(rawBlock) ||
      (rawBlock.length <= MAX_INCOMING_REF_LEN && VALID_INCOMING_REF_RE.test(rawBlock))
    ) {
      linkId = rawBlock;
    }
  }

  return linkId ? { noteId, linkId } : { noteId };
}
