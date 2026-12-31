import fs from 'node:fs';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SKIN_ID,
  DEFAULT_STITCH_LEVEL,
  DEFAULT_THEME_MODE,
  REQUIRED_TOKEN_CSS_VARS,
  SKIN_EXPORT_FORMAT,
  THEME_SKINS,
  TOKEN_TO_CSS_VAR,
  applySkinToDocument,
  contrastRatio,
  isValidHexColor,
  parseExportedSkinJson,
  resolveEffectiveThemeConfig,
  resolveSkinFromLegacyPresetId,
  serializeSkinConfig,
  type SkinTokens,
  type ThemeMode,
} from '../themeSkins';
import { ALL_THEME_PALETTES } from '../themePresets';
import { SettingsView } from '../../components/SettingsView';
import type { JivanlekhWorkspaceData, WorkspaceSettings } from '../../types/jivanlekh';
import {
  DEFAULT_BACKUP_RULES,
  DEFAULT_SYNC_RULES,
  createDefaultProviders,
  createInitialWorkspaceData,
} from '../storage';

const MODES: ThemeMode[] = ['light', 'dark', 'amoled'];
const REPO_ROOT = path.resolve(__dirname, '../../..');

describe('Part 5 — Theme tokens, Warm Cream default, Funky skin, stitch level', () => {
  it('defaults to Warm Cream, light mode, and where-it-fits stitch level', () => {
    expect(DEFAULT_SKIN_ID).toBe('warm-cream');
    expect(DEFAULT_THEME_MODE).toBe('light');
    expect(DEFAULT_STITCH_LEVEL).toBe('where-it-fits');
    expect(THEME_SKINS.map((s) => s.id)).toEqual([
      'warm-cream',
      'emerald-classic',
      'monochrome-red',
      'minimal',
      'funky-stitch',
      'cherry',
      'berry',
      'blue',
    ]);

    const warmCream = THEME_SKINS[0].modes.light;
    expect(warmCream.surface.toUpperCase()).toBe('#F6F4E5');
    expect(warmCream.surfaceCard.toUpperCase()).toBe('#FFFFFF');
    expect(warmCream.primary.toUpperCase()).toBe('#5C3A21');
  });

  it('defines all 18 required CSS token roles as valid #RRGGBB hex colors for every skin × mode (24 combinations)', () => {
    expect(REQUIRED_TOKEN_CSS_VARS.length).toBe(18);

    for (const skin of THEME_SKINS) {
      for (const mode of MODES) {
        const tokens = skin.modes[mode];
        for (const [key, cssVar] of Object.entries(TOKEN_TO_CSS_VAR) as Array<
          [keyof SkinTokens, string]
        >) {
          const value = tokens[key];
          expect(
            isValidHexColor(value),
            `${skin.id}/${mode} ${key} (${cssVar}) must be #RRGGBB, got "${value}"`
          ).toBe(true);
        }
      }
    }
  });

  it('meets WCAG 2.1 contrast thresholds (≥4.5:1 text, ≥3.0:1 UI borders) for every skin × mode', () => {
    const failures: string[] = [];

    for (const skin of THEME_SKINS) {
      for (const mode of MODES) {
        const t = skin.modes[mode];
        const textPairs: Array<[string, string, string]> = [
          ['onSurface on surface', t.onSurface, t.surface],
          ['onSurface on surfaceContainer', t.onSurface, t.surfaceContainer],
          ['onSurface on surfaceCard', t.onSurface, t.surfaceCard],
          ['heading on surface', t.heading, t.surface],
          ['heading on surfaceCard', t.heading, t.surfaceCard],
          ['muted on surface', t.muted, t.surface],
          ['muted on surfaceContainer', t.muted, t.surfaceContainer],
          ['muted on surfaceCard', t.muted, t.surfaceCard],
          ['onPrimary on primary', t.onPrimary, t.primary],
          ['onPrimaryContainer on primaryContainer', t.onPrimaryContainer, t.primaryContainer],
          ['onAccent on accent', t.onAccent, t.accent],
          ['success on surface', t.success, t.surface],
          ['success on surfaceContainer', t.success, t.surfaceContainer],
          ['success on surfaceCard', t.success, t.surfaceCard],
          ['warning on surface', t.warning, t.surface],
          ['warning on surfaceContainer', t.warning, t.surfaceContainer],
          ['warning on surfaceCard', t.warning, t.surfaceCard],
          ['danger on surface', t.danger, t.surface],
          ['danger on surfaceContainer', t.danger, t.surfaceContainer],
          ['danger on surfaceCard', t.danger, t.surfaceCard],
        ];
        for (const [label, fg, bg] of textPairs) {
          const ratio = contrastRatio(fg, bg);
          if (ratio < 4.5) {
            failures.push(`${skin.id}/${mode} ${label}: ${ratio.toFixed(2)}:1 (< 4.5:1)`);
          }
        }

        const borderPairs: Array<[string, string, string]> = [
          ['outline on surface', t.outline, t.surface],
          ['outline on surfaceContainer', t.outline, t.surfaceContainer],
          ['outline on surfaceCard', t.outline, t.surfaceCard],
        ];
        for (const [label, fg, bg] of borderPairs) {
          const ratio = contrastRatio(fg, bg);
          if (ratio < 3.0) {
            failures.push(`${skin.id}/${mode} ${label}: ${ratio.toFixed(2)}:1 (< 3.0:1)`);
          }
        }
      }
    }

    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('keeps src/index.css in sync with all 15 skin × mode token blocks and respects reduced motion without blur/external URLs', () => {
    const css = fs.readFileSync(path.join(REPO_ROOT, 'src/index.css'), 'utf8');

    for (const skin of THEME_SKINS) {
      for (const mode of MODES) {
        const selector = `html[data-skin="${skin.id}"][data-theme-mode="${mode}"]`;
        expect(css, `missing selector ${selector}`).toContain(selector);
      }
    }
    for (const cssVar of REQUIRED_TOKEN_CSS_VARS) {
      expect(css, `missing CSS variable ${cssVar}`).toContain(`${cssVar}:`);
    }
    expect(css).toContain('linear(');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).not.toMatch(/https?:\/\//i);
    expect(css).not.toContain('backdrop-filter: blur');
  });

  it('migrates every legacy themePresetId idempotently to a valid skin + mode', () => {
    expect(ALL_THEME_PALETTES.length).toBeGreaterThanOrEqual(10);

    for (const pal of ALL_THEME_PALETTES) {
      const migrated = resolveSkinFromLegacyPresetId(pal.id, pal.colorScheme);
      expect(THEME_SKINS.some((s) => s.id === migrated.skinId)).toBe(true);
      expect(MODES).toContain(migrated.mode);

      const first = resolveEffectiveThemeConfig({
        theme: pal.colorScheme,
        themePresetId: pal.id,
      });
      const second = resolveEffectiveThemeConfig({
        theme: first.mode === 'light' ? 'light' : 'dark',
        themePresetId: pal.id,
        skinId: first.skinId,
        themeMode: first.mode,
        stitchLevel: first.stitchLevel,
      });
      expect(second).toEqual(first);
    }

    expect(resolveSkinFromLegacyPresetId('warm-sepia', 'light')).toEqual({
      skinId: 'warm-cream',
      mode: 'light',
    });
    expect(resolveSkinFromLegacyPresetId('oled-black', 'dark')).toEqual({
      skinId: 'monochrome-red',
      mode: 'amoled',
    });
  });

  it('round-trips skin JSON export/import and rejects malformed inputs cleanly', () => {
    const exported = serializeSkinConfig({
      skinId: 'funky-stitch',
      themeMode: 'amoled',
      stitchLevel: 'everywhere',
      customAccentColor: '#d946ef',
    });
    const parsed = parseExportedSkinJson(exported);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.config.format).toBe(SKIN_EXPORT_FORMAT);
      expect(parsed.config.skinId).toBe('funky-stitch');
      expect(parsed.config.themeMode).toBe('amoled');
      expect(parsed.config.stitchLevel).toBe('everywhere');
      expect(parsed.config.customAccentColor).toBe('#D946EF');
    }

    expect(parseExportedSkinJson('not-json').ok).toBe(false);
    expect(parseExportedSkinJson('[]').ok).toBe(false);
    expect(
      parseExportedSkinJson(JSON.stringify({ format: 'wrong', skinId: 'warm-cream' })).ok
    ).toBe(false);
    expect(
      parseExportedSkinJson(
        JSON.stringify({
          format: SKIN_EXPORT_FORMAT,
          skinId: 'unknown',
          themeMode: 'light',
          stitchLevel: 'off',
        })
      ).ok
    ).toBe(false);
    expect(
      parseExportedSkinJson(
        JSON.stringify({
          format: SKIN_EXPORT_FORMAT,
          skinId: 'warm-cream',
          themeMode: 'sepia',
          stitchLevel: 'off',
        })
      ).ok
    ).toBe(false);
    expect(
      parseExportedSkinJson(
        JSON.stringify({
          format: SKIN_EXPORT_FORMAT,
          skinId: 'warm-cream',
          themeMode: 'light',
          stitchLevel: 'sometimes',
        })
      ).ok
    ).toBe(false);
    expect(
      parseExportedSkinJson(
        JSON.stringify({
          format: SKIN_EXPORT_FORMAT,
          skinId: 'warm-cream',
          themeMode: 'light',
          stitchLevel: 'off',
          customAccentColor: 'red',
        })
      ).ok
    ).toBe(false);
  });

  it('applies data-skin, data-theme-mode, data-stitch, .dark, and all 18 CSS tokens to documentElement', () => {
    const root = document.documentElement;
    applySkinToDocument({
      skinId: 'funky-stitch',
      mode: 'amoled',
      stitchLevel: 'everywhere',
      customAccentColor: '#2563eb',
    });

    expect(root.dataset.skin).toBe('funky-stitch');
    expect(root.dataset.themeMode).toBe('amoled');
    expect(root.dataset.stitch).toBe('everywhere');
    expect(root.classList.contains('dark')).toBe(true);
    for (const cssVar of REQUIRED_TOKEN_CSS_VARS) {
      expect(root.style.getPropertyValue(cssVar)).not.toBe('');
    }
    expect(root.style.getPropertyValue('--jl-accent').toUpperCase()).toBe('#2563EB');

    applySkinToDocument({
      skinId: 'warm-cream',
      mode: 'light',
      stitchLevel: 'where-it-fits',
    });
    expect(root.classList.contains('dark')).toBe(false);
    expect(root.dataset.skin).toBe('warm-cream');
    expect(root.dataset.themeMode).toBe('light');
    expect(root.dataset.stitch).toBe('where-it-fits');
  });

  it('removes hard-coded dark header slabs and pale blue backgrounds from chrome views', () => {
    const files = [
      'src/components/NoteList.tsx',
      'src/components/Sidebar.tsx',
      'src/components/NotebooksTagsManagerView.tsx',
      'src/components/JournalView.tsx',
      'src/components/QuickLogSheet.tsx',
    ];
    const forbidden = [
      '#1e1b4b',
      '#11333b',
      '#18283b',
      '#0c3b31',
      '#1d2436',
      '#33220c',
      '#edf2fa',
      '#eff3fa',
      '#f2f6fc',
    ];

    for (const rel of files) {
      const content = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8').toLowerCase();
      for (const hex of forbidden) {
        expect(content, `${rel} must not contain hard-coded ${hex}`).not.toContain(hex);
      }
    }
  });
});

