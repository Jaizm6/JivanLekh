import { useEffect, useState } from 'react';

export interface KeyboardViewportState {
  isKeyboardOpen: boolean;
  keyboardInset: number;
  viewportHeight: number;
  viewportTop: number;
}

const KEYBOARD_OPEN_THRESHOLD_PX = 120;

export function readKeyboardViewportState(): KeyboardViewportState {
  if (typeof window === 'undefined') {
    return {
      isKeyboardOpen: false,
      keyboardInset: 0,
      viewportHeight: 800,
      viewportTop: 0,
    };
  }
  const winH = window.innerHeight || 800;
  const vv = window.visualViewport;
  if (!vv) {
    return {
      isKeyboardOpen: false,
      keyboardInset: 0,
      viewportHeight: winH,
      viewportTop: 0,
    };
  }
  const vvTop = Math.max(0, vv.offsetTop || 0);
  const vvBottom = vvTop + vv.height;
  const rawInset = Math.max(0, Math.round(winH - vvBottom));
  // Only treat viewport shrink as an on-screen keyboard when significant (>120px)
  // so desktop browser bars, zoom changes, and normal mobile toolbars never shift UI.
  const isKeyboardOpen = rawInset >= KEYBOARD_OPEN_THRESHOLD_PX;
  return {
    isKeyboardOpen,
    keyboardInset: isKeyboardOpen ? rawInset : 0,
    viewportHeight: vv.height,
    viewportTop: vvTop,
  };
}

export function useKeyboardViewport(): KeyboardViewportState {
  const [state, setState] = useState<KeyboardViewportState>(() =>
    readKeyboardViewportState()
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => {
      const next = readKeyboardViewportState();
      try {
        document.documentElement.style.setProperty(
          '--jl-kb-inset',
          next.isKeyboardOpen ? `${next.keyboardInset}px` : '0px'
        );
      } catch {
        // Ignore in restricted DOM environments
      }
      setState((prev) =>
        prev.isKeyboardOpen === next.isKeyboardOpen &&
        prev.keyboardInset === next.keyboardInset &&
        Math.round(prev.viewportHeight) === Math.round(next.viewportHeight) &&
        Math.round(prev.viewportTop) === Math.round(next.viewportTop)
          ? prev
          : next
      );
    };

    sync();
    const vv = window.visualViewport;
    window.addEventListener('resize', sync);
    if (vv) {
      vv.addEventListener('resize', sync);
      vv.addEventListener('scroll', sync);
    }
    return () => {
      window.removeEventListener('resize', sync);
      if (vv) {
        vv.removeEventListener('resize', sync);
        vv.removeEventListener('scroll', sync);
      }
      try {
        document.documentElement.style.setProperty('--jl-kb-inset', '0px');
      } catch {
        // Ignore cleanup error
      }
    };
  }, []);

  return state;
}

export interface SmartSlashPlacement {
  placement: 'up' | 'down';
  maxHeight: number;
}

export function computeSlashMenuPlacement(params: {
  rowTop: number;
  rowBottom: number;
  blockIndex: number;
  editorTop?: number;
  scrollTop?: number;
}): SmartSlashPlacement {
  const kb = readKeyboardViewportState();
  const visibleBottom = kb.isKeyboardOpen
    ? kb.viewportTop + kb.viewportHeight - 10
    : kb.viewportTop + kb.viewportHeight - 14;
  const visibleTop = Math.max(
    params.scrollTop !== undefined ? params.scrollTop + 8 : 0,
    params.editorTop !== undefined ? params.editorTop + 4 : 0,
    kb.viewportTop + (kb.isKeyboardOpen ? 56 : 120)
  );
  const spaceAbove = Math.max(0, params.rowTop - visibleTop);
  const spaceBelow = Math.max(0, visibleBottom - params.rowBottom);

  // When the on-screen keyboard is open, flip upward more aggressively so the "/"
  // menu never hides behind the keyboard even on block 0 or 1.
  const shouldFlipUp = kb.isKeyboardOpen
    ? spaceBelow < 200 && spaceAbove > spaceBelow && spaceAbove >= 120
    : params.blockIndex > 1 && spaceBelow < 235 && spaceAbove >= 225 && spaceAbove > spaceBelow;

  const placement: 'up' | 'down' = shouldFlipUp ? 'up' : 'down';
  const availableSpace = placement === 'up' ? spaceAbove : spaceBelow;
  const minH = kb.isKeyboardOpen ? 120 : 176;
  const maxHeight = Math.max(minH, Math.min(276, availableSpace - 6));

  return { placement, maxHeight };
}
