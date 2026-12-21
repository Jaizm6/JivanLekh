import fs from 'fs';
import path from 'path';
import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  COMPLETION_BURST_DURATION_MS,
  FIRST_RENDER_STAGGER_MAX_ITEMS,
  FIRST_RENDER_STAGGER_STEP_MS,
  GESTURE_DISTANCE_THRESHOLD,
  GESTURE_VELOCITY_THRESHOLD_PX_MS,
  MAX_COMPLETION_BURST_PARTICLES,
  MOTION_DURATIONS,
  MOTION_EASINGS,
  animateCompositor,
  applyPerformanceModeToDocument,
  clearImageCacheForTests,
  createGestureSheetController,
  detectLowEndDevice,
  getFirstRenderStaggerDelayMs,
  isImageCachedSync,
  markImageCached,
  popStarOrBadge,
  shouldEnablePerfLite,
  spawnCompletionBurst,
} from '../../utils/motion';
import { SwipeableSheet } from '../../components/ui/SwipeableSheet';
import { SwipeableToast } from '../../components/ui/SwipeableToast';
import { NoteList } from '../../components/NoteList';
import { SettingsView } from '../../components/SettingsView';
import { ALL_THEME_PALETTES } from '../themePresets';
import {
  DEFAULT_BACKUP_RULES,
  DEFAULT_SYNC_RULES,
  createDefaultProviders,
  createInitialWorkspaceData,
} from '../storage';
import type { NoteItem } from '../../types/jivanlekh';

const NOW = '2026-12-20T10:00:00.000Z';