describe('Part 5 — SettingsView Appearance controls', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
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

  it('renders skin picker, color mode (Light/Dark/AMOLED), stitch selector, custom accent picker, and JSON export/import', () => {
    const workspace: JivanlekhWorkspaceData = createInitialWorkspaceData();
    const settings: WorkspaceSettings = {
      ...workspace.settings,
      skinId: 'warm-cream',
      themeMode: 'light',
      stitchLevel: 'where-it-fits',
    };
    const onUpdateSettings = vi.fn();

    act(() => {
      root.render(
        <SettingsView
          workspace={workspace}
          settings={settings}
          activePalette={ALL_THEME_PALETTES[0]}
          syncRules={DEFAULT_SYNC_RULES}
          backupRules={DEFAULT_BACKUP_RULES}
          providers={createDefaultProviders()}
          onUpdateSettings={onUpdateSettings}
          onSelectThemePalette={vi.fn()}
          onOpenSyncBackupHub={vi.fn()}
          onOpenSyncRules={vi.fn()}
          onOpenBackupRules={vi.fn()}
          onBackupLocalNow={vi.fn()}
          onImportWorkspace={vi.fn(async () => ({}))}
          onImportMarkdownFiles={vi.fn()}
          onImportParsedNotes={vi.fn(async () => ({
            ok: true,
            notesCount: 0,
            notebooksCreated: 0,
            tagsCreated: 0,
            batchId: 'b1',
          }))}
          onLockAppNow={vi.fn()}
          activeSubSection="appearance"
        />
      );
    });

    expect(container.textContent).toContain('Warm Cream');
    expect(container.textContent).toContain('Emerald Classic');
    expect(container.textContent).toContain('Monochrome + Red');
    expect(container.textContent).toContain('Minimal');
    expect(container.textContent).toContain('Funky / Stitch');
    expect(container.textContent).toContain('AMOLED');
    expect(container.textContent).toContain('Where it fits');
    expect(container.textContent).toContain('Export Skin JSON');
    expect(container.textContent).toContain('Import Skin JSON');
    expect(container.querySelector('input[type="color"][aria-label="Custom accent color"]')).not.toBeNull();
    expect(container.querySelector('input[type="file"][aria-label="Import skin JSON file"]')).not.toBeNull();

    const buttons = Array.from(container.querySelectorAll('button'));
    const funkyBtn = buttons.find((b) => b.textContent?.includes('Funky / Stitch'));
    expect(funkyBtn).toBeTruthy();
    act(() => {
      funkyBtn?.click();
    });
    expect(onUpdateSettings).toHaveBeenCalledWith({
      skinId: 'funky-stitch',
      customAccentColor: null,
    });

    const amoledBtn = buttons.find((b) => b.textContent?.trim() === 'AMOLED');
    expect(amoledBtn).toBeTruthy();
    act(() => {
      amoledBtn?.click();
    });
    expect(onUpdateSettings).toHaveBeenCalledWith({
      themeMode: 'amoled',
      theme: 'dark',
    });

    const everywhereBtn = buttons.find((b) => b.textContent?.trim() === 'Everywhere');
    expect(everywhereBtn).toBeTruthy();
    act(() => {
      everywhereBtn?.click();
    });
    expect(onUpdateSettings).toHaveBeenCalledWith({
      stitchLevel: 'everywhere',
    });
  });
});
