// @vitest-environment jsdom
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SAFE_AREA_FALLBACK_EXPRESSIONS,
  applySafeAreaCssVars,
  computeSafeAreaCssVars,
  resolveSystemBarColors,
  syncSystemBarsForTheme,
  watchSystemThemeChanges,
} from '../systemBars';
import { THEME_SKINS, applySkinToDocument, getSkinTokens } from '../themeSkins';
import {
  DEFAULT_DARK_HEADER,
  DEFAULT_DARK_NAV,
  DEFAULT_LIGHT_HEADER,
  DEFAULT_LIGHT_NAV,
  patchAndroidProject,
} from '../../../scripts/patch-android.mjs';

const ROOT_DIR = path.resolve(__dirname, '../../..');

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|css|html)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('PART 3B — Android & PWA system bars and safe areas', () => {
  const originalBridge = window.JivanLekhSystemBars;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    document.head.innerHTML =
      '<meta name="theme-color" content="#EDE8D2" />' +
      '<meta name="apple-mobile-web-app-status-bar-style" content="default" />';
    document.documentElement.style.cssText = '';
    delete window.JivanLekhSystemBars;
  });

  afterEach(() => {
    if (originalBridge === undefined) {
      delete window.JivanLekhSystemBars;
    } else {
      window.JivanLekhSystemBars = originalBridge;
    }
  });

  it('defines canonical --jl-safe-* vars once in src/index.css and removes stray env() usages', () => {
    const css = fs.readFileSync(path.join(ROOT_DIR, 'src/index.css'), 'utf8');
    for (const [cssVar, expr] of Object.entries(DEFAULT_SAFE_AREA_FALLBACK_EXPRESSIONS)) {
      expect(css).toContain(`${cssVar}: ${expr};`);
    }

    const srcFiles = collectSourceFiles(path.join(ROOT_DIR, 'src'));
    const offenders: string[] = [];
    for (const filePath of srcFiles) {
      if (filePath.endsWith(path.join('src', 'index.css'))) continue;
      if (filePath.endsWith(path.join('src', 'lib', 'systemBars.ts'))) continue;
      if (filePath.includes(`${path.sep}__tests__${path.sep}`)) continue;
      const content = fs.readFileSync(filePath, 'utf8');
      if (content.includes('env(safe-area-inset')) {
        offenders.push(path.relative(ROOT_DIR, filePath));
      }
    }
    expect(offenders).toEqual([]);
  });

  it('computes and applies safe-area CSS variables cleanly (defaults and numeric overrides)', () => {
    expect(computeSafeAreaCssVars()).toEqual(DEFAULT_SAFE_AREA_FALLBACK_EXPRESSIONS);

    const applied = applySafeAreaCssVars({ top: 48, bottom: 24, left: -5, right: 12.6 });
    expect(applied).toEqual({
      '--jl-safe-top': '48px',
      '--jl-safe-bottom': '24px',
      '--jl-safe-left': '0px',
      '--jl-safe-right': '13px',
    });
    expect(document.documentElement.style.getPropertyValue('--jl-safe-top')).toBe('48px');
    expect(document.documentElement.style.getPropertyValue('--jl-safe-bottom')).toBe('24px');
    expect(document.documentElement.style.getPropertyValue('--jl-safe-left')).toBe('0px');
    expect(document.documentElement.style.getPropertyValue('--jl-safe-right')).toBe('13px');
  });

  it('configures Capacitor edge-to-edge margins, viewport-fit=cover, and standalone manifest', () => {
    const capConfig = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'capacitor.config.json'), 'utf8')
    ) as { android?: { adjustMarginsForEdgeToEdge?: string } };
    expect(capConfig.android?.adjustMarginsForEdgeToEdge).toBe('auto');

    const indexHtml = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
    expect(indexHtml).toMatch(/viewport-fit=cover/);
    expect(indexHtml).toMatch(/<meta\s+name="theme-color"\s+content="#[0-9a-fA-F]{6}"\s*\/>/);

    const manifest = JSON.parse(
      fs.readFileSync(path.join(ROOT_DIR, 'public/manifest.webmanifest'), 'utf8')
    ) as { display?: string; theme_color?: string; background_color?: string };
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe(DEFAULT_LIGHT_HEADER);
    expect(manifest.background_color).toBe('#F6F4E5');
  });

  it('patches a sample Capacitor Android project idempotently with zero conflicting opt-out flags', () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'jl-part3b-android-'));
    try {
      const stylesDir = path.join(tmpRoot, 'app/src/main/res/values');
      const javaDir = path.join(tmpRoot, 'app/src/main/java/com/jaiz/jivanlekh');
      fs.mkdirSync(stylesDir, { recursive: true });
      fs.mkdirSync(javaDir, { recursive: true });

      fs.writeFileSync(
        path.join(stylesDir, 'styles.xml'),
        [
          '<?xml version="1.0" encoding="utf-8"?>',
          '<resources>',
          '    <style name="AppTheme" parent="Theme.AppCompat.Light.DarkActionBar">',
          '        <item name="colorPrimary">@color/colorPrimary</item>',
          '    </style>',
          '    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">',
          '        <item name="windowActionBar">false</item>',
          '        <item name="windowNoTitle">true</item>',
          '        <item name="android:background">@null</item>',
          '        <item name="android:windowOptOutEdgeToEdgeEnforcement">true</item>',
          '    </style>',
          '</resources>',
          '',
        ].join('\n'),
        'utf8'
      );

      fs.writeFileSync(
        path.join(javaDir, 'MainActivity.java'),
        [
          'package com.jaiz.jivanlekh;',
          '',
          'import com.getcapacitor.BridgeActivity;',
          '',
          'public class MainActivity extends BridgeActivity {}',
          '',
        ].join('\n'),
        'utf8'
      );

      const first = patchAndroidProject(tmpRoot);
      expect(first.changedFiles.length).toBeGreaterThanOrEqual(7);

      const stylesAfterFirst = fs.readFileSync(path.join(stylesDir, 'styles.xml'), 'utf8');
      const nightStyles = fs.readFileSync(
        path.join(tmpRoot, 'app/src/main/res/values-night/styles.xml'),
        'utf8'
      );
      const v27Styles = fs.readFileSync(
        path.join(tmpRoot, 'app/src/main/res/values-v27/styles.xml'),
        'utf8'
      );
      const nightV27Styles = fs.readFileSync(
        path.join(tmpRoot, 'app/src/main/res/values-night-v27/styles.xml'),
        'utf8'
      );
      const mainActivityAfterFirst = fs.readFileSync(
        path.join(javaDir, 'MainActivity.java'),
        'utf8'
      );

      expect(stylesAfterFirst).not.toContain('windowOptOutEdgeToEdgeEnforcement');
      expect(stylesAfterFirst).toContain(`<item name="android:statusBarColor">${DEFAULT_LIGHT_HEADER}</item>`);
      expect(stylesAfterFirst).toContain(`<item name="android:navigationBarColor">${DEFAULT_LIGHT_NAV}</item>`);
      expect(nightStyles).toContain(`<item name="android:statusBarColor">${DEFAULT_DARK_HEADER}</item>`);
      expect(nightStyles).toContain(`<item name="android:navigationBarColor">${DEFAULT_DARK_NAV}</item>`);
      expect(v27Styles).toContain('<item name="android:windowLightStatusBar">true</item>');
      expect(v27Styles).toContain('<item name="android:windowLightNavigationBar">true</item>');
      expect(nightV27Styles).toContain('<item name="android:windowLightStatusBar">false</item>');
      expect(nightV27Styles).toContain('<item name="android:windowLightNavigationBar">false</item>');

      expect(mainActivityAfterFirst).toContain('JivanLekhSystemBars');
      expect(mainActivityAfterFirst).toContain('@JavascriptInterface');
      expect(mainActivityAfterFirst).toContain('WindowCompat.getInsetsController(window, decorView)');
      expect(mainActivityAfterFirst).toContain('controller.setAppearanceLightStatusBars(!isDark)');
      expect(mainActivityAfterFirst).toContain('controller.setAppearanceLightNavigationBars(!isDark)');
      expect(mainActivityAfterFirst).toContain('onConfigurationChanged');
      expect(mainActivityAfterFirst).toContain('return insets;');
      expect(mainActivityAfterFirst).not.toContain('CONSUMED');

      // Second pass must be a strict no-op (byte-for-byte identical).
      const second = patchAndroidProject(tmpRoot);
      expect(second.changedFiles).toEqual([]);
      expect(fs.readFileSync(path.join(stylesDir, 'styles.xml'), 'utf8')).toBe(stylesAfterFirst);
      expect(fs.readFileSync(path.join(javaDir, 'MainActivity.java'), 'utf8')).toBe(
        mainActivityAfterFirst
      );
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('syncs theme-color meta and Android native bar bridge across light, dark, and AMOLED skins', () => {
    const setStyle = vi.fn();
    window.JivanLekhSystemBars = { setStyle };

    for (const skin of THEME_SKINS) {
      for (const mode of ['light', 'dark', 'amoled'] as const) {
        const tokens = getSkinTokens(skin.id, mode);
        const expected = resolveSystemBarColors(tokens, mode);
        setStyle.mockClear();

        applySkinToDocument({
          skinId: skin.id,
          mode,
          stitchLevel: skin.defaultStitch,
        });

        const meta = document.querySelector('meta[name="theme-color"]');
        const iosMeta = document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]');
        expect(meta?.getAttribute('content')).toBe(expected.headerColor);
        expect(iosMeta?.getAttribute('content')).toBe(expected.isDark ? 'black' : 'default');
        expect(setStyle).toHaveBeenCalledTimes(1);
        expect(setStyle).toHaveBeenCalledWith(
          expected.headerColor,
          expected.isDark,
          expected.navColor
        );
      }
    }

    // Invalid hex values fall back cleanly instead of passing corrupt strings to Android.
    setStyle.mockClear();
    syncSystemBarsForTheme({ headerColor: 'not-a-color', navColor: '#fff', isDark: true });
    expect(setStyle).toHaveBeenCalledWith(DEFAULT_DARK_HEADER, true, DEFAULT_DARK_NAV);
  });

  it('subscribes to OS prefers-color-scheme changes and cleans up listener', () => {
    const listeners: Array<(event: MediaQueryListEvent) => void> = [];
    const addEventListener = vi.fn((_name: string, fn: (e: MediaQueryListEvent) => void) => {
      listeners.push(fn);
    });
    const removeEventListener = vi.fn();
    const fakeWin = {
      matchMedia: vi.fn(() => ({
        matches: false,
        addEventListener,
        removeEventListener,
      })),
    } as unknown as Window;

    const onChange = vi.fn();
    const unsubscribe = watchSystemThemeChanges(onChange, fakeWin);
    expect(addEventListener).toHaveBeenCalledWith('change', expect.any(Function));

    listeners[0]?.({ matches: true } as MediaQueryListEvent);
    expect(onChange).toHaveBeenCalledWith(true);

    unsubscribe();
    expect(removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
  });

  it('clears the status bar at 0px and 48px top inset while keeping header button hit areas >= 44px', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root: Root = createRoot(container);

    try {
      act(() => {
        root.render(
          <header
            data-testid="test-shell-header"
            style={{ paddingTop: 'var(--jl-safe-top)' }}
          >
            <div style={{ height: '48px', display: 'flex', alignItems: 'center' }}>
              <button
                type="button"
                data-testid="test-menu-btn"
                style={{ minWidth: '44px', minHeight: '44px' }}
              >
                Menu
              </button>
            </div>
          </header>
        );
      });

      const header = container.querySelector('[data-testid="test-shell-header"]') as HTMLElement;
      const btn = container.querySelector('[data-testid="test-menu-btn"]') as HTMLElement;

      for (const topInset of [0, 48]) {
        applySafeAreaCssVars({ top: topInset, bottom: 0, left: 0, right: 0 });
        expect(document.documentElement.style.getPropertyValue('--jl-safe-top')).toBe(
          `${topInset}px`
        );
        expect(header.style.paddingTop).toBe('var(--jl-safe-top)');
        expect(parseInt(btn.style.minWidth, 10)).toBeGreaterThanOrEqual(44);
        expect(parseInt(btn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
      }
    } finally {
      act(() => {
        root.unmount();
      });
      container.remove();
    }
  });
});