function makeNote(overrides: Partial<NoteItem> = {}): NoteItem {
  const id = overrides.id ?? `note_${Math.random().toString(36).slice(2, 8)}`;
  return {
    id,
    title: 'Sample Note',
    content: 'Plain note content',
    notebookId: null,
    tags: [],
    pinned: false,
    favorite: false,
    locked: false,
    deletedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function mockMatchMedia(prefersReduced: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches:
        prefersReduced && query.includes('prefers-reduced-motion: reduce'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('Shared Motion & 1:1 Gesture System', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    document.documentElement.removeAttribute('data-perf');
    mockMatchMedia(false);
    clearImageCacheForTests();
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    document.documentElement.removeAttribute('data-perf');
    vi.restoreAllMocks();
  });

  describe('Shared duration & easing tokens', () => {
    it('defines exact compositor motion durations and spring/edge easings', () => {
      expect(MOTION_DURATIONS.micro).toBe(140);
      expect(MOTION_DURATIONS.press).toBe(160);
      expect(MOTION_DURATIONS.tab).toBe(160);
      expect(MOTION_DURATIONS.detailTab).toBe(160);
      expect(MOTION_DURATIONS.drawerOpen).toBe(260);
      expect(MOTION_DURATIONS.drawerClose).toBe(225);
      expect(MOTION_DURATIONS.sheetOpen).toBe(260);
      expect(MOTION_DURATIONS.sheetClose).toBe(225);
      expect(MOTION_DURATIONS.toastOpen).toBe(240);
      expect(MOTION_DURATIONS.toastClose).toBe(200);
      expect(MOTION_DURATIONS.badgePop).toBe(180);
      expect(COMPLETION_BURST_DURATION_MS).toBe(600);
      expect(MOTION_DURATIONS.reducedFade).toBe(100);
      expect(MOTION_DURATIONS.lite).toBe(150);

      expect(MOTION_EASINGS.floatingSpring).toBe(
        'cubic-bezier(0.34, 1.56, 0.64, 1)'
      );
      expect(MOTION_EASINGS.edgeDamped).toBe(
        'cubic-bezier(0.22, 1, 0.36, 1)'
      );
    });
  });

  describe('Compositor WAAPI helper, bursts & reduced/lite profiles', () => {
    it('runs animateCompositor with transform/opacity, 100ms opacity under reduced motion, and 150ms ease-out under lite', () => {
      const el = document.createElement('div');
      const animateSpy = vi.fn(
        (
          _keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
          _options?: number | KeyframeAnimationOptions
        ) => ({
          finished: Promise.resolve(),
          cancel: vi.fn(),
          currentTime: 0,
          effect: { getTiming: () => ({ duration: 160 }) },
        })
      );
      (el as unknown as { animate: typeof animateSpy }).animate = animateSpy;

      animateCompositor(
        el,
        [
          { transform: 'scale(0.9)', opacity: 0 },
          { transform: 'scale(1)', opacity: 1 },
        ],
        { duration: 180, floating: true }
      );
      expect(animateSpy).toHaveBeenCalledTimes(1);
      expect(animateSpy.mock.calls[0][1]).toMatchObject({
        duration: 180,
        easing: MOTION_EASINGS.floatingSpring,
      });

      // Reduced motion -> 100ms linear opacity fade only
      mockMatchMedia(true);
      animateCompositor(
        el,
        [
          { transform: 'translate3d(0, 10px, 0)', opacity: 0 },
          { transform: 'translate3d(0, 0, 0)', opacity: 1 },
        ],
        { duration: 260, floating: true }
      );
      expect(animateSpy.mock.calls[1][0]).toEqual([
        { opacity: 0 },
        { opacity: 1 },
      ]);
      expect(animateSpy.mock.calls[1][1]).toMatchObject({
        duration: 100,
        easing: 'linear',
      });

      // Performance Lite -> max 150ms ease-out
      mockMatchMedia(false);
      document.documentElement.setAttribute('data-perf', 'lite');
      animateCompositor(
        el,
        [
          { transform: 'scale(0.95)', opacity: 0 },
          { transform: 'scale(1)', opacity: 1 },
        ],
        { duration: 260, floating: true }
      );
      expect(animateSpy.mock.calls[2][1]).toMatchObject({
        duration: 150,
        easing: 'ease-out',
      });
    });

    it('spawns completion burst capped at 20 particles over 600ms, and suppresses under reduced motion or lite mode', () => {
      vi.useFakeTimers();
      const target = document.createElement('button');
      target.getBoundingClientRect = () =>
        ({
          left: 100,
          top: 100,
          width: 24,
          height: 24,
          right: 124,
          bottom: 124,
          x: 100,
          y: 100,
          toJSON: () => ({}),
        }) as DOMRect;
      document.body.appendChild(target);

      spawnCompletionBurst(target, { particleCount: 40 });
      let burst = document.body.querySelector('[data-jl-completion-burst="true"]');
      expect(burst).toBeTruthy();
      expect(burst!.children.length).toBeLessThanOrEqual(
        MAX_COMPLETION_BURST_PARTICLES
      );
      expect(burst!.children.length).toBe(20);

      vi.advanceTimersByTime(COMPLETION_BURST_DURATION_MS + 10);
      expect(
        document.body.querySelector('[data-jl-completion-burst="true"]')
      ).toBeNull();

      // Suppressed in Performance Lite
      document.documentElement.setAttribute('data-perf', 'lite');
      spawnCompletionBurst(target);
      expect(
        document.body.querySelector('[data-jl-completion-burst="true"]')
      ).toBeNull();

      // Suppressed in prefers-reduced-motion: reduce
      document.documentElement.removeAttribute('data-perf');
      mockMatchMedia(true);
      spawnCompletionBurst(target);
      expect(
        document.body.querySelector('[data-jl-completion-burst="true"]')
      ).toBeNull();

      target.remove();
      vi.useRealTimers();
    });

    it('pops star/badge using 180ms floating spring', () => {
      const icon = document.createElement('span');
      const animateSpy = vi.fn(
        (
          _keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
          _options?: number | KeyframeAnimationOptions
        ) => ({
          finished: Promise.resolve(),
          cancel: vi.fn(),
          currentTime: 0,
          effect: { getTiming: () => ({ duration: 180 }) },
        })
      );
      (icon as unknown as { animate: typeof animateSpy }).animate = animateSpy;

      popStarOrBadge(icon);
      expect(animateSpy).toHaveBeenCalledTimes(1);
      expect(animateSpy.mock.calls[0][1]).toMatchObject({
        duration: 180,
        easing: MOTION_EASINGS.floatingSpring,
      });
    });
  });

  describe('Unified Gesture Sheet State Machine & 1:1 Pointer Capture', () => {
    it('drives button open/close and 1:1 swipe through closed -> dragging -> opening -> open -> closing, clamping strictly [0, 1]', () => {
      let timeMs = 0;
      const frames: Array<{ p: number; s: string }> = [];
      const commits: boolean[] = [];
      const animFinishCallbacks: Array<() => void> = [];

      const ctrl = createGestureSheetController({
        initialOpen: false,
        distancePx: 300,
        openSign: 1,
        now: () => timeMs,
        onRenderFrame: (p, s) => frames.push({ p, s }),
        onCommitOpenChange: (isOpen) => commits.push(isOpen),
        runAnimation: (_from, _to, _dur, _easing, onDone) => {
          animFinishCallbacks.push(onDone);
          return () => {};
        },
      });

      expect(ctrl.getSnapshot()).toEqual({
        state: 'closed',
        progress: 0,
        isOpen: false,
      });

      // Button open transitions through opening -> open
      ctrl.open();
      expect(ctrl.getSnapshot().state).toBe('opening');
      expect(commits).toEqual([true]);
      animFinishCallbacks.shift()?.();
      expect(ctrl.getSnapshot()).toEqual({
        state: 'open',
        progress: 1,
        isOpen: true,
      });

      // Drag from open: attempt to drag past 1 clamps strictly to [0, 1]
      ctrl.startDrag(200, 1);
      expect(ctrl.getSnapshot().state).toBe('dragging');
      ctrl.moveDrag(260);
      expect(ctrl.getSnapshot().progress).toBe(1);

      // Slow small drag (< 38% closed, |v| < 0.5 px/ms) snaps back open
      timeMs += 500;
      ctrl.moveDrag(150); // closed fraction = 50/300 = 0.167, v = -110/500 = -0.22 px/ms
      expect(ctrl.getSnapshot().progress).toBeCloseTo(250 / 300, 3);
      ctrl.endDrag(150);
      expect(ctrl.getSnapshot().state).toBe('opening');
      animFinishCallbacks.shift()?.();
      expect(ctrl.getSnapshot().state).toBe('open');

      // Fast flick closing (velocity > 0.5 px/ms) dismisses even if distance < 38%
      ctrl.startDrag(200, 1);
      timeMs += 10;
      ctrl.moveDrag(185); // -15px in 10ms = -1.5 px/ms (|v| > 0.5)
      ctrl.endDrag(185);
      expect(ctrl.getSnapshot().state).toBe('closing');
      expect(commits[commits.length - 1]).toBe(false);

      // Interrupt mid-flight while closing!
      timeMs += 90;
      ctrl.startDrag(50, 2);
      expect(ctrl.getSnapshot().state).toBe('dragging');
      expect(ctrl.getSnapshot().progress).toBeGreaterThan(0);
      expect(ctrl.getSnapshot().progress).toBeLessThan(1);

      // Drag distance past 38% threshold (while still < 1) settles into opening state
      timeMs += 200;
      ctrl.moveDrag(120);
      expect(ctrl.getSnapshot().progress).toBeGreaterThan(
        GESTURE_DISTANCE_THRESHOLD
      );
      expect(ctrl.getSnapshot().progress).toBeLessThan(1);
      ctrl.endDrag(120);
      expect(ctrl.getSnapshot().state).toBe('opening');

      expect(GESTURE_VELOCITY_THRESHOLD_PX_MS).toBe(0.5);
      ctrl.destroy();
    });

    it('renders SwipeableSheet with opacity-only backdrop and Pointer Capture swipe-to-dismiss', () => {
      const onClose = vi.fn();
      act(() => {
        root.render(
          <SwipeableSheet open={true} onClose={onClose} ariaLabel="Test Sheet">
            <div data-sheet-drag-handle="true">Handle</div>
            <div>Sheet Content</div>
          </SwipeableSheet>
        );
      });

      const dialog = container.querySelector('[role="dialog"]') as HTMLElement;
      expect(dialog).toBeTruthy();
      expect(container.innerHTML).not.toContain('backdrop-blur');

      const setPointerCapture = vi.fn();
      dialog.setPointerCapture = setPointerCapture;
      dialog.releasePointerCapture = vi.fn();
      dialog.hasPointerCapture = () => true;
      dialog.getBoundingClientRect = () =>
        ({ height: 240 } as DOMRect);

      // Pointer Capture 1:1 swipe downward beyond 38%
      act(() => {
        dialog.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            clientY: 100,
            pointerId: 7,
          })
        );
      });
      act(() => {
        dialog.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            clientY: 120,
            pointerId: 7,
          })
        );
      });
      expect(setPointerCapture).toHaveBeenCalledWith(7);
      act(() => {
        dialog.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            clientY: 230,
            pointerId: 7,
          })
        );
      });
      act(() => {
        dialog.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            clientY: 230,
            pointerId: 7,
          })
        );
      });
      expect(onClose).toHaveBeenCalled();
    });

    it('renders SwipeableToast and dismisses via horizontal Pointer Capture swipe', () => {
      const onDismiss = vi.fn();
      act(() => {
        root.render(
          <SwipeableToast
            message="Link copied"
            onDismiss={onDismiss}
          />
        );
      });

      const toast = container.querySelector('[role="status"]') as HTMLElement;
      expect(toast).toBeTruthy();
      expect(toast.textContent).toContain('Link copied');

      const setPointerCapture = vi.fn();
      toast.setPointerCapture = setPointerCapture;
      toast.releasePointerCapture = vi.fn();
      toast.hasPointerCapture = () => true;

      act(() => {
        toast.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            clientX: 100,
            pointerId: 9,
          })
        );
      });
      act(() => {
        toast.dispatchEvent(
          new PointerEvent('pointermove', {
            bubbles: true,
            clientX: 200,
            pointerId: 9,
          })
        );
      });
      expect(setPointerCapture).toHaveBeenCalledWith(9);
      act(() => {
        toast.dispatchEvent(
          new PointerEvent('pointerup', {
            bubbles: true,
            clientX: 240,
            pointerId: 9,
          })
        );
      });
      expect(onDismiss).toHaveBeenCalledTimes(1);
    });
  });

  describe('Calm List Choreography, Keep-Mounted Tabs & Synchronous Image Cache', () => {
    it('staggers at most 12 items 20ms apart on first render only, never on subsequent renders or reduced/lite', () => {
      expect(FIRST_RENDER_STAGGER_MAX_ITEMS).toBe(12);
      expect(FIRST_RENDER_STAGGER_STEP_MS).toBe(20);

      expect(getFirstRenderStaggerDelayMs(0, false)).toBe(0);
      expect(getFirstRenderStaggerDelayMs(1, false)).toBe(20);
      expect(getFirstRenderStaggerDelayMs(11, false)).toBe(220);
      expect(getFirstRenderStaggerDelayMs(12, false)).toBe(0);
      expect(getFirstRenderStaggerDelayMs(3, true)).toBe(0);

      document.documentElement.setAttribute('data-perf', 'lite');
      expect(getFirstRenderStaggerDelayMs(3, false)).toBe(0);
      document.documentElement.removeAttribute('data-perf');

      mockMatchMedia(true);
      expect(getFirstRenderStaggerDelayMs(3, false)).toBe(0);
    });

    it('reads cached image sources synchronously during render to avoid 1-frame flash', () => {
      const url = 'https://example.com/cached-cover.webp';
      expect(isImageCachedSync(url)).toBe(false);
      markImageCached(url);
      expect(isImageCachedSync(url)).toBe(true);
      // Inline data URLs resolve synchronously on first read
      expect(isImageCachedSync('data:image/png;base64,AAAA')).toBe(true);
    });

    it('keeps NoteList container mounted across dock tab switches and never re-staggers on filter switch', () => {
      const notes: NoteItem[] = Array.from({ length: 5 }, (_, i) =>
        makeNote({
          id: `n_${i}`,
          title: `Note ${i}`,
          pinned: i === 0,
        })
      );

      let dockPage: 'notebooks' | 'tags' | 'calendar' | 'pinned' | 'starred' | null = null;
      const renderList = (dp: typeof dockPage) => {
        act(() => {
          root.render(
            <NoteList
              heading="All Notes"
              notes={notes}
              notebooks={[]}
              tags={[]}
              selectedNoteId={null}
              sortBy="updated"
              compact={false}
              dockPage={dp}
              onDockPageChange={(next) => {
                dockPage = next;
                renderList(next);
              }}
              onToggleCompact={vi.fn()}
              onSortChange={vi.fn()}
              onSelectNote={vi.fn()}
              onCreateNote={vi.fn()}
              onSoftDeleteNote={vi.fn()}
            />
          );
        });
      };

      renderList(null);
      // Initial render staggers items 1..4 (index 0 has delay 0)
      expect(container.querySelectorAll('.jl-list-stagger-item').length).toBe(4);

      const notesScrollBox = container.querySelector('.jl-tab-panel.overflow-y-auto') as HTMLElement;
      expect(notesScrollBox).toBeTruthy();

      // Switch to Notebooks dock tab -> main notes container stays mounted (hidden, not unmounted)
      const nbBtn = container.querySelector('button[aria-label="Notebooks"]') as HTMLElement;
      act(() => {
        nbBtn.click();
      });
      expect(notesScrollBox.isConnected).toBe(true);
      expect(notesScrollBox.classList.contains('hidden')).toBe(true);

      // Switch back to Notes -> same DOM node stays mounted & zero re-stagger classes
      const allBtn = container.querySelector('button[aria-label="Notes"]') as HTMLElement;
      act(() => {
        allBtn.click();
      });
      expect(notesScrollBox.classList.contains('hidden')).toBe(false);
      expect(container.querySelectorAll('.jl-list-stagger-item').length).toBe(0);
    });
  });

  describe('Low-End Device Profile & Settings UI', () => {
    it('detects low-end device constraints and applies data-perf="lite" for auto/on/off', () => {
      const origHw = navigator.hardwareConcurrency;
      Object.defineProperty(navigator, 'hardwareConcurrency', {
        configurable: true,
        value: 2,
      });
      expect(detectLowEndDevice()).toBe(true);
      expect(shouldEnablePerfLite('auto')).toBe(true);
      expect(shouldEnablePerfLite('off')).toBe(false);

      expect(applyPerformanceModeToDocument('on')).toBe(true);
      expect(document.documentElement.getAttribute('data-perf')).toBe('lite');
      expect(applyPerformanceModeToDocument('off')).toBe(false);
      expect(document.documentElement.getAttribute('data-perf')).toBeNull();

      Object.defineProperty(navigator, 'hardwareConcurrency', {
        configurable: true,
        value: origHw,
      });
    });

    it('exposes Performance Lite (Auto / On / Off) toggle in SettingsView and persists choice', () => {
      const ws = createInitialWorkspaceData();
      const settings = { ...ws.settings, performanceMode: 'auto' as const };
      const onUpdateSettings = vi.fn();

      act(() => {
        root.render(
          <SettingsView
            workspace={ws}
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

      expect(container.textContent).toContain('Performance Lite');
      const onRadio = container.querySelector(
        '[data-testid="perf-mode-on"]'
      ) as HTMLElement;
      expect(onRadio).toBeTruthy();
      act(() => {
        onRadio.click();
      });
      expect(onUpdateSettings).toHaveBeenCalledWith({
        performanceMode: 'on',
      });
      expect(document.documentElement.getAttribute('data-perf')).toBe('lite');
    });
  });

  describe('Codebase-wide compositor & CSS invariants', () => {
    it('contains zero backdrop-blur classes and zero transition-all in src/, and uses grid-template-rows + scaleX in CSS', () => {
      const srcRoot = path.join(process.cwd(), 'src');
      const walk = (dir: string): string[] => {
        const out: string[] = [];
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          if (entry.name === '__tests__' || entry.name === 'node_modules') {
            continue;
          }
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) out.push(...walk(full));
          else if (/\.(ts|tsx|css)$/.test(entry.name)) out.push(full);
        }
        return out;
      };

      const files = walk(srcRoot);
      for (const f of files) {
        const content = fs.readFileSync(f, 'utf8');
        expect(content, `backdrop-blur-* in ${f}`).not.toMatch(/backdrop-blur-/);
        expect(content, `transition-all in ${f}`).not.toMatch(/\btransition-all\b/);
      }

      const css = fs.readFileSync(path.join(srcRoot, 'index.css'), 'utf8');
      expect(css).toContain('grid-template-rows: 0fr');
      expect(css).toContain('grid-template-rows: 1fr');
      expect(css).toContain('transform: scale(0.97)');
      expect(css).toContain('prefers-reduced-motion: reduce');
      expect(css).toContain('100ms');
      expect(css).toContain('html[data-perf="lite"]');
      expect(css).toContain('150ms');
      expect(css).not.toMatch(/backdrop-filter\s*:/);
    });
  });
});
