import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Plus } from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { NoteList } from '../../components/NoteList';

const CSS_PATH = path.resolve(process.cwd(), 'src/index.css');

const SKINS = [
  'warm-cream',
  'emerald-classic',
  'monochrome-red',
  'minimal',
  'funky-stitch',
] as const;
const MODES = ['light', 'dark', 'amoled'] as const;

function parseHexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const channels = parseHexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

function mixHex(fg: string, bg: string, fgWeight: number): string {
  const [fr, fgC, fb] = parseHexToRgb(fg);
  const [br, bgC, bb] = parseHexToRgb(bg);
  const r = Math.round(fr * fgWeight + br * (1 - fgWeight));
  const g = Math.round(fgC * fgWeight + bgC * (1 - fgWeight));
  const b = Math.round(fb * fgWeight + bb * (1 - fgWeight));
  return `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

function extractBlockTokens(css: string, skin: string, mode: string): Record<string, string> {
  const selector = `html[data-skin="${skin}"][data-theme-mode="${mode}"]`;
  const idx = css.indexOf(selector);
  expect(idx, `Missing CSS block for ${selector}`).toBeGreaterThan(-1);
  const start = css.indexOf('{', idx);
  const end = css.indexOf('}', start);
  const body = css.slice(start + 1, end);
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/(--jl-[\w-]+)\s*:\s*([^;]+);/g)) {
    out[m[1]] = m[2].trim();
  }
  return out;
}

describe('PART 7G — Note list surface tone and header title fit', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('defines balanced --jl-list-surface across all 5 skins x 3 modes with WCAG >= 4.5:1 text contrast and >= 3:1 divider contrast', () => {
    const css = fs.readFileSync(CSS_PATH, 'utf8');

    for (const skin of SKINS) {
      for (const mode of MODES) {
        const t = extractBlockTokens(css, skin, mode);
        const page = t['--jl-surface'];
        const list = t['--jl-list-surface'];
        const heading = t['--jl-heading'];
        const muted = t['--jl-muted'];
        const outline = t['--jl-outline'];
        const success = t['--jl-success'];

        expect(list, `${skin}/${mode} missing --jl-list-surface`).toMatch(/^#[0-9A-Fa-f]{6}$/);

        const pageLum = relativeLuminance(page);
        const listLum = relativeLuminance(list);

        if (mode === 'light') {
          expect(list.toUpperCase(), `${skin}/light must never be #FFFFFF`).not.toBe('#FFFFFF');
          expect(listLum, `${skin}/light must be lighter than page`).toBeGreaterThan(pageLum);
        } else {
          expect(list.toUpperCase(), `${skin}/${mode} must never be #000000`).not.toBe('#000000');
          expect(listLum, `${skin}/${mode} must be lighter than page`).toBeGreaterThan(pageLum);
        }

        // Titles and muted text >= 4.5:1 on --jl-list-surface
        expect(contrastRatio(heading, list), `${skin}/${mode} heading`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(muted, list), `${skin}/${mode} muted`).toBeGreaterThanOrEqual(4.5);

        // Muted text >= 4.5:1 on active green tint and selected blue tint
        const activeBg = mixHex(success, list, 0.11);
        const checkedBg = mixHex('#2563EB', list, mode === 'light' ? 0.1 : 0.18);
        expect(contrastRatio(muted, activeBg), `${skin}/${mode} active muted`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(muted, checkedBg), `${skin}/${mode} checked muted`).toBeGreaterThanOrEqual(4.5);

        // 2px neutral divider >= 3:1 against --jl-list-surface
        expect(contrastRatio(outline, list), `${skin}/${mode} divider`).toBeGreaterThanOrEqual(3.0);
      }
    }
  });

  it('uses --jl-list-surface on the notes list container and default flat rows', () => {
    act(() => {
      root.render(
        <NoteList
          heading="All Notes"
          notes={[
            {
              id: 'n1',
              title: 'Surface Check',
              content: 'Testing balanced list surface token.',
              notebookId: null,
              tags: [],
              pinned: false,
              createdAt: '2026-12-21T09:00:00.000Z',
              updatedAt: '2026-12-21T09:00:00.000Z',
              deletedAt: null,
            },
          ]}
          notebooks={[]}
          tags={[]}
          selectedNoteId={null}
          sortBy="updated"
          compact={true}
          onToggleCompact={vi.fn()}
          onSortChange={vi.fn()}
          onSelectNote={vi.fn()}
          onCreateNote={vi.fn()}
          onSoftDeleteNote={vi.fn()}
        />
      );
    });

    const listBox = container.querySelector('[data-testid="notes-list-container"]') as HTMLElement;
    const row = container.querySelector('.jl-note-row[role="button"]') as HTMLElement;
    expect(listBox.className).toContain('bg-[var(--jl-list-surface)]');
    expect(row.className).toContain('bg-[var(--jl-list-surface)]');
    expect(row.className).not.toContain('bg-white');
  });

  it('prioritizes full page titles with compact 36px/44px-hit-area buttons, icon-only New below 360px, count hiding, and max 2px font shrink', () => {
    const titles = [
      'Notes',
      'Notebooks',
      'Tags',
      'Calendar',
      'Pinned',
      'Starred',
      'Day Notes',
      'Reminders',
      'Settings',
      'Bin',
    ];

    for (const title of titles) {
      act(() => {
        root.render(
          <PageHeader
            title={title}
            count={42}
            primaryAction={{
              label: 'New',
              icon: <Plus className="w-3.5 h-3.5" />,
              onClick: vi.fn(),
              ariaLabel: 'New item',
            }}
            sortControl={{
              ariaLabel: 'Sort items',
              value: 'updated',
              direction: 'desc',
              onChange: vi.fn(),
              onDirectionChange: vi.fn(),
              options: [{ id: 'updated', label: 'Last Edited' }],
            }}
            menuAriaLabel="More options"
            menuSections={[
              {
                id: 'view',
                label: 'View',
                items: [{ id: 'a', label: 'Compact', onSelect: vi.fn() }],
              },
            ]}
          />
        );
      });

      const header = container.querySelector('[data-testid="page-header"]') as HTMLElement;
      const h1 = container.querySelector('[data-testid="page-header-title"]') as HTMLElement;
      const countEl = container.querySelector('[data-testid="page-header-count"]') as HTMLElement;
      const newBtn = container.querySelector('[data-testid="header-new-btn"]') as HTMLButtonElement;
      const sortBtn = container.querySelector('[data-testid="header-sort-btn"]') as HTMLButtonElement;
      const menuBtn = container.querySelector('[data-testid="header-menu-btn"]') as HTMLButtonElement;

      expect(header.className).toContain('min-w-0');
      expect(h1.textContent).toBe(title);
      // Font shrinks by at most 2px on narrow phones (20px -> 18px)
      expect(h1.className).toContain('text-[18px]');
      expect(h1.className).toContain('min-[360px]:text-[20px]');
      expect(h1.className).toContain('sm:text-[22px]');
      expect(h1.className).toContain('shrink-0');

      // Item count hides below 360px to protect the title
      expect(countEl.className).toContain('hidden min-[360px]:inline');

      // New label hides below 360px (+ icon only); compact 36px visual with 44px hit area (-inset-1)
      expect(newBtn.className).toContain('h-9');
      expect(newBtn.className).toContain('before:-inset-1');
      expect(newBtn.querySelector('span')?.className).toContain('hidden min-[360px]:inline');

      // Sort & ⋮ are 36px visual icon buttons with 44px hit area (-inset-1)
      expect(sortBtn.className).toContain('w-9 h-9');
      expect(sortBtn.className).toContain('before:-inset-1');
      expect(menuBtn.className).toContain('w-9 h-9');
      expect(menuBtn.className).toContain('before:-inset-1');
    }
  });
});
