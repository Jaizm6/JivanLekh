// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DRAWER_WIDE_BREAKPOINT_PX,
  attachDrawerBackButtonListener,
  useDrawerSwipe,
  type BackButtonCapAppLike,
} from '../../hooks/useDrawerSwipe';

interface HarnessProps {
  initialOpen?: boolean;
  allowThumbZone?: boolean;
  disabled?: boolean;
  swipeDisabled?: boolean;
  onRenderCount?: () => void;
}

function DrawerHarness({
  initialOpen = false,
  allowThumbZone = true,
  disabled = false,
  swipeDisabled = false,
  onRenderCount,
}: HarnessProps) {
  const [open, setOpen] = useState(initialOpen);
  onRenderCount?.();
  useDrawerSwipe({
    isOpen: open,
    setIsOpen: setOpen,
    disabled,
    allowThumbZone,
    swipeDisabled,
  });

  return (
    <div data-testid="app-shell" className="touch-pan-y">
      <button id="btn-toggle-sidebar" type="button" onClick={() => setOpen((v) => !v)}>
        Menu
      </button>
      <div data-testid="list-scroll" className="overflow-y-auto" style={{ overflowY: 'auto' }}>
        <div role="button" data-testid="note-row" tabIndex={0}>
          Note Row 1
        </div>
        <div
          data-testid="table-wrap"
          style={{ overflowX: 'auto' }}
        >
          <table>
            <tbody>
              <tr>
                <td data-testid="table-cell">Cell</td>
              </tr>
            </tbody>
          </table>
        </div>
        <pre>
          <code data-testid="code-el">const x = 1;</code>
        </pre>
        <canvas data-testid="canvas-el" width={200} height={100} />
        <input data-testid="slider-el" type="range" min={0} max={100} defaultValue={50} />
        <div data-no-drawer-swipe="true" data-row-swipe-tray="true">
          <button type="button" data-testid="tray-btn">Delete</button>
        </div>
      </div>

      <div data-drawer-backdrop="true" data-open={open ? 'true' : 'false'} onClick={() => setOpen(false)} />
      <aside data-drawer-sidebar="true" data-open={open ? 'true' : 'false'} tabIndex={-1}>
        <button type="button" data-testid="drawer-first-btn">Close</button>
      </aside>
    </div>
  );
}

function makePointerEvent(
  type: string,
  opts: { clientX?: number; clientY?: number; pointerId?: number; pointerType?: string; button?: number } = {}
): Event {
  const ev = new Event(type, { bubbles: true, cancelable: true }) as PointerEvent;
  Object.defineProperties(ev, {
    pointerId: { value: opts.pointerId ?? 1 },
    pointerType: { value: opts.pointerType ?? 'touch' },
    clientX: { value: opts.clientX ?? 0 },
    clientY: { value: opts.clientY ?? 0 },
    button: { value: opts.button ?? 0 },
  });
  return ev;
}

