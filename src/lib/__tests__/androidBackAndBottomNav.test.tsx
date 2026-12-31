import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DOUBLE_BACK_EXIT_WINDOW_MS,
  attachAndroidBackController,
  registerBackHandler,
  tryDismissOpenDomOverlay,
  type CapBackAppLike,
} from '../androidBackButton';
import { NoteList } from '../../components/NoteList';
import { NotebooksTagsManagerView } from '../../components/NotebooksTagsManagerView';
import { BottomDockNav } from '../../components/ui/BottomDockNav';
import type { NotebookItem } from '../../types/jivanlekh';

describe('Android back button controller & direct Bottom Dock navigation', () => {
  let container: HTMLDivElement;
  let root: Root | null = null;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container.remove();
    root = null;
    window.history.replaceState(null, '', '/');
  });

  it('runs LIFO registered overlays before App onBack and handles double-back-to-exit at root', () => {
    let backListener: (() => void) | null = null;
    const exitApp = vi.fn();
    const removeSpy = vi.fn();
    const capApp: CapBackAppLike = {
      addListener: (_ev, cb) => {
        backListener = cb;
        return { remove: removeSpy };
      },
      exitApp,
    };

    const calls: string[] = [];
    let hasOverlay = true;
    let canGoBack = true;
    let nowMs = 10_000;
    const onExitHint = vi.fn();

    const unregisterA = registerBackHandler(() => {
      calls.push('A');
      return false;
    });
    const unregisterB = registerBackHandler(() => {
      if (!hasOverlay) return false;
      calls.push('B');
      hasOverlay = false;
      return true;
    });

    const controller = attachAndroidBackController({
      onBack: () => {
        if (!canGoBack) return false;
        calls.push('appBack');
        canGoBack = false;
        return true;
      },
      canGoBack: () => canGoBack,
      onExitHint,
      capAppOverride: capApp,
      now: () => nowMs,
    });

    expect(backListener).not.toBeNull();

    // 1. Top LIFO handler B consumes first back
    backListener!();
    expect(calls).toEqual(['B']);
    expect(exitApp).not.toHaveBeenCalled();

    // 2. B returns false, A returns false -> falls through to app onBack
    backListener!();
    expect(calls).toEqual(['B', 'A', 'appBack']);
    expect(exitApp).not.toHaveBeenCalled();

    // 3. Root screen: first Back shows exit hint, does NOT exit
    backListener!();
    expect(onExitHint).toHaveBeenCalledWith('Press back again to exit');
    expect(exitApp).not.toHaveBeenCalled();

    // 4. Wait longer than window -> resets, hints again instead of exiting
    nowMs += DOUBLE_BACK_EXIT_WINDOW_MS + 50;
    backListener!();
    expect(onExitHint).toHaveBeenCalledTimes(2);
    expect(exitApp).not.toHaveBeenCalled();

    // 5. Press Back again within 2s -> calls exitApp
    nowMs += 400;
    backListener!();
    expect(exitApp).toHaveBeenCalledTimes(1);

    unregisterB();
    unregisterA();
    controller.dispose();
    expect(removeSpy).toHaveBeenCalledTimes(1);
  });

  it('intercepts WebView/browser popstate while deeper than root and ignores deep-link URLs', () => {
    let deeper = true;
    const onBack = vi.fn(() => {
      if (!deeper) return false;
      deeper = false;
      return true;
    });
    const controller = attachAndroidBackController({
      onBack,
      canGoBack: () => deeper,
      enablePopstate: true,
    });

    // Deep-link popstate should be ignored
    window.history.replaceState(null, '', '/?note=abc123');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(onBack).not.toHaveBeenCalled();

    // Normal popstate navigates back cleanly
    window.history.replaceState(null, '', '/');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(onBack).toHaveBeenCalledTimes(1);

    controller.dispose();
  });

  it('dispatches Escape to dismiss open modal dialogs via tryDismissOpenDomOverlay', () => {
    expect(tryDismissOpenDomOverlay()).toBe(false);

    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    container.appendChild(dialog);

    const onEsc = vi.fn();
    window.addEventListener('keydown', onEsc);
    expect(tryDismissOpenDomOverlay()).toBe(true);
    expect(onEsc).toHaveBeenCalledTimes(1);
    expect((onEsc.mock.calls[0][0] as KeyboardEvent).key).toBe('Escape');
    window.removeEventListener('keydown', onEsc);
  });

  it('routes bottom dock Notebooks and Tags directly to the real managers when wired', () => {
    const onOpenNotebooksManager = vi.fn();
    const onOpenTagsManager = vi.fn();
    const onDockPageChange = vi.fn();

    act(() => {
      root!.render(
        <NoteList
          heading="All Notes"
          notes={[]}
          notebooks={[]}
          tags={[]}
          selectedNoteId={null}
          sortBy="updated"
          compact={false}
          dockPage={null}
          onDockPageChange={onDockPageChange}
          onOpenNotebooksManager={onOpenNotebooksManager}
          onOpenTagsManager={onOpenTagsManager}
          onToggleCompact={vi.fn()}
          onSortChange={vi.fn()}
          onSelectNote={vi.fn()}
          onCreateNote={vi.fn()}
          onSoftDeleteNote={vi.fn()}
        />
      );
    });

    const nbBtn = container.querySelector('[data-testid="bottom-nav-notebooks"]') as HTMLButtonElement;
    const tagBtn = container.querySelector('[data-testid="bottom-nav-tags"]') as HTMLButtonElement;
    expect(nbBtn).not.toBeNull();
    expect(tagBtn).not.toBeNull();

    act(() => {
      nbBtn.click();
    });
    expect(onOpenNotebooksManager).toHaveBeenCalledTimes(1);
    expect(onDockPageChange).not.toHaveBeenCalledWith('notebooks');

    act(() => {
      tagBtn.click();
    });
    expect(onOpenTagsManager).toHaveBeenCalledTimes(1);
    expect(onDockPageChange).not.toHaveBeenCalledWith('tags');
  });

  it('keeps 3-column notebook grid on mobile in NotebooksTagsManagerView', () => {
    const notebooks: NotebookItem[] = [1, 2, 3].map((i) => ({
      id: `nb_${i}`,
      name: `Book ${i}`,
      description: '',
      workspaceId: 'ws_1',
      createdAt: '2026-12-31T00:00:00.000Z',
      updatedAt: '2026-12-31T00:00:00.000Z',
      deletedAt: null,
    }));

    act(() => {
      root!.render(
        <NotebooksTagsManagerView
          initialTab="notebooks"
          notebooks={notebooks}
          notes={[]}
          tags={[]}
          onSwitchTab={vi.fn()}
          onOpenNotebook={vi.fn()}
          onCreateNotebook={vi.fn()}
          onUpdateNotebook={vi.fn()}
          onSoftDeleteNotebook={vi.fn()}
          onOpenTag={vi.fn()}
          onCreateTag={vi.fn()}
          onUpdateTag={vi.fn()}
          onMergeTags={vi.fn()}
          onDeleteTag={vi.fn()}
          onBack={vi.fn()}
        />
      );
    });

    const grid = container.querySelector('.grid.grid-cols-3');
    expect(grid).not.toBeNull();
    expect(container.textContent).toContain('Book 1');
    expect(container.textContent).toContain('Book 2');
    expect(container.textContent).toContain('Book 3');
  });

  it('renders shared BottomDockNav with active aria-current page indicator', () => {
    const onSelectTab = vi.fn();
    act(() => {
      root!.render(<BottomDockNav activeTab="notebooks" onSelectTab={onSelectTab} />);
    });
    expect(
      container.querySelector('[data-testid="bottom-nav-notebooks"]')?.getAttribute('aria-current')
    ).toBe('page');
    expect(
      container.querySelector('[data-testid="bottom-nav-tags"]')?.getAttribute('aria-current')
    ).toBeNull();
  });
});
