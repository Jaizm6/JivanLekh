import React from 'react';
import {
  Book,
  BookMarked,
  BookOpen,
  BookText,
  Bookmark,
  FileText,
  Files,
  Flag,
  Folder,
  FolderOpen,
  Hash,
  Library,
  Notebook,
  NotebookPen,
  NotebookTabs,
  ScrollText,
  StickyNote,
  Tag,
  Tags,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface IconColorPreset {
  id: string;
  label: string;
  hex: string;
}

export const ICON_COLOR_PRESETS: IconColorPreset[] = [
  { id: 'emerald', label: 'Emerald', hex: '#059669' },
  { id: 'teal', label: 'Teal', hex: '#0d9488' },
  { id: 'sky', label: 'Sky', hex: '#0284c7' },
  { id: 'blue', label: 'Blue', hex: '#2563eb' },
  { id: 'indigo', label: 'Indigo', hex: '#4f46e5' },
  { id: 'violet', label: 'Violet', hex: '#7c3aed' },
  { id: 'purple', label: 'Purple', hex: '#9333ea' },
  { id: 'pink', label: 'Pink', hex: '#db2777' },
  { id: 'rose', label: 'Rose', hex: '#e11d48' },
  { id: 'orange', label: 'Orange', hex: '#ea580c' },
  { id: 'amber', label: 'Amber', hex: '#d97706' },
  { id: 'slate', label: 'Slate', hex: '#475569' },
];

export const TAG_COLOR_PRESETS: IconColorPreset[] = [
  { id: 'teal', label: 'Dark Teal', hex: '#115e59' },
  { id: 'indigo', label: 'Midnight Navy', hex: '#1e3a8a' },
  { id: 'magenta', label: 'Deep Plum', hex: '#581c87' },
  { id: 'brown', label: 'Dark Espresso', hex: '#7c2d12' },
  { id: 'olive', label: 'Dark Olive', hex: '#3f6212' },
  { id: 'slate', label: 'Dark Charcoal', hex: '#1e293b' },
];

const LEGACY_TAG_COLOR_MAP: Record<string, string> = {
  teal: 'teal',
  cyan: 'teal',
  sky: 'teal',
  blue: 'indigo',
  indigo: 'indigo',
  violet: 'indigo',
  magenta: 'magenta',
  purple: 'magenta',
  pink: 'magenta',
  burgundy: 'magenta',
  rose: 'magenta',
  brown: 'brown',
  orange: 'brown',
  bronze: 'brown',
  amber: 'brown',
  olive: 'olive',
  emerald: 'olive',
  slate: 'slate',
};

export interface NotebookIconSpec {
  id: string;
  label: string;
  category: 'Notebooks' | 'Folders & Pages';
  defaultColor: string;
  icon: LucideIcon;
}

export const NOTEBOOK_ICON_CATALOG: NotebookIconSpec[] = [
  { id: 'book-open', label: 'Open Book', category: 'Notebooks', defaultColor: 'emerald', icon: BookOpen },
  { id: 'book', label: 'Hardcover Book', category: 'Notebooks', defaultColor: 'blue', icon: Book },
  { id: 'book-marked', label: 'Bookmarked Book', category: 'Notebooks', defaultColor: 'indigo', icon: BookMarked },
  { id: 'book-text', label: 'Text Book', category: 'Notebooks', defaultColor: 'teal', icon: BookText },
  { id: 'notebook', label: 'Spiral Notebook', category: 'Notebooks', defaultColor: 'violet', icon: Notebook },
  { id: 'notebook-pen', label: 'Journal', category: 'Notebooks', defaultColor: 'amber', icon: NotebookPen },
  { id: 'notebook-tabs', label: 'Tabbed Notebook', category: 'Notebooks', defaultColor: 'rose', icon: NotebookTabs },
  { id: 'library', label: 'Notebook Shelf', category: 'Notebooks', defaultColor: 'orange', icon: Library },
  { id: 'folder', label: 'Folder', category: 'Folders & Pages', defaultColor: 'sky', icon: Folder },
  { id: 'folder-open', label: 'Open Folder', category: 'Folders & Pages', defaultColor: 'emerald', icon: FolderOpen },
  { id: 'file-text', label: 'Note Page', category: 'Folders & Pages', defaultColor: 'blue', icon: FileText },
  { id: 'files', label: 'Pages Stack', category: 'Folders & Pages', defaultColor: 'indigo', icon: Files },
  { id: 'sticky-note', label: 'Sticky Note', category: 'Folders & Pages', defaultColor: 'amber', icon: StickyNote },
  { id: 'scroll-text', label: 'Scroll Notes', category: 'Folders & Pages', defaultColor: 'purple', icon: ScrollText },
];

export interface TagIconSpec {
  id: string;
  label: string;
  defaultColor: string;
  icon: LucideIcon;
}

export const TAG_ICON_CATALOG: TagIconSpec[] = [
  { id: 'hash', label: 'Hash', defaultColor: 'teal', icon: Hash },
  { id: 'tag', label: 'Tag', defaultColor: 'olive', icon: Tag },
  { id: 'tags', label: 'Multi-Tag', defaultColor: 'indigo', icon: Tags },
  { id: 'bookmark', label: 'Bookmark', defaultColor: 'brown', icon: Bookmark },
  { id: 'flag', label: 'Flag', defaultColor: 'slate', icon: Flag },
];

function hashSeedString(seed?: string | null): number {
  const s = (seed || '').trim().toLowerCase();
  if (!s) return 0;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function getIconColorPreset(
  colorId?: string | null,
  fallbackId = 'emerald'
): IconColorPreset {
  return (
    ICON_COLOR_PRESETS.find((c) => c.id === colorId) ??
    ICON_COLOR_PRESETS.find((c) => c.id === fallbackId) ??
    ICON_COLOR_PRESETS[0]
  );
}

export function getTagColorPreset(
  colorId?: string | null,
  fallbackId = 'teal'
): IconColorPreset {
  if (colorId && /^#[0-9a-f]{3,8}$/i.test(colorId.trim())) {
    const hex = colorId.trim().toLowerCase();
    return { id: hex, label: hex.toUpperCase(), hex };
  }
  const mappedId = colorId ? (LEGACY_TAG_COLOR_MAP[colorId] ?? colorId) : undefined;
  return (
    TAG_COLOR_PRESETS.find((c) => c.id === mappedId) ??
    TAG_COLOR_PRESETS.find((c) => c.id === fallbackId) ??
    TAG_COLOR_PRESETS[0]
  );
}

export function getNotebookIconSpec(
  iconId?: string | null,
  seedName?: string | null
): NotebookIconSpec {
  if (iconId) {
    const found = NOTEBOOK_ICON_CATALOG.find((i) => i.id === iconId);
    if (found) return found;
  }
  if (seedName && seedName.trim()) {
    const lower = seedName.trim().toLowerCase();
    if (lower === 'general') return NOTEBOOK_ICON_CATALOG[0];
    if (lower.includes('journal') || lower.includes('diary') || lower.includes('daily')) {
      return NOTEBOOK_ICON_CATALOG.find((i) => i.id === 'notebook-pen') ?? NOTEBOOK_ICON_CATALOG[1];
    }
    if (lower.includes('engineer') || lower.includes('code') || lower.includes('spec') || lower.includes('arch')) {
      return NOTEBOOK_ICON_CATALOG.find((i) => i.id === 'file-text') ?? NOTEBOOK_ICON_CATALOG[1];
    }
    const idx = hashSeedString(seedName) % NOTEBOOK_ICON_CATALOG.length;
    return NOTEBOOK_ICON_CATALOG[idx];
  }
  return NOTEBOOK_ICON_CATALOG[0];
}

export function getTagIconSpec(iconId?: string | null): TagIconSpec {
  return TAG_ICON_CATALOG.find((i) => i.id === iconId) ?? TAG_ICON_CATALOG[0];
}

export function resolveTagColorPreset(tag?: {
  color?: string | null;
  name?: string | null;
  iconId?: string | null;
} | null, fallbackName?: string | null): IconColorPreset {
  if (tag?.color) {
    if (/^#[0-9a-f]{3,8}$/i.test(tag.color.trim())) {
      const hex = tag.color.trim().toLowerCase();
      return { id: hex, label: hex.toUpperCase(), hex };
    }
    const mappedId = LEGACY_TAG_COLOR_MAP[tag.color];
    if (mappedId) {
      return getTagColorPreset(mappedId);
    }
  }
  const seed = (tag?.name || fallbackName || '').trim().toLowerCase();
  if (seed) {
    // Dedicated editorial tag palette — completely distinct from bright Color Labels
    if (seed === 'privacy' || seed === 'security' || seed === 'vault') return getTagColorPreset('indigo');
    if (seed === 'sync' || seed === 'cloud' || seed === 'backup') return getTagColorPreset('teal');
    if (seed === 'mobile' || seed === 'app' || seed === 'device') return getTagColorPreset('brown');
    if (seed === 'daily' || seed === 'today' || seed === 'routine') return getTagColorPreset('olive');
    if (seed === 'journal' || seed === 'diary' || seed === 'life') return getTagColorPreset('magenta');
    if (seed === 'work' || seed === 'project' || seed === 'meeting') return getTagColorPreset('indigo');
    if (seed === 'urgent' || seed === 'priority' || seed === 'important') return getTagColorPreset('magenta');
    if (seed === 'finance' || seed === 'expense' || seed === 'budget') return getTagColorPreset('slate');
    const preset = TAG_COLOR_PRESETS[hashSeedString(seed) % TAG_COLOR_PRESETS.length];
    return preset;
  }
  const spec = getTagIconSpec(tag?.iconId);
  return getTagColorPreset(spec.defaultColor, 'teal');
}

export function resolveNotebookColorPreset(notebook?: {
  iconColor?: string | null;
  iconId?: string | null;
  name?: string | null;
} | null): IconColorPreset {
  if (notebook?.iconColor) {
    if (/^#[0-9a-f]{3,8}$/i.test(notebook.iconColor.trim())) {
      const hex = notebook.iconColor.trim().toLowerCase();
      return { id: hex, label: hex.toUpperCase(), hex };
    }
    const found = ICON_COLOR_PRESETS.find((c) => c.id === notebook.iconColor);
    if (found) return found;
  }
  if (notebook?.iconId) {
    const spec = getNotebookIconSpec(notebook.iconId);
    return getIconColorPreset(spec.defaultColor);
  }
  const seed = (notebook?.name || '').trim().toLowerCase();
  if (seed) {
    if (seed === 'general') return getIconColorPreset('emerald');
    if (seed.includes('journal') || seed.includes('daily')) return getIconColorPreset('blue');
    if (seed.includes('engineer') || seed.includes('spec') || seed.includes('arch')) return getIconColorPreset('orange');
    const spec = getNotebookIconSpec(null, notebook?.name);
    return getIconColorPreset(spec.defaultColor);
  }
  return getIconColorPreset('emerald');
}

export function NotebookIconBadge({
  iconId,
  iconColor,
  name,
  size = 'sm',
  className = '',
}: {
  iconId?: string | null;
  iconColor?: string | null;
  name?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const spec = getNotebookIconSpec(iconId, name);
  const color = resolveNotebookColorPreset({ iconColor, iconId, name });
  const Icon = spec.icon;

  const boxSizes = {
    xs: 'w-5 h-5 rounded-md',
    sm: 'w-6 h-6 rounded-lg',
    md: 'w-8 h-8 rounded-xl',
    lg: 'w-10 h-10 rounded-2xl',
  }[size];

  const iconSizes = {
    xs: 'w-3 h-3',
    sm: 'w-3.5 h-3.5',
    md: 'w-4 h-4',
    lg: 'w-5 h-5',
  }[size];

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 ${boxSizes} ${className}`}
      style={{
        backgroundColor: `${color.hex}22`,
        color: color.hex,
        boxShadow: `inset 0 0 0 1px ${color.hex}48`,
      }}
    >
      <Icon className={iconSizes} />
    </span>
  );
}

export function TagIconBadge({
  iconId,
  colorId,
  name,
  size = 'xs',
  className = '',
}: {
  iconId?: string | null;
  colorId?: string | null;
  name?: string | null;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}) {
  const spec = getTagIconSpec(iconId);
  const color = resolveTagColorPreset({ color: colorId, name, iconId }, name);
  const Icon = spec.icon;

  const iconSizes = {
    xs: 'w-3.5 h-3.5',
    sm: 'w-4 h-4',
    md: 'w-[18px] h-[18px]',
  }[size];

  return (
    <span
      className={`inline-flex items-center justify-center shrink-0 ${className}`}
      style={{ color: color.hex }}
    >
      <Icon className={`${iconSizes} stroke-[2.1]`} />
    </span>
  );
}