describe('PART 7N — Drawer swipe open/close gestures', () => {
  let container: HTMLDivElement;
  let root: Root;
  let origInnerWidth: number;
  let nowMs: number;

  beforeEach(() => {
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
    origInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { value: 400, configurable: true, writable: true });
    nowMs = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    Object.defineProperty(window, 'innerWidth', {
      value: origInnerWidth,
      configurable: true,
      writable: true,
    });
    vi.restoreAllMocks();
    window.getSelection()?.removeAllRanges();
    document.documentElement.removeAttribute('data-perf');
  });

  function mockDrawerWidth(width = 296) {
    const sidebar = container.querySelector('[data-drawer-sidebar="true"]') as HTMLElement;
    vi.spyOn(sidebar, 'getBoundingClientRect').mockReturnValue({
      width,
      height: 600,
      top: 0,
      left: 0,
      right: width,
      bottom: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    return sidebar;
  }

  it('opens from left edge swipe, follows finger 1:1 with zero re-renders during drag, and fades backdrop', () => {
    let renders = 0;
    act(() => {
      root.render(<DrawerHarness onRenderCount={() => { renders += 1; }} />);
    });
    const sidebar = mockDrawerWidth(296);
    const backdrop = container.querySelector('[data-drawer-backdrop="true"]') as HTMLElement;
    const row = container.querySelector('[data-testid="note-row"]') as HTMLElement;
    const rendersBeforeDrag = renders;

    // Start at edge (clientX = 6) and drag halfway (clientX = 154 -> dx = 148 = 50% of 296)
    row.dispatchEvent(makePointerEvent('pointerdown', { clientX: 6, clientY: 200 }));
    nowMs += 60;
    row.dispatchEvent(makePointerEvent('pointermove', { clientX: 20, clientY: 200 }));
    nowMs += 120;
    row.dispatchEvent(makePointerEvent('pointermove', { clientX: 154, clientY: 201 }));

    expect(sidebar.style.transform).toMatch(/translate3d\(-148px,\s*0(px)?,\s*0(px)?\)/);
    expect(Number(backdrop.style.opacity)).toBeCloseTo(0.5, 2);
    expect(renders).toBe(rendersBeforeDrag); // Zero React re-renders during drag

    // Pause > 80ms so distance rule applies (50% > 35% -> open)
    nowMs += 150;
    act(() => {
      row.dispatchEvent(makePointerEvent('pointerup', { clientX: 154, clientY: 201 }));
    });
    expect(sidebar.getAttribute('data-open')).toBe('true');
  });

  it('opens from a start at 25% of screen width on top-level pages (even over a note row)', () => {
    act(() => {
      root.render(<DrawerHarness allowThumbZone />);
    });
    const sidebar = mockDrawerWidth(296);
    const row = container.querySelector('[data-testid="note-row"]') as HTMLElement;

    // 25% of 400px = 100px
    row.dispatchEvent(makePointerEvent('pointerdown', { clientX: 100, clientY: 180 }));
    nowMs += 100;
    row.dispatchEvent(makePointerEvent('pointermove', { clientX: 118, clientY: 180 }));
    nowMs += 100;
    row.dispatchEvent(makePointerEvent('pointermove', { clientX: 230, clientY: 182 })); // dx = 130 (43.9% > 35%)
    nowMs += 120;

    act(() => {
      row.dispatchEvent(makePointerEvent('pointerup', { clientX: 230, clientY: 182 }));
    });
    expect(sidebar.getAttribute('data-open')).toBe('true');
  });

  it('ignores non-edge start when allowThumbZone is false (detail/editor pages)', () => {
    act(() => {
      root.render(<DrawerHarness allowThumbZone={false} />);
    });
    const sidebar = mockDrawerWidth(296);
    const row = container.querySelector('[data-testid="note-row"]') as HTMLElement;

    row.dispatchEvent(makePointerEvent('pointerdown', { clientX: 100, clientY: 180 }));
    nowMs += 50;
    row.dispatchEvent(makePointerEvent('pointermove', { clientX: 260, clientY: 180 }));
    act(() => {
      row.dispatchEvent(makePointerEvent('pointerup', { clientX: 260, clientY: 180 }));
    });
    expect(sidebar.getAttribute('data-open')).toBe('false');
    expect(sidebar.style.transform).toBe('');
  });

  it('does not hijack vertical scrolling and preserves native vertical scroll styles', () => {
    act(() => {
      root.render(<DrawerHarness allowThumbZone />);
    });
    const sidebar = mockDrawerWidth(296);
    const shell = container.querySelector('[data-testid="app-shell"]') as HTMLElement;
    const listScroll = container.querySelector('[data-testid="list-scroll"]') as HTMLElement;
    const row = container.querySelector('[data-testid="note-row"]') as HTMLElement;

    expect(shell.classList.contains('touch-pan-y')).toBe(true);
    expect(listScroll.style.overflowY).toBe('auto');

    row.dispatchEvent(makePointerEvent('pointerdown', { clientX: 100, clientY: 200 }));
    const moveEv = makePointerEvent('pointermove', { clientX: 104, clientY: 245 });
    row.dispatchEvent(moveEv);
    expect(moveEv.defaultPrevented).toBe(false);
    expect(sidebar.style.transform).toBe('');

    act(() => {
      row.dispatchEvent(makePointerEvent('pointerup', { clientX: 104, clientY: 245 }));
    });
    expect(sidebar.getAttribute('data-open')).toBe('false');
  });

  it('snaps back closed on a slow short swipe (< 35% of drawer width)', () => {
    act(() => {
      root.render(<DrawerHarness allowThumbZone />);
    });
    const sidebar = mockDrawerWidth(296);
    const row = container.querySelector('[data-testid="note-row"]') as HTMLElement;

    // dx = 70 / 296 = 23.6% (< 35%) with pause > 80ms so velocity is 0
    row.dispatchEvent(makePointerEvent('pointerdown', { clientX: 40, clientY: 200 }));
    nowMs += 100;
    row.dispatchEvent(makePointerEvent('pointermove', { clientX: 110, clientY: 200 }));
    nowMs += 150;
    act(() => {
      row.dispatchEvent(makePointerEvent('pointerup', { clientX: 110, clientY: 200 }));
    });

    expect(sidebar.getAttribute('data-open')).toBe('false');
  });

  it('opens on a fast short flick (velocity > 0.5 px/ms)', () => {
    act(() => {
      root.render(<DrawerHarness allowThumbZone />);
    });
    const sidebar = mockDrawerWidth(296);
    const row = container.querySelector('[data-testid="note-row"]') as HTMLElement;

    // dx = 50px in 40ms = 1.25 px/ms (> 0.5 px/ms), only 16.9% distance
    row.dispatchEvent(makePointerEvent('pointerdown', { clientX: 40, clientY: 200 }));
    nowMs += 15;
    row.dispatchEvent(makePointerEvent('pointermove', { clientX: 55, clientY: 200 }));
    nowMs += 25;
    row.dispatchEvent(makePointerEvent('pointermove', { clientX: 90, clientY: 200 }));
    act(() => {
      row.dispatchEvent(makePointerEvent('pointerup', { clientX: 90, clientY: 200 }));
    });

    expect(sidebar.getAttribute('data-open')).toBe('true');
  });

  it('closes on swipe left when open', () => {
    act(() => {
      root.render(<DrawerHarness initialOpen />);
    });
    const sidebar = mockDrawerWidth(296);

    sidebar.dispatchEvent(makePointerEvent('pointerdown', { clientX: 250, clientY: 200 }));
    nowMs += 60;
    sidebar.dispatchEvent(makePointerEvent('pointermove', { clientX: 120, clientY: 200 })); // dx = -130 (43.9% > 35%)
    nowMs += 120;
    act(() => {
      sidebar.dispatchEvent(makePointerEvent('pointerup', { clientX: 120, clientY: 200 }));
    });

    expect(sidebar.getAttribute('data-open')).toBe('false');
  });

  it('ignores starts inside a horizontally scrollable table, code block, canvas, slider, or row swipe tray', () => {
    act(() => {
      root.render(<DrawerHarness allowThumbZone />);
    });
    const sidebar = mockDrawerWidth(296);
    const tableWrap = container.querySelector('[data-testid="table-wrap"]') as HTMLElement;
    Object.defineProperty(tableWrap, 'scrollWidth', { value: 600, configurable: true });
    Object.defineProperty(tableWrap, 'clientWidth', { value: 300, configurable: true });

    const blockedIds = ['table-cell', 'code-el', 'canvas-el', 'slider-el', 'tray-btn'];
    for (const id of blockedIds) {
      const target = container.querySelector(`[data-testid="${id}"]`) as HTMLElement;
      target.dispatchEvent(makePointerEvent('pointerdown', { clientX: 20, clientY: 200 }));
      nowMs += 40;
      target.dispatchEvent(makePointerEvent('pointermove', { clientX: 220, clientY: 200 }));
      act(() => {
        target.dispatchEvent(makePointerEvent('pointerup', { clientX: 220, clientY: 200 }));
      });
      expect(sidebar.getAttribute('data-open')).toBe('false');
      expect(sidebar.style.transform).toBe('');
    }
  });

  it('closes drawer first on Android Back button and Escape', () => {
    const backCallbacks: Array<() => void> = [];
    const removeSpy = vi.fn();
    const fakeCapApp: BackButtonCapAppLike = {
      addListener: (_event, cb) => {
        backCallbacks.push(cb);
        return { remove: removeSpy };
      },
    };
    const isOpenRef = { current: true };
    const closeDrawer = vi.fn(() => {
      isOpenRef.current = false;
    });

    const detach = attachDrawerBackButtonListener(isOpenRef, closeDrawer, fakeCapApp);
    expect(backCallbacks.length).toBe(1);
    backCallbacks[0]();
    expect(closeDrawer).toHaveBeenCalledTimes(1);

    // Calling again when already closed does nothing
    backCallbacks[0]();
    expect(closeDrawer).toHaveBeenCalledTimes(1);
    detach();
    expect(removeSpy).toHaveBeenCalledTimes(1);

    // Escape closes mounted drawer
    act(() => {
      root.render(<DrawerHarness initialOpen />);
    });
    const sidebar = mockDrawerWidth(296);
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(sidebar.getAttribute('data-open')).toBe('false');
  });

  it('moves focus into drawer on open and restores focus to opener on close', () => {
    act(() => {
      root.render(<DrawerHarness />);
    });
    const toggleBtn = container.querySelector('#btn-toggle-sidebar') as HTMLButtonElement;
    const firstDrawerBtn = container.querySelector('[data-testid="drawer-first-btn"]') as HTMLButtonElement;
    toggleBtn.focus();
    expect(document.activeElement).toBe(toggleBtn);

    act(() => {
      toggleBtn.click();
    });
    expect(document.activeElement).toBe(firstDrawerBtn);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    expect(document.activeElement).toBe(toggleBtn);
  });

  it('disables swipe gesture on wide screens (>= 1024px)', () => {
    Object.defineProperty(window, 'innerWidth', {
      value: DRAWER_WIDE_BREAKPOINT_PX,
      configurable: true,
      writable: true,
    });
    act(() => {
      root.render(<DrawerHarness allowThumbZone />);
    });
    const sidebar = mockDrawerWidth(296);
    const row = container.querySelector('[data-testid="note-row"]') as HTMLElement;

    row.dispatchEvent(makePointerEvent('pointerdown', { clientX: 8, clientY: 200 }));
    nowMs += 40;
    row.dispatchEvent(makePointerEvent('pointermove', { clientX: 250, clientY: 200 }));
    act(() => {
      row.dispatchEvent(makePointerEvent('pointerup', { clientX: 250, clientY: 200 }));
    });
    expect(sidebar.getAttribute('data-open')).toBe('false');
    expect(sidebar.style.transform).toBe('');
  });
});
