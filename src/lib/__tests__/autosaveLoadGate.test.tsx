// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WORKSPACE_STORAGE_KEY } from '../storage';

(
  globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: query.includes('min-width: 768px'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

if (typeof HTMLElement !== 'undefined') {
  if (!HTMLElement.prototype.scrollIntoView) {
    HTMLElement.prototype.scrollIntoView = () => {};
  }
}

const createControllerSpy = vi.fn();

vi.mock('../workspaceAutosave', async () => {
  const actual = await vi.importActual<typeof import('../workspaceAutosave')>(
    '../workspaceAutosave'
  );
  return {
    ...actual,
    createWorkspaceAutosaveController: (
      ...args: Parameters<typeof actual.createWorkspaceAutosaveController>
    ) => {
      createControllerSpy(...args);
      return actual.createWorkspaceAutosaveController(...args);
    },
  };
});

import App from '../../App';

describe('Autosave controller load gate (Part 2 requirement 8)', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot> | null = null;

  beforeEach(() => {
    localStorage.clear();
    createControllerSpy.mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    container.remove();
    localStorage.clear();
  });

  it('does NOT create the autosave controller when loadWorkspaceData fails and never overwrites stored data', async () => {
    const corrupted = '{not-valid-json';
    localStorage.setItem(WORKSPACE_STORAGE_KEY, corrupted);

    await act(async () => {
      root = createRoot(container);
      root.render(<App />);
    });

    expect(createControllerSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBe(corrupted);
  });

  it('creates the autosave controller only after loadWorkspaceData succeeds', async () => {
    await act(async () => {
      root = createRoot(container);
      root.render(<App />);
    });

    expect(createControllerSpy).toHaveBeenCalledTimes(1);
  });
});
