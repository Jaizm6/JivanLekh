import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { persistScratchpadText } from '../../components/FloatingPopupNote';
import type { JivanlekhWorkspaceData } from '../../types/jivanlekh';
import {
  getOrCreateSessionMasterKey,
  sealNoteForStorage,
  setSessionMasterKey,
} from '../cryptoXChaCha';
import { saveCustomNoteTemplate } from '../noteTemplates';
import { loadWorkspaceData, saveWorkspaceData } from '../storage';
import {
  clearStorageErrorEntry,
  resetStorageFailureDedupeForTests,
  setStorageErrorEntry,
  type StorageErrorMap,
  type StorageFailureEvent,
  subscribeStorageFailureClears,
  subscribeStorageFailures,
} from '../storageErrors';

const DEVICE_MWK_STORAGE_KEY = 'jivanlekh_device_mwk_v2';
const WORKSPACE_STORAGE_KEY = 'jivanlekh_workspace_v1';

function makeQuotaError(): DOMException {
  return new DOMException(
    'Setting the value exceeded the quota.',
    'QuotaExceededError'
  );
}

function makeWorkspace(noteTitle = 'Secret Note'): JivanlekhWorkspaceData {
  const now = '2026-02-01T10:00:00.000Z';
  return {
    schemaVersion: 2,
    notes: [
      {
        id: 'note_1',
        title: noteTitle,
        content: 'Confidential body text',
        notebookId: null,
        tags: ['private'],
        pinned: false,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      },
    ],
    notebooks: [],
    workspaces: [],
    tags: [],
    shortcuts: [],
    attachments: [],
    reminders: [],
    settings: {
      id: 'settings_default',
      theme: 'light',
      autoPurgeDays: 30,
      updatedAt: now,
    },
    conflicts: [],
  };
}

