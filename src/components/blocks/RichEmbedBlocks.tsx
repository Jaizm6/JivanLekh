import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import rough from 'roughjs';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  GitBranch,
  Globe,
  ListTree,
  Lock,
  Maximize2,
  Minimize2,
  Pencil,
  PenTool,
  Share2,
  Sparkles,
  Unlock,
} from 'lucide-react';
import { normalizeUserUrl, stripInlineFormatting } from '../../lib/inlineRichText';
import {
  type ExternalPdfReaderOptionId,
  launchExternalPdfTarget,
} from '../../lib/nativeBridge';
import { convertMermaidToExcaliElements } from './excaliself/types';
import { SimpleFlowchartBuilder } from './SimpleFlowchartBuilder';
import { CanvasPreviewLock } from './CanvasPreviewLock';
import { FloatingPortalMenu } from '../ui/FloatingPortalMenu';
import { InlineFloatingControls, InlineFloatingTitle } from './InlineBlockChrome';

const MERMAID_TITLE_RE = /^%%\s*title:\s*(.+)$/i;
const MERMAID_INLINE_ZEN_RE = /^%%\s*inlineZen:\s*true$/i;

function extractMermaidMeta(raw: string): { title: string; inlineZen: boolean; body: string } {
  const lines = (raw || '').split('\n');
  let title = '';
  let inlineZen = false;
  let i = 0;
  while (i < lines.length && i < 3) {
    const trimmed = lines[i].trim();
    const tm = trimmed.match(MERMAID_TITLE_RE);
    if (tm) {
      title = tm[1].trim();
      i++;
      continue;
    }
    if (MERMAID_INLINE_ZEN_RE.test(trimmed)) {
      inlineZen = true;
      i++;
      continue;
    }
    break;
  }
  return { title, inlineZen, body: lines.slice(i).join('\n') };
}

function withMermaidMeta(bodyOrRaw: string, nextTitle: string, inlineZen: boolean): string {
  const { body } = extractMermaidMeta(bodyOrRaw);
  const headers: string[] = [];
  const cleanTitle = nextTitle.trim();
  if (cleanTitle) headers.push(`%% title: ${cleanTitle}`);
  if (inlineZen) headers.push('%% inlineZen: true');
  return headers.length > 0 ? `${headers.join('\n')}\n${body}` : body;
}

function extractMermaidCustomTitle(raw: string): { title: string; body: string } {
  const { title, body } = extractMermaidMeta(raw);
  return { title, body };
}

function withMermaidCustomTitle(raw: string, nextTitle: string): string {
  const { inlineZen } = extractMermaidMeta(raw);
  return withMermaidMeta(raw, nextTitle, inlineZen);
}

// ============================================================================
// 1. INLINE TABLE OF CONTENTS BLOCK (:::toc)
// ============================================================================
export interface InlineTocHeadingItem {
  id: string;
  level: number;
  text: string;
}

const HEADING_COLORS: Record<number, string> = {
  1: '#e11d48',
  2: '#ea580c',
  3: '#d97706',
  4: '#059669',
  5: '#0284c7',
  6: '#7c3aed',
};

