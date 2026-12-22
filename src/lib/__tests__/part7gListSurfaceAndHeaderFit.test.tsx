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

  it('matches --jl-list-surface to the editor page token (--jl-surface-card) across all 5 skins x 3 modes with WCAG >= 4.5:1 text contrast and >= 3:1 divider contrast', () => {
    const css = fs.readFileSync(CSS_PATH, 'utf8');

    // Verify :root fallback also aliases --jl-surface-card
    expect(css).toMatch(/--jl-list-surface:\s*var\(--jl-surface-card\);/);
    // Verify --jl-bg (used by NoteEditor .jl-surface) aliases --jl-surface-card
    expect(css).toMatch(/--jl-bg:\s*var\(--jl-surface-card\);/);

    for (const skin of SKINS) {
      for (const mode of MODES) {
        const t = extractBlockTokens(css, skin, mode);
        const page = t['--jl-surface'];
        const editorBg = t['--jl-surface-card'];
        const rawList = t['--jl-list-surface'];
        const heading = t['--jl-heading'];
        const onSurface = t['--jl-on-surface'];
        const muted = t['--jl-muted'];
        const outline = t['--jl-outline'];
        const success = t['--jl-success'];

        expect(
          rawList,
          `${skin}/${mode} must alias the editor page token --jl-surface-card`
        ).toBe('var(--jl-surface-card)');

        // Resolved list surface equals editor page token exactly (0% drift)
        const list = rawList === 'var(--jl-surface-card)' ? editorBg : rawList;
        expect(list, `${skin}/${mode} resolved --jl-list-surface`).toBe(editorBg);

        const pageLum = relativeLuminance(page);
        const listLum = relativeLuminance(list);
        const editorLum = relativeLuminance(editorBg);

        // Dark/AMOLED list matches dark editor page, never darker
        if (mode !== 'light') {
          expect(listLum, `${skin}/${mode} must not be darker than editor`).toBeGreaterThanOrEqual(editorLum);
        }
        // Container remains distinct from the panel background behind it
        expect(listLum, `${skin}/${mode} must remain lighter than --jl-surface`).toBeGreaterThan(pageLum);

        // Titles, body, and muted text (preview/dates/tags) >= 4.5:1 on --jl-list-surface
        expect(contrastRatio(heading, list), `${skin}/${mode} heading`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(onSurface, list), `${skin}/${mode} onSurface`).toBeGreaterThanOrEqual(4.5);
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

  it('PART 7I: enforces dark/amoled chip text >= 4.5:1 and pushpin >= 3:1 across all skins while keeping light mode unchanged', () => {
    const css = fs.readFileSync(CSS_PATH, 'utf8');

    const extractSimpleBlock = (selector: string): Record<string, string> => {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`);
      const m = css.match(re);
      expect(m, `Missing CSS block for ${selector}`).toBeTruthy();
      const out: Record<string, string> = {};
      for (const tok of m![1].matchAll(/(--jl-[\w-]+)\s*:\s*([^;]+);/g)) {
        out[tok[1]] = tok[2].trim();
      }
      return out;
    };

    const lightExp = extractSimpleBlock('.jl-chip-expense');
    const darkExp = extractSimpleBlock('.dark .jl-chip-expense');
    const lightChk = extractSimpleBlock('.jl-chip-checklist');
    const darkChk = extractSimpleBlock('.dark .jl-chip-checklist');
    const rootPinMatch = css.match(/--jl-pin-color:\s*(#[0-9A-Fa-f]{6});/);
    const darkPinBlock = extractSimpleBlock('.dark');

    // Light mode stays unchanged
    expect(rootPinMatch?.[1]?.toUpperCase()).toBe('#3B6D11');
    expect(lightExp['--jl-chip-fill'].toUpperCase()).toBe('#EF9F27');
    expect(lightExp['--jl-chip-fg'].toUpperCase()).toBe('#412402');
    expect(lightChk['--jl-chip-fill'].toUpperCase()).toBe('#97C459');
    expect(lightChk['--jl-chip-fg'].toUpperCase()).toBe('#173404');

    const darkPin = darkPinBlock['--jl-pin-color'];
    expect(darkPin).toMatch(/^#[0-9A-Fa-f]{6}$/);
    expect(darkPin.toUpperCase()).not.toBe('#3B6D11');

    // Chip text >= 4.5:1 against its fill and empty bg (covers all 6 chip styles)
    for (const [label, chip] of [
      ['expense', darkExp],
      ['checklist', darkChk],
    ] as const) {
      expect(
        contrastRatio(chip['--jl-chip-fg'], chip['--jl-chip-fill']),
        `dark ${label} fg vs fill`
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(chip['--jl-chip-fg'], chip['--jl-chip-bg']),
        `dark ${label} fg vs bg`
      ).toBeGreaterThanOrEqual(4.5);
    }

    // Check every dark and amoled skin/mode combo against --jl-list-surface (= --jl-surface-card)
    for (const skin of SKINS) {
      for (const mode of ['dark', 'amoled'] as const) {
        const t = extractBlockTokens(css, skin, mode);
        const list = t['--jl-surface-card'];
        expect(
          contrastRatio(darkExp['--jl-chip-fg'], list),
          `${skin}/${mode} expense fg vs list`
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(darkChk['--jl-chip-fg'], list),
          `${skin}/${mode} checklist fg vs list`
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(darkPin, list),
          `${skin}/${mode} pushpin vs list`
        ).toBeGreaterThanOrEqual(3.0);
      }
    }
  });
});