describe('master key persistence guarantee, multi-label banner state, and dedupe', () => {
  let events: StorageFailureEvent[] = [];
  let unsubFail: (() => void) | null = null;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    setSessionMasterKey(null);
    resetStorageFailureDedupeForTests();
    events = [];
    unsubFail = subscribeStorageFailures((evt) => {
      events.push(evt);
    });
  });

  afterEach(() => {
    unsubFail?.();
    unsubFail = null;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('(a) throws when master key creation fails on setItem, caches nothing, and refuses saveWorkspaceData without writing to localStorage', () => {
    const origSetItem = Storage.prototype.setItem;
    const setItemSpy = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(function (
        this: Storage,
        key: string,
        value: string
      ) {
        if (key === DEVICE_MWK_STORAGE_KEY) {
          throw makeQuotaError();
        }
        return origSetItem.call(this, key, value);
      });

    // 1. Key creation fails -> throws and leaves nothing in storage
    expect(() => getOrCreateSessionMasterKey()).toThrow(
      /Failed to save device master key/i
    );
    expect(localStorage.getItem(DEVICE_MWK_STORAGE_KEY)).toBeNull();

    // 2. Nothing was cached in memory: a second call still throws
    expect(() => getOrCreateSessionMasterKey()).toThrow(
      /Failed to save device master key/i
    );

    // 3. sealNoteForStorage refuses to run when no persisted key exists
    const ws = makeWorkspace();
    expect(() => sealNoteForStorage(ws.notes[0])).toThrow(
      /Failed to save device master key/i
    );

    // Even an unpersisted candidate key passed explicitly is rejected
    const fakeKey = new Uint8Array(32).fill(7);
    expect(() => sealNoteForStorage(ws.notes[0], fakeKey)).toThrow(
      /Failed to save device master key/i
    );

    // 4. saveWorkspaceData refuses the save, reports failure, and writes nothing to workspace key
    const saveRes = saveWorkspaceData(ws);
    expect(saveRes.ok).toBe(false);
    expect(saveRes.quotaExceeded).toBe(true);
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBeNull();
    expect(
      setItemSpy.mock.calls.some(([key]) => key === WORKSPACE_STORAGE_KEY)
    ).toBe(false);
    expect(events.some((e) => e.label === 'workspace')).toBe(true);

    // 5. Restoring setItem succeeds cleanly now because no bogus key was cached
    setItemSpy.mockRestore();
    const persistedKey = getOrCreateSessionMasterKey();
    expect(persistedKey.byteLength).toBe(32);
    expect(localStorage.getItem(DEVICE_MWK_STORAGE_KEY)).toBeTruthy();

    const retrySave = saveWorkspaceData(ws);
    expect(retrySave.ok).toBe(true);
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBeTruthy();
  });

  it('(b) throws on wrong-length or corrupt stored master key without overwriting it', () => {
    const wrongLengthB64 = btoa('too-short-13b');
    localStorage.setItem(DEVICE_MWK_STORAGE_KEY, wrongLengthB64);

    // Seed workspace data too so loadWorkspaceData exercises the recovery path
    localStorage.setItem(
      WORKSPACE_STORAGE_KEY,
      JSON.stringify(makeWorkspace())
    );

    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');

    expect(() => getOrCreateSessionMasterKey()).toThrow(
      /invalid or truncated.*expected 32 bytes/i
    );
    expect(localStorage.getItem(DEVICE_MWK_STORAGE_KEY)).toBe(wrongLengthB64);
    expect(
      setItemSpy.mock.calls.some(([key]) => key === DEVICE_MWK_STORAGE_KEY)
    ).toBe(false);

    // loadWorkspaceData surfaces { ok: false } for WorkspaceRecoveryScreen rather than recreating a key
    const recovery = loadWorkspaceData();
    expect(recovery.ok).toBe(false);
    expect(localStorage.getItem(DEVICE_MWK_STORAGE_KEY)).toBe(wrongLengthB64);

    // Corrupt non-base64 value is also preserved untouched and throws clearly
    setItemSpy.mockRestore();
    const corruptRaw = '!!!not-valid-base64###';
    localStorage.setItem(DEVICE_MWK_STORAGE_KEY, corruptRaw);
    const setItemSpy2 = vi.spyOn(Storage.prototype, 'setItem');

    expect(() => getOrCreateSessionMasterKey()).toThrow(/corrupted/i);
    expect(localStorage.getItem(DEVICE_MWK_STORAGE_KEY)).toBe(corruptRaw);
    expect(setItemSpy2).not.toHaveBeenCalled();
  });

  it('(c) successful workspace save clears "workspace" from the banner map without clearing "Custom templates"', () => {
    let bannerMap: StorageErrorMap = {};
    const unsubFailLocal = subscribeStorageFailures((failure) => {
      bannerMap = setStorageErrorEntry(bannerMap, failure.label, {
        ok: false,
        error: failure.message,
        quotaExceeded: failure.quotaExceeded,
        bytesWritten: 0,
      });
    });
    const unsubClearLocal = subscribeStorageFailureClears((label) => {
      bannerMap = clearStorageErrorEntry(bannerMap, label);
    });

    try {
      const setItemSpy = vi
        .spyOn(Storage.prototype, 'setItem')
        .mockImplementation(() => {
          throw makeQuotaError();
        });

      // Trigger failure for Custom templates
      saveCustomNoteTemplate({
        name: 'Daily Log',
        titleTemplate: 'Daily Log',
        content: 'Entry',
        tags: [],
      });
      expect(Object.keys(bannerMap)).toEqual(['Custom templates']);

      // Trigger failure for workspace (and Device encryption key)
      const failedWsSave = saveWorkspaceData(makeWorkspace());
      expect(failedWsSave.ok).toBe(false);
      expect(bannerMap['Custom templates']).toBeDefined();
      expect(bannerMap['workspace']).toBeDefined();

      // Restore storage and perform a successful workspace save
      setItemSpy.mockRestore();
      const okWsSave = saveWorkspaceData(makeWorkspace('Saved Note'));
      expect(okWsSave.ok).toBe(true);

      // 'workspace' (and 'Device encryption key') clear, while 'Custom templates' remains active
      expect(bannerMap['workspace']).toBeUndefined();
      expect(bannerMap['Device encryption key']).toBeUndefined();
      expect(bannerMap['Custom templates']).toBeDefined();
      expect(bannerMap['Custom templates']?.quotaExceeded).toBe(true);
    } finally {
      unsubFailLocal();
      unsubClearLocal();
    }
  });

  it('(d) deduplicates 50 identical scratchpad failures within 1 second to a single listener notification', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-02-01T12:00:00.000Z'));

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw makeQuotaError();
    });

    for (let i = 0; i < 50; i++) {
      const res = persistScratchpadText('Rapid typing scratchpad note');
      expect(res.ok).toBe(false);
      vi.advanceTimersByTime(20); // 50 * 20ms = 1,000ms (1 second)
    }

    const scratchpadEvents = events.filter(
      (e) => e.label === 'Popup scratchpad'
    );
    expect(scratchpadEvents).toHaveLength(1);

    // After the 5-second dedupe window elapses, a subsequent failure notifies again
    vi.advanceTimersByTime(4_000); // total 5,000ms elapsed since first notification
    persistScratchpadText('Rapid typing scratchpad note');
    const afterWindowEvents = events.filter(
      (e) => e.label === 'Popup scratchpad'
    );
    expect(afterWindowEvents).toHaveLength(2);
  });
});