export function InlineTocBlock({
  headings,
  onSelectHeading,
}: {
  headings: InlineTocHeadingItem[];
  onSelectHeading: (text: string) => void;
}) {
  const [minimized, setMinimized] = useState(false);

  return (
    <div className="my-1.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-2.5 space-y-1.5 max-w-sm">
      <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        <button
          type="button"
          onClick={() => setMinimized((v) => !v)}
          className="inline-flex items-center gap-1.5 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
        >
          <ListTree className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Table of Contents ({headings.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setMinimized((v) => !v)}
          aria-label={minimized ? 'Expand Table of Contents' : 'Minimize Table of Contents'}
          className="px-1.5 py-0.5 rounded hover:bg-slate-200/70 dark:hover:bg-slate-800 text-[10px] font-semibold text-slate-500 dark:text-slate-400"
        >
          {minimized ? 'Show' : 'Minimize'}
        </button>
      </div>
      {!minimized && (
        headings.length === 0 ? (
          <p className="text-xs text-slate-400 dark:text-slate-500 py-1">
            Add H1–H6 or Toggle Headings in your note to populate this live outline.
          </p>
        ) : (
          <div className="space-y-0.5 max-h-48 overflow-y-auto">
            {headings.map((h, i) => (
              <button
                key={`${h.id}_${i}`}
                type="button"
                onClick={() => onSelectHeading(h.text)}
                style={{ paddingLeft: `${Math.max(0, h.level - 1) * 10 + 6}px` }}
                className="w-full py-1 pr-2 rounded-lg hover:bg-white dark:hover:bg-slate-800 text-left flex items-center gap-2 text-xs transition-colors"
              >
                <span
                  className="text-[9.5px] font-mono font-bold shrink-0"
                  style={{ color: HEADING_COLORS[h.level] ?? '#64748b' }}
                >
                  H{h.level}
                </span>
                <span className="truncate text-slate-700 dark:text-slate-200 font-medium">
                  {stripInlineFormatting(h.text) || 'Untitled section'}
                </span>
              </button>
            ))}
          </div>
        )
      )}
    </div>
  );
}

// ============================================================================
// 2. WEB BOOKMARK CARD BLOCK (:::bookmark)
// ============================================================================
interface BookmarkPayload {
  url: string;
  title: string;
  description: string;
}

function parseBookmarkPayload(raw: string): BookmarkPayload {
  try {
    const parsed = JSON.parse(raw || '{}');
    return {
      url: typeof parsed.url === 'string' ? parsed.url : '',
      title: typeof parsed.title === 'string' ? parsed.title : '',
      description: typeof parsed.description === 'string' ? parsed.description : '',
    };
  } catch {
    return { url: raw.trim(), title: '', description: '' };
  }
}

export function BookmarkCardBlock({
  rawPayload,
  readOnly = false,
  onChangePayload,
}: {
  rawPayload: string;
  readOnly?: boolean;
  onChangePayload: (next: string) => void;
}) {
  const data = useMemo(() => parseBookmarkPayload(rawPayload), [rawPayload]);
  const [editing, setEditing] = useState(!data.url);
  const [urlDraft, setUrlDraft] = useState(data.url);
  const [titleDraft, setTitleDraft] = useState(data.title);
  const [descDraft, setDescDraft] = useState(data.description);

  const safeHref = normalizeUserUrl(data.url);
  const hostname = useMemo(() => {
    if (!safeHref) return '';
    try {
      return new URL(safeHref).hostname.replace(/^www\./, '');
    } catch {
      return safeHref;
    }
  }, [safeHref]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeUserUrl(urlDraft) ?? urlDraft.trim();
    onChangePayload(
      JSON.stringify({
        url: normalized,
        title: titleDraft.trim() || hostname || normalized,
        description: descDraft.trim(),
      })
    );
    setEditing(false);
  };

  if (editing && !readOnly) {
    return (
      <form
        onSubmit={handleSave}
        className="my-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-3 space-y-2 text-xs"
      >
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
            <Bookmark className="w-3.5 h-3.5 text-indigo-600" />
            <span>Web Bookmark Card</span>
          </span>
          {data.url && (
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="text-[11px] text-slate-400 hover:text-slate-600"
            >
              Cancel
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="https://example.com/article"
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
          />
          <input
            type="text"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            placeholder="Bookmark title (optional)"
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
          />
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={descDraft}
            onChange={(e) => setDescDraft(e.target.value)}
            placeholder="Short note or summary…"
            className="flex-1 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shrink-0"
          >
            Save Card
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="my-1.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-300 dark:hover:border-indigo-800 transition-colors p-3 flex items-center justify-between gap-3">
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex items-center gap-1.5 text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold">
          <Globe className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{hostname || 'Bookmark'}</span>
        </div>
        <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
          {data.title || safeHref || 'Untitled Bookmark'}
        </div>
        {data.description && (
          <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
            {data.description}
          </div>
        )}
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {!readOnly && (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Edit
          </button>
        )}
        {safeHref && (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="h-7 px-2.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-[11px] font-semibold inline-flex items-center gap-1"
          >
            <span>Open</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 3. LIGHTWEIGHT UNIVERSAL EMBED BLOCK (:::embed — Figma, CodePen, Maps, Drive, Gist)
// ============================================================================
function resolveEmbedIframeUrl(rawUrl: string): {
  provider: string;
  embedUrl: string | null;
  safeUrl: string | null;
} {
  const safeUrl = normalizeUserUrl(rawUrl);
  if (!safeUrl) return { provider: 'Web Embed', embedUrl: null, safeUrl: null };

  // Figma
  if (/figma\.com\/(file|design|proto|board)\//i.test(safeUrl)) {
    return {
      provider: 'Figma Design',
      embedUrl: `https://www.figma.com/embed?embed_host=share&url=${encodeURIComponent(safeUrl)}`,
      safeUrl,
    };
  }
  // CodePen
  const cpMatch = safeUrl.match(/codepen\.io\/([^/]+)\/(?:pen|full)\/([a-zA-Z0-9]+)/i);
  if (cpMatch) {
    return {
      provider: 'CodePen',
      embedUrl: `https://codepen.io/${cpMatch[1]}/embed/${cpMatch[2]}?default-tab=result`,
      safeUrl,
    };
  }
  // Google Drive file preview
  const driveMatch = safeUrl.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
  if (driveMatch) {
    return {
      provider: 'Google Drive',
      embedUrl: `https://drive.google.com/file/d/${driveMatch[1]}/preview`,
      safeUrl,
    };
  }
  // Google Maps
  if (/google\.com\/maps/i.test(safeUrl)) {
    const isEmbed = safeUrl.includes('/maps/embed');
    return {
      provider: 'Google Maps',
      embedUrl: isEmbed
        ? safeUrl
        : `https://maps.google.com/maps?q=${encodeURIComponent(safeUrl)}&output=embed`,
      safeUrl,
    };
  }
  // Loom
  const loomMatch = safeUrl.match(/loom\.com\/share\/([a-zA-Z0-9]+)/i);
  if (loomMatch) {
    return {
      provider: 'Loom',
      embedUrl: `https://www.loom.com/embed/${loomMatch[1]}`,
      safeUrl,
    };
  }

  return {
    provider: 'Interactive Embed',
    embedUrl: safeUrl,
    safeUrl,
  };
}

export function UniversalEmbedBlock({
  rawPayload,
  readOnly = false,
  onChangePayload,
}: {
  rawPayload: string;
  readOnly?: boolean;
  onChangePayload: (next: string) => void;
}) {
  const [urlInput, setUrlInput] = useState(() => rawPayload.trim());
  const [showPreview, setShowPreview] = useState(Boolean(rawPayload.trim()));

  const resolved = useMemo(
    () => resolveEmbedIframeUrl(rawPayload.trim()),
    [rawPayload]
  );

  return (
    <div className="my-1.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 overflow-hidden">
      <div className="px-3 py-1.5 border-b border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
          <Globe className="w-3.5 h-3.5 text-sky-600" />
          <span>{resolved.provider}</span>
        </span>
        <div className="flex items-center gap-1.5">
          {!readOnly && resolved.safeUrl && (
            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              {showPreview ? 'Change URL' : 'Preview'}
            </button>
          )}
          {resolved.safeUrl && (
            <a
              href={resolved.safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 inline-flex items-center gap-0.5 hover:underline"
            >
              <span>Open</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>

      {(!showPreview || !resolved.embedUrl) && !readOnly ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onChangePayload(urlInput.trim());
            setShowPreview(true);
          }}
          className="p-2.5 flex items-center gap-2"
        >
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Paste Figma, CodePen, Google Drive, Google Maps, or embed URL…"
            className="flex-1 h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            className="h-8 px-3 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold shrink-0"
          >
            Embed
          </button>
        </form>
      ) : resolved.embedUrl ? (
        <div className="w-full h-64 bg-white dark:bg-slate-950">
          <iframe
            src={resolved.embedUrl}
            title={resolved.provider}
            loading="lazy"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            className="w-full h-full border-0"
          />
        </div>
      ) : (
        <div className="p-3 text-xs text-slate-400">No embed URL configured.</div>
      )}
    </div>
  );
}

// ============================================================================
// 4. LIGHTWEIGHT FLOWCHART & ARCHITECTURE DIAGRAM BLOCK (:::mermaid)
// ============================================================================
interface ParsedFlowNode {
  id: string;
  label: string;
  shape?: 'box' | 'round' | 'diamond' | 'circle';
}
interface ParsedFlowEdge {
  from: string;
  to: string;
  label?: string;
}
interface ParsedPieSlice {
  label: string;
  value: number;
}

type DiagramStylePresetId =
  | 'pipeline'
  | 'hierarchy'
  | 'decision'
  | 'cycle'
  | 'sequence'
  | 'state'
  | 'mind_hub'
  | 'parallel';

interface DiagramStylePreset {
  id: DiagramStylePresetId;
  label: string;
  hint: string;
  code: string;
}

const DIAGRAM_STYLE_PRESETS: DiagramStylePreset[] = [
  {
    id: 'pipeline',
    label: 'Pipeline LR',
    hint: 'Left-to-right linear workflow',
    code: `graph LR\n  A[Idea] --> B[Draft Note]\n  B --> C[Active Review]\n  C --> D[Mastery]`,
  },
  {
    id: 'hierarchy',
    label: 'Top-Down Tree',
    hint: 'Vertical parent-child breakdown',
    code: `graph TD\n  Root[Core System] --> UI[Workspace UI]\n  Root --> Engine[Storage Engine]\n  UI --> Editor[Block Editor]\n  Engine --> Sync[Local Vault]`,
  },
  {
    id: 'decision',
    label: 'Decision Flow',
    hint: 'Conditional branching diamond paths',
    code: `graph LR\n  Start[Input Task] --> Check{Urgent?}\n  Check -->|Yes| Now[Execute Now]\n  Check -->|No| Queue[Schedule Later]`,
  },
  {
    id: 'cycle',
    label: 'Cycle Loop',
    hint: 'Continuous iterative feedback loop',
    code: `graph LR\n  Plan(Plan) --> Build(Build)\n  Build --> Measure(Measure)\n  Measure --> Learn(Learn)\n  Learn -->|Iterate| Plan`,
  },
  {
    id: 'sequence',
    label: 'Sequence',
    hint: 'Actor-to-actor timeline messages',
    code: `sequenceDiagram\n  User ->> Editor: Capture Note\n  Editor ->> Parser: Parse Blocks\n  Parser ->> Vault: Persist Locally\n  Vault ->> User: Instant Confirm`,
  },
  {
    id: 'state',
    label: 'State Machine',
    hint: 'Status lifecycle transitions',
    code: `stateDiagram\n  Backlog --> InProgress: Start\n  InProgress --> Review: Submit\n  Review --> InProgress: Revise\n  Review --> Done: Approve`,
  },
  {
    id: 'mind_hub',
    label: 'Radial Hub',
    hint: 'Central hub radiating to spokes',
    code: `graph LR\n  Hub((Core Hub)) --> S1[Research]\n  Hub --> S2[Design]\n  Hub --> S3[Testing]\n  Hub --> S4[Launch]`,
  },
  {
    id: 'parallel',
    label: 'Parallel Fork',
    hint: 'Split & merge concurrent tracks',
    code: `graph LR\n  Init[Start] --> T1[Track A]\n  Init --> T2[Track B]\n  T1 --> Merge{Sync}\n  T2 --> Merge\n  Merge --> Ship[Release]`,
  },
];

function DiagramPresetMiniIcon({
  id,
  active,
}: {
  id: DiagramStylePresetId;
  active: boolean;
}) {
  const c1 = active ? '#0d9488' : '#14b8a6';
  const c2 = active ? '#4f46e5' : '#818cf8';
  const c3 = active ? '#d97706' : '#fbbf24';

  switch (id) {
    case 'pipeline':
      return (
        <svg viewBox="0 0 42 24" className="w-10 h-5 shrink-0">
          <rect x="2" y="7" width="9" height="10" rx="2" fill={c1} />
          <line x1="11" y1="12" x2="16" y2="12" stroke="#94a3b8" strokeWidth="1.5" />
          <rect x="16" y="7" width="9" height="10" rx="2" fill={c2} />
          <line x1="25" y1="12" x2="30" y2="12" stroke="#94a3b8" strokeWidth="1.5" />
          <rect x="30" y="7" width="10" height="10" rx="2" fill={c1} />
        </svg>
      );
    case 'hierarchy':
      return (
        <svg viewBox="0 0 42 24" className="w-10 h-5 shrink-0">
          <rect x="15" y="2" width="12" height="6" rx="1.5" fill={c1} />
          <line x1="21" y1="8" x2="10" y2="15" stroke="#94a3b8" strokeWidth="1.3" />
          <line x1="21" y1="8" x2="32" y2="15" stroke="#94a3b8" strokeWidth="1.3" />
          <rect x="4" y="15" width="12" height="6" rx="1.5" fill={c2} />
          <rect x="26" y="15" width="12" height="6" rx="1.5" fill={c2} />
        </svg>
      );
    case 'decision':
      return (
        <svg viewBox="0 0 42 24" className="w-10 h-5 shrink-0">
          <polygon points="16,4 24,12 16,20 8,12" fill={c3} />
          <line x1="24" y1="10" x2="32" y2="6" stroke="#94a3b8" strokeWidth="1.3" />
          <line x1="24" y1="14" x2="32" y2="18" stroke="#94a3b8" strokeWidth="1.3" />
          <rect x="32" y="3" width="8" height="6" rx="1.5" fill={c1} />
          <rect x="32" y="15" width="8" height="6" rx="1.5" fill={c2} />
        </svg>
      );
    case 'cycle':
      return (
        <svg viewBox="0 0 42 24" className="w-10 h-5 shrink-0">
          <circle cx="13" cy="12" r="4.5" fill={c1} />
          <circle cx="29" cy="12" r="4.5" fill={c2} />
          <path
            d="M17 8 Q21 3, 25 8"
            fill="none"
            stroke="#94a3b8"
            strokeWidth="1.4"
          />
          <path
            d="M25 16 Q21 21, 17 16"
            fill="none"
            stroke="#94a3b8"
            strokeWidth="1.4"
          />
        </svg>
      );
    case 'sequence':
      return (
        <svg viewBox="0 0 42 24" className="w-10 h-5 shrink-0">
          <line x1="10" y1="3" x2="10" y2="21" stroke={c1} strokeWidth="2" />
          <line x1="32" y1="3" x2="32" y2="21" stroke={c2} strokeWidth="2" />
          <line x1="10" y1="8" x2="32" y2="8" stroke="#94a3b8" strokeWidth="1.3" />
          <line x1="32" y1="15" x2="10" y2="15" stroke="#94a3b8" strokeWidth="1.3" strokeDasharray="2 1" />
        </svg>
      );
    case 'state':
      return (
        <svg viewBox="0 0 42 24" className="w-10 h-5 shrink-0">
          <circle cx="8" cy="12" r="3" fill={c1} />
          <rect x="15" y="7" width="12" height="10" rx="5" fill={c2} />
          <circle cx="34" cy="12" r="3.5" fill="none" stroke={c1} strokeWidth="2" />
        </svg>
      );
    case 'mind_hub':
      return (
        <svg viewBox="0 0 42 24" className="w-10 h-5 shrink-0">
          <circle cx="12" cy="12" r="5" fill={c1} />
          <line x1="17" y1="10" x2="29" y2="5" stroke="#94a3b8" strokeWidth="1.2" />
          <line x1="17" y1="12" x2="29" y2="12" stroke="#94a3b8" strokeWidth="1.2" />
          <line x1="17" y1="14" x2="29" y2="19" stroke="#94a3b8" strokeWidth="1.2" />
          <rect x="29" y="2" width="10" height="5" rx="1.5" fill={c2} />
          <rect x="29" y="9.5" width="10" height="5" rx="1.5" fill={c3} />
          <rect x="29" y="17" width="10" height="5" rx="1.5" fill={c2} />
        </svg>
      );
    case 'parallel':
      return (
        <svg viewBox="0 0 42 24" className="w-10 h-5 shrink-0">
          <rect x="2" y="9" width="7" height="6" rx="1.5" fill={c1} />
          <rect x="16" y="3" width="10" height="6" rx="1.5" fill={c2} />
          <rect x="16" y="15" width="10" height="6" rx="1.5" fill={c2} />
          <polygon points="35,8 39,12 35,16 31,12" fill={c3} />
        </svg>
      );
  }
}

const MERMAID_CHART_COLORS = [
  '#10b981',
  '#3b82f6',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
  '#06b6d4',
  '#f97316',
];

function parseLightweightMermaid(source: string): {
  mode: 'flow' | 'sequence' | 'state' | 'pie' | 'bar';
  title: string;
  direction: 'LR' | 'TD';
  nodes: ParsedFlowNode[];
  edges: ParsedFlowEdge[];
  slices: ParsedPieSlice[];
} {
  const lines = source
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('%%'));

  const firstLine = (lines[0] || '').toLowerCase();

  if (firstLine.startsWith('pie') || firstLine.startsWith('bar') || firstLine.startsWith('xychart')) {
    const isBar = firstLine.startsWith('bar') || firstLine.startsWith('xychart');
    let title = firstLine.replace(/^(?:pie|bar|xychart(?:-beta)?)\s*(?:showdata)?\s*(?:title\s+)?/i, '').trim();
    const slices: ParsedPieSlice[] = [];

    for (let i = 1; i < lines.length; i++) {
      const ln = lines[i];
      const titleMatch = ln.match(/^title\s+(.+)$/i);
      if (titleMatch) {
        title = titleMatch[1].trim().replace(/^["']|["']$/g, '');
        continue;
      }
      const sliceMatch = ln.match(/^["']?([^"':]+)["']?\s*:\s*([0-9.]+)/);
      if (sliceMatch) {
        const val = Number(sliceMatch[2]);
        if (Number.isFinite(val) && val >= 0) {
          slices.push({ label: sliceMatch[1].trim(), value: val });
        }
      }
    }

    return {
      mode: isBar ? 'bar' : 'pie',
      title: title || (isBar ? 'Legacy Bar Diagram' : 'Legacy Pie Diagram'),
      direction: 'LR',
      nodes: [],
      edges: [],
      slices,
    };
  }

  if (firstLine.startsWith('sequencediagram')) {
    const nodeMap = new Map<string, ParsedFlowNode>();
    const edges: ParsedFlowEdge[] = [];
    for (let i = 1; i < lines.length; i++) {
      const m = lines[i].match(/^([A-Za-z0-9_ ]+?)\s*-+>>?\s*([A-Za-z0-9_ ]+?)\s*:\s*(.+)$/);
      if (m) {
        const from = m[1].trim();
        const to = m[2].trim();
        const label = m[3].trim();
        if (!nodeMap.has(from)) nodeMap.set(from, { id: from, label: from, shape: 'box' });
        if (!nodeMap.has(to)) nodeMap.set(to, { id: to, label: to, shape: 'box' });
        edges.push({ from, to, label });
      }
    }
    return {
      mode: 'sequence',
      title: 'Sequence Timeline',
      direction: 'TD',
      nodes: Array.from(nodeMap.values()),
      edges,
      slices: [],
    };
  }

  if (firstLine.startsWith('statediagram')) {
    const nodeMap = new Map<string, ParsedFlowNode>();
    const edges: ParsedFlowEdge[] = [];
    for (let i = 1; i < lines.length; i++) {
      const m = lines[i].match(/^([A-Za-z0-9_*[\]]+?)\s*-->\s*([A-Za-z0-9_*[\]]+?)(?:\s*:\s*(.+))?$/);
      if (m) {
        const from = m[1].trim();
        const to = m[2].trim();
        const label = m[3]?.trim();
        if (!nodeMap.has(from)) nodeMap.set(from, { id: from, label: from, shape: 'round' });
        if (!nodeMap.has(to)) nodeMap.set(to, { id: to, label: to, shape: 'round' });
        edges.push({ from, to, label });
      }
    }
    return {
      mode: 'state',
      title: 'State Lifecycle',
      direction: 'LR',
      nodes: Array.from(nodeMap.values()),
      edges,
      slices: [],
    };
  }

  let direction: 'LR' | 'TD' = 'LR';
  const nodeMap = new Map<string, ParsedFlowNode>();
  const edges: ParsedFlowEdge[] = [];

  const registerToken = (rawToken: string): string => {
    const cleaned = rawToken.trim();
    const m = cleaned.match(
      /^([a-zA-Z0-9_]+)\s*(?:\(\(([^)]+)\)\)|\[([^\]]+)\]|[(]([^)]+)[)]|\{([^}]+)\})?$/
    );
    if (m) {
      const id = m[1];
      const lbl = (m[2] || m[3] || m[4] || m[5] || '').trim();
      const shape: ParsedFlowNode['shape'] = m[2]
        ? 'circle'
        : m[5]
          ? 'diamond'
          : m[4]
            ? 'round'
            : 'box';
      const existing = nodeMap.get(id);
      if (lbl || !existing) {
        nodeMap.set(id, {
          id,
          label: lbl || existing?.label || id,
          shape: lbl ? shape : existing?.shape || 'box',
        });
      }
      return id;
    }
    nodeMap.set(cleaned, { id: cleaned, label: cleaned, shape: 'box' });
    return cleaned;
  };

  for (const line of lines) {
    const dirMatch = line.match(/^(?:graph|flowchart)\s+(LR|RL|TD|TB|BT)/i);
    if (dirMatch) {
      const d = dirMatch[1].toUpperCase();
      direction = d === 'TD' || d === 'TB' || d === 'BT' ? 'TD' : 'LR';
      continue;
    }
    const edgeMatch = line.match(
      /^(.+?)\s*(?:-->|---|-\.->|==>)\s*(?:\|([^|]+)\|\s*)?(.+)$/
    );
    if (edgeMatch) {
      const fromId = registerToken(edgeMatch[1]);
      const edgeLabel = edgeMatch[2]?.trim();
      const toId = registerToken(edgeMatch[3]);
      edges.push({ from: fromId, to: toId, label: edgeLabel });
    } else {
      registerToken(line);
    }
  }

  return {
    mode: 'flow',
    title: '',
    direction,
    nodes: Array.from(nodeMap.values()),
    edges,
    slices: [],
  };
}

function MermaidHandDrawnSvg({ source }: { source: string }) {
  const { elements, viewBox } = useMemo(() => {
    const els = convertMermaidToExcaliElements(source);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const el of els) {
      if (el.points && el.points.length > 0) {
        for (const p of el.points) {
          minX = Math.min(minX, el.x + p.x);
          minY = Math.min(minY, el.y + p.y);
          maxX = Math.max(maxX, el.x + p.x);
          maxY = Math.max(maxY, el.y + p.y);
        }
      } else {
        minX = Math.min(minX, el.x);
        minY = Math.min(minY, el.y);
        maxX = Math.max(maxX, el.x + el.width);
        maxY = Math.max(maxY, el.y + el.height);
      }
    }
    if (!Number.isFinite(minX)) {
      return { elements: els, viewBox: '0 0 600 220' };
    }
    const pad = 14;
    const vx = Math.floor(minX - pad);
    const vy = Math.floor(minY - pad);
    const vw = Math.max(120, Math.ceil(maxX - minX + pad * 2));
    const vh = Math.max(80, Math.ceil(maxY - minY + pad * 2));
    return { elements: els, viewBox: `${vx} ${vy} ${vw} ${vh}` };
  }, [source]);

  const gen = useMemo(() => rough.generator(), []);

  return (
    <svg
      viewBox={viewBox}
      className="w-full max-w-3xl mx-auto h-auto select-none"
      style={{ maxHeight: 340, minHeight: 80 }}
    >
      {elements.map((el) => {
        const opts = {
          seed: el.seed,
          roughness: 1.35,
          stroke: el.strokeColor || '#1e1e1e',
          strokeWidth: el.strokeWidth || 2,
          fill:
            el.backgroundColor && el.backgroundColor !== 'transparent'
              ? el.backgroundColor
              : undefined,
          fillStyle: el.fillStyle === 'solid' ? 'solid' : 'hachure',
          strokeLineDash: el.strokeStyle === 'dashed' ? [7, 5] : undefined,
        };

        if (el.type === 'arrow' || el.type === 'line') {
          const pts = el.points && el.points.length >= 2 ? el.points : [{ x: 0, y: 0 }, { x: el.width, y: el.height }];
          const x1 = el.x + pts[0].x;
          const y1 = el.y + pts[0].y;
          const x2 = el.x + pts[pts.length - 1].x;
          const y2 = el.y + pts[pts.length - 1].y;
          const drawable = gen.line(x1, y1, x2, y2, opts);
          const paths = gen.toPaths(drawable);
          const ang = Math.atan2(y2 - y1, x2 - x1);
          const headLen = 11;
          const ax1 = x2 - headLen * Math.cos(ang - Math.PI / 6);
          const ay1 = y2 - headLen * Math.sin(ang - Math.PI / 6);
          const ax2 = x2 - headLen * Math.cos(ang + Math.PI / 6);
          const ay2 = y2 - headLen * Math.sin(ang + Math.PI / 6);
          const midX = (x1 + x2) / 2;
          const midY = (y1 + y2) / 2;

          return (
            <g key={el.id}>
              {paths.map((p, i) => (
                <path
                  key={i}
                  d={p.d}
                  fill="none"
                  stroke={p.stroke}
                  strokeWidth={p.strokeWidth}
                  strokeLinecap="round"
                  strokeDasharray={el.strokeStyle === 'dashed' ? '7 5' : undefined}
                />
              ))}
              {el.type === 'arrow' && (
                <path
                  d={`M ${ax1} ${ay1} L ${x2} ${y2} L ${ax2} ${ay2}`}
                  fill="none"
                  stroke={el.strokeColor || '#1e1e1e'}
                  strokeWidth={el.strokeWidth || 2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {el.text && (
                <g>
                  <rect
                    x={midX - Math.max(24, el.text.length * 4.2)}
                    y={midY - 12}
                    width={Math.max(48, el.text.length * 8.4)}
                    height={20}
                    rx={6}
                    fill="#ffffff"
                    fillOpacity={0.92}
                  />
                  <text
                    x={midX}
                    y={midY + 2}
                    textAnchor="middle"
                    fill="#334155"
                    fontSize={13}
                    fontFamily='"Caveat", "Segoe Print", cursive, sans-serif'
                    fontWeight={600}
                  >
                    {el.text}
                  </text>
                </g>
              )}
            </g>
          );
        }

        let drawable;
        if (el.type === 'ellipse') {
          drawable = gen.ellipse(
            el.x + el.width / 2,
            el.y + el.height / 2,
            el.width,
            el.height,
            opts
          );
        } else if (el.type === 'diamond') {
          const cx = el.x + el.width / 2;
          const cy = el.y + el.height / 2;
          drawable = gen.polygon(
            [
              [cx, el.y],
              [el.x + el.width, cy],
              [cx, el.y + el.height],
              [el.x, cy],
            ],
            opts
          );
        } else {
          drawable = gen.rectangle(el.x, el.y, el.width, el.height, opts);
        }
        const paths = gen.toPaths(drawable);
        const lines = (el.text || '').split('\n');

        return (
          <g key={el.id}>
            {paths.map((p, i) => (
              <path
                key={i}
                d={p.d}
                fill={p.fill || 'none'}
                stroke={p.stroke}
                strokeWidth={p.strokeWidth}
                strokeLinecap="round"
              />
            ))}
            {lines.map((line, li) => (
              <text
                key={li}
                x={el.x + el.width / 2}
                y={
                  el.y +
                  el.height / 2 +
                  (li - (lines.length - 1) / 2) * 18 +
                  5
                }
                textAnchor="middle"
                fill={el.strokeColor || '#1e1e1e'}
                fontSize={16}
                fontFamily='"Caveat", "Segoe Print", cursive, sans-serif'
                fontWeight={700}
              >
                {line}
              </text>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

export function MermaidDiagramBlock({
  rawPayload,
  readOnly = false,
  onRequestUnlockEdit,
  onChangePayload,
  onOpenInExcaliself,
}: {
  rawPayload: string;
  readOnly?: boolean;
  onRequestUnlockEdit?: () => void;
  onChangePayload: (next: string) => void;
  onOpenInExcaliself?: (mermaidCode: string) => void;
}) {
  const defaultCode =
    rawPayload.trim() || DIAGRAM_STYLE_PRESETS[0].code;
  const { title: customTitle, inlineZen, body: diagramBody } = useMemo(
    () => extractMermaidMeta(defaultCode),
    [defaultCode]
  );
  // By default, keep the diagram edit-locked inline; full controls open in fullscreen
  const [showStyles, setShowStyles] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [controlsMinimized, setControlsMinimized] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [zenMode, setZenMode] = useState(false);
  const [localUnlock, setLocalUnlock] = useState(false);
  const effectiveReadOnly = Boolean(readOnly && !localUnlock);
  const [renderStyle, setRenderStyle] = useState<'vector' | 'excaliself'>('vector');
  const [showVisualMenu, setShowVisualMenu] = useState(false);
  const visualMenuBtnRef = useRef<HTMLButtonElement | null>(null);

  const openFullscreenEdit = () => {
    setZenMode(false);
    if (readOnly) {
      setLocalUnlock(true);
      onRequestUnlockEdit?.();
    }
    setControlsMinimized(false);
    setIsFullscreen(true);
  };

  const openFullscreenZen = () => {
    setZenMode(true);
    setControlsMinimized(true);
    setShowStyles(false);
    setShowCode(false);
    setShowVisualMenu(false);
    setIsFullscreen(true);
  };

  const exitFullscreen = () => {
    setZenMode(false);
    setControlsMinimized(true);
    setShowStyles(false);
    setShowCode(false);
    setShowVisualMenu(false);
    setIsFullscreen(false);
  };

  const parsed = useMemo(() => parseLightweightMermaid(diagramBody || defaultCode), [diagramBody, defaultCode]);

  const activePresetId = useMemo<DiagramStylePresetId>(() => {
    if (parsed.mode === 'sequence') return 'sequence';
    if (parsed.mode === 'state') return 'state';
    if (parsed.nodes.some((n) => n.shape === 'circle')) return 'mind_hub';
    if (parsed.nodes.some((n) => n.id === 'Merge')) return 'parallel';
    if (parsed.nodes.some((n) => n.shape === 'diamond')) return 'decision';
    if (parsed.nodes.some((n) => n.shape === 'round')) return 'cycle';
    if (parsed.direction === 'TD') return 'hierarchy';
    return 'pipeline';
  }, [parsed]);

  const activePresetLabel =
    DIAGRAM_STYLE_PRESETS.find((p) => p.id === activePresetId)?.label || 'Flowchart';

  const totalSliceValue = useMemo(
    () => parsed.slices.reduce((acc, s) => acc + s.value, 0) || 1,
    [parsed.slices]
  );

  const diagramUi = (
    <div
      data-no-drawer-swipe={isFullscreen ? 'true' : undefined}
      style={
        isFullscreen
          ? {
              paddingTop: 'max(0.5rem, var(--jl-safe-top, 0px))',
              paddingBottom: 'max(0.5rem, var(--jl-safe-bottom, 0px))',
            }
          : undefined
      }
      className={
        isFullscreen
          ? 'fixed inset-0 sm:inset-4 z-[120] rounded-none sm:rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-y-auto flex flex-col'
          : inlineZen
            ? 'jl-inline-block relative my-[var(--jl-box-gap-y)] border-0 bg-transparent shadow-none p-0 overflow-hidden'
            : 'jl-inline-block jl-box-compact relative border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs overflow-hidden'
      }
    >
      {/* Floating Exit Zen Button in Zen Mode */}
      {isFullscreen && zenMode && (
        <button
          type="button"
          data-testid="exit-zen-btn"
          onClick={exitFullscreen}
          className="fixed top-3 right-3 z-[150] min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 shadow-lg text-xs font-semibold inline-flex items-center gap-1.5"
        >
          <Minimize2 className="w-4 h-4" />
          <span>Exit Zen</span>
        </button>
      )}

      {/* Inline Headerless Floating Corner Title & Controls */}
      {!isFullscreen && !inlineZen && customTitle && (
        <InlineFloatingTitle title={customTitle} />
      )}
      {!isFullscreen && !inlineZen && (
        <InlineFloatingControls
          accent="teal"
          onZen={() => onChangePayload(withMermaidMeta(defaultCode, customTitle, true))}
          onEditFullscreen={openFullscreenEdit}
          editTitle="Edit diagram in full screen"
        />
      )}

      {/* Fullscreen Header (inline header removed in UI-2) */}
      {!zenMode && isFullscreen && (
      <div className="px-2.5 sm:px-3.5 py-1.5 border-b border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-900/50 text-xs">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="w-7 h-7 rounded-lg bg-teal-500/10 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
            <GitBranch className="w-3.5 h-3.5" />
          </span>
          {isFullscreen ? (
            effectiveReadOnly ? (
              customTitle ? (
                <span className="font-bold text-slate-800 dark:text-slate-100 leading-snug break-words min-w-0 flex-1">
                  {customTitle}
                </span>
              ) : null
            ) : (
              <input
                type="text"
                data-testid="block-title-input"
                value={customTitle}
                onChange={(e) => onChangePayload(withMermaidCustomTitle(defaultCode, e.target.value))}
                placeholder="Diagram title…"
                className="text-xs sm:text-sm font-bold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-1 focus:ring-teal-500/40 rounded-lg px-2 py-1 min-w-0 flex-1"
              />
            )
          ) : customTitle ? (
            <span className="font-semibold text-slate-800 dark:text-slate-100 truncate min-w-0 flex-1">
              {customTitle}
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isFullscreen ? (
            <>
              <button
                type="button"
                data-testid="block-zen-btn"
                onClick={() => onChangePayload(withMermaidMeta(defaultCode, customTitle, true))}
                title="Zen view (hide card frame inline)"
                aria-label="Zen view"
                className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 inline-flex items-center justify-center transition-colors"
              >
                <Eye className="w-4 h-4" />
              </button>
              <button
                type="button"
                data-testid="block-edit-fullscreen-btn"
                onClick={openFullscreenEdit}
                title="Edit diagram in full screen"
                aria-label="Edit in full screen"
                className="min-w-[44px] min-h-[44px] sm:min-h-[36px] px-2.5 rounded-lg border border-teal-500/35 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/50 inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Pencil className="w-3.5 h-3.5" />
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </>
          ) : (
            <>
              {/* Visual Style Dropdown: Clean Vector vs Hand-Drawn Sketch + Open in Jeevan Draw */}
              <button
                ref={visualMenuBtnRef}
                type="button"
                onClick={() => setShowVisualMenu((v) => !v)}
                title="Switch diagram visual style (Clean Vector vs Hand-Drawn Sketch)"
                className={`min-h-[44px] sm:min-h-[32px] px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                  renderStyle === 'excaliself'
                    ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                {renderStyle === 'excaliself' ? (
                  <PenTool className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                ) : (
                  <Sparkles className="w-3 h-3 text-teal-600 dark:text-teal-400" />
                )}
                <span className="hidden sm:inline">
                  {renderStyle === 'excaliself' ? 'Sketch' : 'Vector'}
                </span>
                <ChevronDown
                  className={`w-3 h-3 transition-transform ${
                    showVisualMenu ? 'rotate-180' : ''
                  }`}
                />
              </button>

              <FloatingPortalMenu
                open={showVisualMenu}
                onClose={() => setShowVisualMenu(false)}
                anchorRef={visualMenuBtnRef}
                align="right"
                width={240}
                mobileSheet
                title="Diagram Visual Style"
                className="p-2 space-y-1"
              >
                <button
                  type="button"
                  onClick={() => {
                    setRenderStyle('vector');
                    setShowVisualMenu(false);
                  }}
                  className={`w-full min-h-[44px] sm:min-h-[34px] text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs transition-colors ${
                    renderStyle === 'vector'
                      ? 'bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-teal-600" />
                    <span>Clean Vector</span>
                  </span>
                  {renderStyle === 'vector' && <Check className="w-3.5 h-3.5 text-teal-600" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRenderStyle('excaliself');
                    setShowVisualMenu(false);
                  }}
                  className={`w-full min-h-[44px] sm:min-h-[34px] text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs transition-colors ${
                    renderStyle === 'excaliself'
                      ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <PenTool className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Hand-Drawn Sketch</span>
                  </span>
                  {renderStyle === 'excaliself' && (
                    <Check className="w-3.5 h-3.5 text-indigo-600" />
                  )}
                </button>
                {!effectiveReadOnly && onOpenInExcaliself && (
                  <>
                    <div className="h-px bg-slate-100 dark:bg-slate-800 my-1" />
                    <button
                      type="button"
                      onClick={() => {
                        setShowVisualMenu(false);
                        onOpenInExcaliself(defaultCode);
                      }}
                      className="w-full min-h-[44px] sm:min-h-[34px] text-left px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      <span>Open in Jeevan Draw</span>
                    </button>
                  </>
                )}
              </FloatingPortalMenu>

              <button
                type="button"
                onClick={openFullscreenZen}
                title="Zen view (read-only)"
                aria-label="Zen view"
                className="min-w-[44px] min-h-[44px] sm:min-w-[32px] sm:min-h-[32px] rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center"
              >
                <Eye className="w-3.5 h-3.5" />
              </button>

              {!effectiveReadOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setControlsMinimized((prev) => {
                      const next = !prev;
                      if (next) {
                        setShowStyles(false);
                        setShowCode(false);
                      }
                      return next;
                    });
                  }}
                  title={
                    controlsMinimized
                      ? 'Diagram is edit-locked — tap to unlock diagram styles & DSL editor'
                      : 'Lock diagram editing controls'
                  }
                  className={`min-h-[44px] sm:min-h-[32px] px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                    controlsMinimized
                      ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
                      : 'border-teal-500/40 bg-teal-50 dark:bg-teal-950/50 text-teal-700 dark:text-teal-300'
                  }`}
                >
                  {controlsMinimized ? (
                    <>
                      <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                      <span className="hidden sm:inline">Locked</span>
                    </>
                  ) : (
                    <>
                      <Unlock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                      <span className="hidden sm:inline">Unlocked</span>
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={exitFullscreen}
                title="Exit Full Screen Diagram"
                aria-label="Exit Full Screen Diagram"
                className="min-h-[44px] sm:min-h-[32px] px-2.5 rounded-lg border border-teal-500/50 bg-teal-600 text-white hover:bg-teal-700 text-[11px] font-semibold inline-flex items-center gap-1"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                <span>Done</span>
              </button>
            </>
          )}
        </div>
      </div>
      )}

      {/* Row 2 (When Fullscreen & Unlocked): Diagram Styles Split-Button + Edit DSL Button */}
      {isFullscreen && !zenMode && !effectiveReadOnly && !controlsMinimized && (
        <div className="px-3.5 py-1.5 border-b border-slate-100 dark:border-slate-800/70 bg-white dark:bg-slate-900 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setShowStyles((v) => !v)}
              title="Choose from 8 visual diagram styles"
              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                showStyles
                  ? 'bg-teal-600 text-white'
                  : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>Diagram Styles ({activePresetLabel})</span>
              <ChevronDown
                className={`w-3 h-3 transition-transform ${
                  showStyles ? 'rotate-180' : ''
                }`}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowCode((v) => !v)}
            title="Edit flowchart steps and arrows"
            className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
              showCode
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100'
            }`}
          >
            <Code2 className="w-3 h-3" />
            <span>{showCode ? 'Hide Editor' : 'Easy Edit Steps'}</span>
            <ChevronDown
              className={`w-3 h-3 transition-transform ${
                showCode ? 'rotate-180' : ''
              }`}
            />
          </button>
        </div>
      )}

      {/* Collapsible 8 Visual Diagram Layout Options in 4-Column Grid on Smartphone (2 rows of 4) */}
      {isFullscreen && !zenMode && !effectiveReadOnly && !controlsMinimized && showStyles && (
        <div className="px-2.5 sm:px-3.5 py-2 border-b border-slate-100 dark:border-slate-800/70 bg-slate-50/40 dark:bg-slate-950/40">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-teal-500" />
              <span>Diagram Styles ({DIAGRAM_STYLE_PRESETS.length})</span>
            </span>
            <button
              type="button"
              onClick={() => setShowStyles(false)}
              className="text-[10px] font-semibold text-teal-600 dark:text-teal-400 hover:underline inline-flex items-center gap-0.5"
            >
              <span>Hide</span>
              <ChevronUp className="w-3 h-3" />
            </button>
          </div>
          <div className="grid grid-cols-4 md:grid-cols-8 gap-1.5">
            {DIAGRAM_STYLE_PRESETS.map((preset) => {
              const isSelected = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChangePayload(withMermaidCustomTitle(preset.code, customTitle))}
                  title={preset.hint}
                  className={`flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 rounded-xl border text-center m3-spring min-w-0 ${
                    isSelected
                      ? 'border-teal-500 bg-teal-50/80 dark:bg-teal-950/40 text-teal-800 dark:text-teal-200 shadow-2xs ring-1 ring-teal-500/30'
                      : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900/70 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <DiagramPresetMiniIcon id={preset.id} active={isSelected} />
                  <span className="text-[9.5px] sm:text-[10px] font-bold leading-tight truncate w-full">
                    {preset.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {isFullscreen && !zenMode && showCode && !effectiveReadOnly && !controlsMinimized && (
        <div className="p-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50">
          {parsed.mode === 'flow' || parsed.mode === 'state' ? (
            <SimpleFlowchartBuilder
              value={diagramBody}
              onChange={(nextDsl) => onChangePayload(withMermaidCustomTitle(nextDsl, customTitle))}
            />
          ) : (
            <textarea
              value={defaultCode}
              onChange={(e) => onChangePayload(e.target.value)}
              rows={5}
              placeholder="graph LR&#10;  A[Start] --> B{Decision}&#10;  B -->|Yes| C[Done]"
              className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs text-slate-800 dark:text-slate-200 outline-none"
            />
          )}
        </div>
      )}

      {/* Visual Diagram Canvas (locked static preview in note mode via CanvasPreviewLock) */}
      <CanvasPreviewLock
        locked={!isFullscreen}
        label="Flowchart diagram preview"
        onOpenFullscreen={() => setIsFullscreen(true)}
        className="w-full"
      >
      <div
        className={`${
          isFullscreen
            ? 'overflow-x-auto flex-1 p-3.5'
            : inlineZen
              ? 'overflow-hidden p-2 min-h-[96px] max-h-[360px]'
              : 'overflow-hidden px-2 pb-2 pt-8 min-h-[96px] max-h-[360px]'
        } ${
          renderStyle === 'excaliself'
            ? 'bg-[#fcfbf7] dark:bg-slate-950/60'
            : ''
        }`}
      >
        {renderStyle === 'excaliself' &&
        parsed.mode !== 'pie' &&
        parsed.mode !== 'bar' &&
        parsed.edges.length > 0 ? (
          <div className="space-y-2">
            <MermaidHandDrawnSvg source={defaultCode} />
            {!effectiveReadOnly && isFullscreen && !zenMode && onOpenInExcaliself && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => onOpenInExcaliself(defaultCode)}
                  className="h-7 px-2.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950/80 text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <PenTool className="w-3 h-3" />
                  <span>Edit in Jeevan Draw</span>
                </button>
              </div>
            )}
          </div>
        ) : parsed.mode === 'sequence' && parsed.edges.length > 0 ? (
          <div className="space-y-2 max-w-lg mx-auto">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-dashed border-slate-200 dark:border-slate-800">
              {parsed.nodes.map((actor) => (
                <div
                  key={actor.id}
                  className="px-3 py-1 rounded-lg bg-teal-500/10 border border-teal-500/30 text-teal-800 dark:text-teal-200 text-xs font-bold"
                >
                  {actor.label}
                </div>
              ))}
            </div>
            {parsed.edges.map((edge, idx) => (
              <div
                key={`${edge.from}_${edge.to}_${idx}`}
                className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 text-xs"
              >
                <span className="font-bold text-teal-700 dark:text-teal-300">
                  {edge.from}
                </span>
                <span className="flex-1 text-center font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  ─── {edge.label || 'msg'} ──▶
                </span>
                <span className="font-bold text-indigo-700 dark:text-indigo-300">
                  {edge.to}
                </span>
              </div>
            ))}
          </div>
        ) : parsed.mode === 'pie' && parsed.slices.length > 0 ? (
          <div className="flex flex-wrap items-center gap-4">
            <svg viewBox="0 0 160 160" className="w-36 h-36 shrink-0">
              {(() => {
                let accAngle = -Math.PI / 2;
                return parsed.slices.map((s, idx) => {
                  const frac = s.value / totalSliceValue;
                  const sweep = Math.max(0.01, frac * Math.PI * 2);
                  const start = accAngle;
                  const end = accAngle + sweep;
                  accAngle = end;
                  const r = 68;
                  const cx = 80;
                  const cy = 80;
                  const x1 = cx + r * Math.cos(start);
                  const y1 = cy + r * Math.sin(start);
                  const x2 = cx + r * Math.cos(end);
                  const y2 = cy + r * Math.sin(end);
                  const largeArc = sweep > Math.PI ? 1 : 0;
                  const d =
                    parsed.slices.length === 1
                      ? `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`
                      : `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArc} 1 ${x2} ${y2} Z`;
                  return (
                    <path
                      key={`${s.label}_${idx}`}
                      d={d}
                      fill={MERMAID_CHART_COLORS[idx % MERMAID_CHART_COLORS.length]}
                      stroke="#ffffff"
                      strokeWidth="1.5"
                    />
                  );
                });
              })()}
            </svg>
            <div className="space-y-1 text-xs">
              {parsed.slices.map((s, idx) => {
                const pct = ((s.value / totalSliceValue) * 100).toFixed(1);
                return (
                  <div key={`${s.label}_${idx}`} className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{
                        backgroundColor:
                          MERMAID_CHART_COLORS[idx % MERMAID_CHART_COLORS.length],
                      }}
                    />
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {s.label}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {s.value} ({pct}%)
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : parsed.mode === 'bar' && parsed.slices.length > 0 ? (
          <div className="space-y-1.5 max-w-md">
            {(() => {
              const maxVal = Math.max(...parsed.slices.map((s) => s.value), 1);
              return parsed.slices.map((s, idx) => (
                <div key={`${s.label}_${idx}`} className="space-y-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {s.label}
                    </span>
                    <span className="font-mono font-semibold text-slate-600 dark:text-slate-300">
                      {s.value}
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(4, (s.value / maxVal) * 100)}%`,
                        backgroundColor:
                          MERMAID_CHART_COLORS[idx % MERMAID_CHART_COLORS.length],
                      }}
                    />
                  </div>
                </div>
              ));
            })()}
          </div>
        ) : parsed.edges.length > 0 ? (
          <div
            className={`flex ${
              parsed.direction === 'TD'
                ? 'flex-col items-start gap-2'
                : 'flex-row items-center flex-wrap gap-2'
            }`}
          >
            {parsed.edges.map((edge, idx) => {
              const fromNode = parsed.nodes.find((n) => n.id === edge.from);
              const toNode = parsed.nodes.find((n) => n.id === edge.to);
              const fromLabel = fromNode?.label ?? edge.from;
              const toLabel = toNode?.label ?? edge.to;

              const shapeClass = (shape?: ParsedFlowNode['shape'], isTarget = false) => {
                if (shape === 'diamond') {
                  return 'px-2.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 border-2 border-amber-300 dark:border-amber-700 font-bold text-amber-900 dark:text-amber-200';
                }
                if (shape === 'round' || parsed.mode === 'state') {
                  return 'px-2.5 py-0.5 rounded-full bg-purple-50 dark:bg-purple-950/60 border border-purple-200 dark:border-purple-800 font-semibold text-purple-900 dark:text-purple-200';
                }
                return isTarget
                  ? 'px-2 py-0.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 font-semibold text-indigo-900 dark:text-indigo-200'
                  : 'px-2 py-0.5 rounded-lg bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 font-semibold text-teal-900 dark:text-teal-200';
              };

              return (
                <div
                  key={`${edge.from}_${edge.to}_${idx}`}
                  className="inline-flex items-center gap-1.5 bg-slate-50/90 dark:bg-slate-800/70 px-2.5 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-2xs text-xs"
                >
                  <span className={shapeClass(fromNode?.shape, false)}>
                    {fromNode?.shape === 'diamond' ? `❖ ${fromLabel}` : fromLabel}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 inline-flex items-center gap-0.5">
                    {edge.label
                      ? `—(${edge.label})→`
                      : parsed.direction === 'TD'
                        ? '↓'
                        : '→'}
                  </span>
                  <span className={shapeClass(toNode?.shape, true)}>
                    {toNode?.shape === 'diamond' ? `❖ ${toLabel}` : toLabel}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <pre className="text-xs font-mono text-slate-500 whitespace-pre-wrap">
            {defaultCode}
          </pre>
        )}
      </div>
      </CanvasPreviewLock>
      {!isFullscreen && inlineZen && (
        <button
          type="button"
          data-testid="exit-zen-btn"
          onClick={(e) => {
            e.stopPropagation();
            onChangePayload(withMermaidMeta(defaultCode, customTitle, false));
          }}
          aria-label="Show block card"
          title="Exit Zen view"
          className="absolute top-0 right-0 z-20 min-w-[44px] min-h-[44px] flex items-start justify-end p-1.5 bg-transparent opacity-25 hover:opacity-100 focus-visible:opacity-100 transition-opacity"
        >
          <span className="w-6 h-6 rounded-full bg-slate-900/70 dark:bg-slate-100/80 text-white dark:text-slate-900 flex items-center justify-center shadow-sm">
            <EyeOff className="w-3 h-3" />
          </span>
        </button>
      )}
    </div>
  );

  if (isFullscreen && typeof document !== 'undefined') {
    return createPortal(diagramUi, document.body);
  }
  return diagramUi;
}

// ============================================================================
// 5. 3RD-PARTY / EXTERNAL PDF HANDOFF BLOCK (:::pdf — ZERO internal PDF bloat)
// ============================================================================
interface PdfBlockPayload {
  title: string;
  url: string;
  preferredReader?: ExternalPdfReaderOptionId;
}

function parsePdfPayload(raw: string): PdfBlockPayload {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { title: 'Document.pdf', url: '' };
  try {
    let parsed = JSON.parse(trimmed);
    // Recover if a previous edit accidentally stored JSON inside url
    if (
      parsed &&
      typeof parsed.url === 'string' &&
      parsed.url.trim().startsWith('{') &&
      parsed.url.includes('"title"')
    ) {
      try {
        const inner = JSON.parse(parsed.url.trim());
        if (inner && typeof inner === 'object') {
          parsed = {
            ...parsed,
            title: inner.title || parsed.title,
            url: typeof inner.url === 'string' && !inner.url.trim().startsWith('{') ? inner.url : '',
          };
        }
      } catch {
        parsed.url = '';
      }
    }
    return {
      title: typeof parsed.title === 'string' && parsed.title ? parsed.title : 'Document.pdf',
      url: typeof parsed.url === 'string' ? parsed.url : '',
      preferredReader: parsed.preferredReader,
    };
  } catch {
    return {
      title: 'Document.pdf',
      url: trimmed.startsWith('{') ? '' : trimmed,
    };
  }
}

export function PdfExternalBlock({
  rawPayload,
  readOnly = false,
  onChangePayload,
}: {
  rawPayload: string;
  readOnly?: boolean;
  onChangePayload: (next: string) => void;
}) {
  const data = useMemo(() => parsePdfPayload(rawPayload), [rawPayload]);
  const [showChooser, setShowChooser] = useState(false);
  const [editing, setEditing] = useState(!data.url);
  const [titleDraft, setTitleDraft] = useState(data.title);
  const [urlDraft, setUrlDraft] = useState(data.url);
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  React.useEffect(() => {
    setTitleDraft((prev) => (prev === data.title ? prev : data.title));
    setUrlDraft((prev) => (prev === data.url ? prev : data.url));
  }, [data.title, data.url]);

  const handleOpenWith = (opt: ExternalPdfReaderOptionId) => {
    const res = launchExternalPdfTarget({
      title: data.title || 'Document.pdf',
      url: data.url,
      file: localFile ?? undefined,
      option: opt,
    });
    setStatusMsg(res.message);
    setShowChooser(false);
  };

  return (
    <div className="my-1.5 rounded-xl border border-rose-200/80 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20 p-3 space-y-2 text-xs">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-rose-600 text-white font-bold text-[10px] flex items-center justify-center shrink-0">
            PDF
          </span>
          <div className="min-w-0">
            <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
              {data.title || 'External PDF Document'}
            </div>
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
              Opens in 3rd-party / OS PDF reader (Zero app bloat)
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!readOnly && (
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="h-7 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              {editing ? 'Done' : 'Configure'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowChooser((v) => !v)}
            className="h-7 px-2.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
          >
            <ExternalLink className="w-3 h-3" />
            <span>Open in 3rd-Party Reader ▾</span>
          </button>
        </div>
      </div>

      {editing && !readOnly && (
        <div className="pt-1.5 border-t border-rose-200/60 dark:border-rose-900/40 grid grid-cols-1 sm:grid-cols-3 gap-2">
          <input
            type="text"
            value={titleDraft}
            onChange={(e) => {
              setTitleDraft(e.target.value);
              onChangePayload(
                JSON.stringify({ ...data, title: e.target.value, url: urlDraft })
              );
            }}
            placeholder="PDF title (e.g. Lecture_Slides.pdf)"
            className="h-7.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          />
          <input
            type="text"
            value={urlDraft}
            onChange={(e) => {
              setUrlDraft(e.target.value);
              onChangePayload(
                JSON.stringify({ ...data, title: titleDraft, url: e.target.value })
              );
            }}
            placeholder="https://… or cloud PDF link"
            className="h-7.5 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          />
          <label className="h-7.5 px-2.5 rounded-lg border border-dashed border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 text-[11px] font-medium text-rose-700 dark:text-rose-300 flex items-center justify-center gap-1 cursor-pointer hover:bg-rose-50">
            <FileText className="w-3 h-3" />
            <span className="truncate">
              {localFile ? localFile.name : 'Pick Local PDF File…'}
            </span>
            <input
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  setLocalFile(f);
                  const blobUrl = URL.createObjectURL(f);
                  setTitleDraft(f.name);
                  setUrlDraft(blobUrl);
                  onChangePayload(
                    JSON.stringify({ ...data, title: f.name, url: blobUrl })
                  );
                }
              }}
            />
          </label>
        </div>
      )}

      {showChooser && (
        <div className="p-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-md space-y-1">
          <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400 px-1">
            Choose External / 3rd-Party PDF App
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => handleOpenWith('system_default')}
              className="px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left flex items-center justify-between"
            >
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                System / OS Default PDF App
              </span>
              <ExternalLink className="w-3 h-3 text-slate-400" />
            </button>
            <button
              type="button"
              onClick={() => handleOpenWith('android_intent')}
              className="px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left flex items-center justify-between"
            >
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                Android / JivanOS App Chooser
              </span>
              <Share2 className="w-3 h-3 text-emerald-600" />
            </button>
            <button
              type="button"
              onClick={() => handleOpenWith('google_viewer')}
              className="px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left flex items-center justify-between"
            >
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                External PDF Web Viewer
              </span>
              <Globe className="w-3 h-3 text-blue-600" />
            </button>
            <button
              type="button"
              onClick={() => handleOpenWith('download_copy')}
              className="px-2.5 py-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-left flex items-center justify-between"
            >
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                Download &amp; Open in Desktop PDF Reader
              </span>
              <FileText className="w-3 h-3 text-rose-600" />
            </button>
          </div>
        </div>
      )}

      {statusMsg && (
        <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
          ✓ {statusMsg}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 6. LIVE NOTE / SECTION TRANSCLUSION BLOCK (:::include)
// ============================================================================
export interface TranscludableNoteOption {
  id: string;
  title: string;
  body: string;
}

interface IncludePayload {
  noteId: string;
  heading?: string;
}

function parseIncludePayload(raw: string): IncludePayload {
  const trimmed = (raw || '').trim();
  if (!trimmed) return { noteId: '' };
  try {
    const parsed = JSON.parse(trimmed);
    return {
      noteId: typeof parsed.noteId === 'string' ? parsed.noteId : '',
      heading: typeof parsed.heading === 'string' ? parsed.heading : undefined,
    };
  } catch {
    const [noteId, heading] = trimmed.split('#');
    return { noteId: noteId.trim(), heading: heading?.trim() };
  }
}

export function extractHeadingsFromBody(body: string): string[] {
  const result: string[] = [];
  for (const line of (body || '').split('\n')) {
    const m = /^(#{1,6})\s+(.+)$/.exec(line.trim());
    if (m) {
      const clean = stripInlineFormatting(m[2].replace(/^▸\s+/, '').trim());
      if (clean && !result.includes(clean)) {
        result.push(clean);
      }
    }
  }
  return result;
}

function extractTranscludedContent(body: string, heading?: string): string {
  const lines = (body || '').split('\n');
  if (!heading) {
    return lines
      .filter((l) => !l.trim().startsWith(':::'))
      .slice(0, 14)
      .join('\n')
      .trim();
  }
  const targetLower = heading.toLowerCase();
  let capturing = false;
  let capturedLevel = 6;
  const out: string[] = [];

  for (const line of lines) {
    const m = /^(#{1,6})\s+(.+)$/.exec(line.trim());
    if (m) {
      const lvl = m[1].length;
      const text = stripInlineFormatting(m[2].replace(/^▸\s+/, '').trim()).toLowerCase();
      if (!capturing && text.includes(targetLower)) {
        capturing = true;
        capturedLevel = lvl;
        out.push(line);
        continue;
      } else if (capturing && lvl <= capturedLevel) {
        break;
      }
    }
    if (capturing && !line.trim().startsWith(':::')) {
      out.push(line);
    }
  }

  return out.length > 0
    ? out.slice(0, 16).join('\n').trim()
    : lines.slice(0, 10).join('\n').trim();
}

export function NoteTransclusionBlock({
  rawPayload,
  availableNotes = [],
  readOnly = false,
  onChangePayload,
  onOpenNote,
}: {
  rawPayload: string;
  availableNotes?: TranscludableNoteOption[];
  readOnly?: boolean;
  onChangePayload: (next: string) => void;
  onOpenNote?: (noteId: string, heading?: string) => void;
}) {
  const data = useMemo(() => parseIncludePayload(rawPayload), [rawPayload]);
  const targetNote = useMemo(
    () => availableNotes.find((n) => n.id === data.noteId) ?? null,
    [availableNotes, data.noteId]
  );
  const [configuring, setConfiguring] = useState(!data.noteId);

  const headingsInTarget = useMemo(
    () => (targetNote ? extractHeadingsFromBody(targetNote.body) : []),
    [targetNote]
  );

  const previewText = useMemo(
    () =>
      targetNote
        ? extractTranscludedContent(targetNote.body, data.heading)
        : '',
    [targetNote, data.heading]
  );

  return (
    <div className="my-1.5 rounded-xl border-l-4 border-l-violet-500 border border-slate-200/90 dark:border-slate-800 bg-violet-50/30 dark:bg-violet-950/20 p-3 space-y-2 text-xs">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-900/50 text-violet-700 dark:text-violet-300 font-bold text-[10px] uppercase tracking-wider">
            Live Include
          </span>
          <span className="font-bold text-slate-900 dark:text-slate-100 truncate">
            {targetNote ? targetNote.title || 'Untitled Note' : 'Select a note to transclude'}
          </span>
          {data.heading && (
            <span className="text-[11px] font-semibold text-violet-600 dark:text-violet-400 truncate">
              #{data.heading}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!readOnly && (
            <button
              type="button"
              onClick={() => setConfiguring((v) => !v)}
              className="h-6 px-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-medium text-slate-600 dark:text-slate-300"
            >
              {configuring ? 'Done' : 'Change Target'}
            </button>
          )}
          {targetNote && onOpenNote && (
            <button
              type="button"
              onClick={() => onOpenNote(targetNote.id, data.heading)}
              className="h-6 px-2.5 rounded-md bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
            >
              <span>Open Source</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {configuring && !readOnly && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-violet-200/50 dark:border-violet-900/40">
          <select
            value={data.noteId}
            onChange={(e) => {
              const nextId = e.target.value;
              onChangePayload(JSON.stringify({ noteId: nextId, heading: '' }));
            }}
            className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
          >
            <option value="">Choose source note…</option>
            {availableNotes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.title || 'Untitled Note'}
              </option>
            ))}
          </select>

          <select
            value={data.heading || ''}
            disabled={!targetNote}
            onChange={(e) => {
              onChangePayload(
                JSON.stringify({
                  noteId: data.noteId,
                  heading: e.target.value || undefined,
                })
              );
            }}
            className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 disabled:opacity-50"
          >
            <option value="">Entire Note Summary</option>
            {headingsInTarget.map((h) => (
              <option key={h} value={h}>
                Section: #{h}
              </option>
            ))}
          </select>
        </div>
      )}

      {targetNote ? (
        <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-slate-200/70 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed max-h-44 overflow-y-auto">
          {previewText || 'Source note is currently empty.'}
        </div>
      ) : (
        <p className="text-[11px] text-slate-400">
          Pick any note above to embed a live synchronized view of its content or a specific heading section.
        </p>
      )}
    </div>
  );
}

