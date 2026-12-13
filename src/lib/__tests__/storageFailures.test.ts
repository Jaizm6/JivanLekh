import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { persistScratchpadText } from '../../components/FloatingPopupNote';
import { writeCloudMeta } from '../../hooks/useSubscription';
import type {
  JivanlekhCloudMeta,
  JivanlekhWorkspaceData,
  ProviderConnectionState,
} from '../../types/jivanlekh';
import {
  deleteCustomNoteTemplate,
  saveCustomNoteTemplate,
} from '../noteTemplates';
import { setSessionMasterKey } from '../cryptoXChaCha';
import {
  pullWorkspaceFromProvider,
  pushWorkspaceToProvider,
  resetRemoteVaultMetaFailureDedupeForTests,
} from '../providers';
import {
  resetStorageFailureDedupeForTests,
  type StorageFailureEvent,
  subscribeStorageFailures,
} from '../storageErrors';

function makeQuotaError(): DOMException {
  return new DOMException(
    'Setting the value exceeded the quota.',
    'QuotaExceededError'
  );
}

function makeMinimalWorkspace(): JivanlekhWorkspaceData {
  const now = '2025-05-01T10:00:00.000Z';
  return {
    schemaVersion: 2,
    notes: [
      {
        id: 'n1',
        title: 'Test Note',
        content: 'Body text',
        notebookId: null,
        tags: [],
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

function makeCloudMeta(): JivanlekhCloudMeta {
  return {
    cloudOptInConnected: true,
    trialExplicitlyActivated: false,
    trialStartedAt: null,
    trialExpiresAt: null,
    localProReceipt: null,
    ownerGateway: {
      merchantUpiId: 'jivanlekh@upi',
      merchantName: 'Jivanlekh Notes',
      razorpayUrl: 'https://rzp.io/l/jivanlekh-pro',
      stripeUrl: 'https://buy.stripe.com/jivanlekh-pro',
      lemonSqueezyUrl: 'https://jivanlekh.lemonsqueezy.com/checkout',
    },
  };
}

describe('storage write failures report loudly via storageErrors', () => {
  let events: StorageFailureEvent[] = [];
  let unsubscribe: (() => void) | null = null;

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    setSessionMasterKey(null);
    resetStorageFailureDedupeForTests();
    resetRemoteVaultMetaFailureDedupeForTests();
    events = [];
    unsubscribe = subscribeStorageFailures((evt) => {
      events.push(evt);
    });
  });

  afterEach(() => {
    unsubscribe?.();
    unsubscribe = null;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('saveCustomNoteTemplate does not throw and reports failure under label "Custom templates"', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw makeQuotaError();
    });

    const created = saveCustomNoteTemplate({
      name: 'Sprint Review',
      titleTemplate: 'Sprint Review',
      content: 'Checklist',
      tags: ['work'],
    });

    expect(created.name).toBe('Sprint Review');
    expect(events).toHaveLength(1);
    expect(events[0].label).toBe('Custom templates');
    expect(events[0].quotaExceeded).toBe(true);
  });

  it('deleteCustomNoteTemplate does not throw and reports failure under label "Custom templates"', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockReturnValue(
      JSON.stringify([
        {
          id: 'tpl_custom_1',
          name: 'To Delete',
          category: 'Custom',
          description: 'desc',
          titleTemplate: 'Title',
          content: 'Body',
          tags: [],
          isCustom: true,
        },
      ])
    );
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw makeQuotaError();
    });

    const next = deleteCustomNoteTemplate('tpl_custom_1');
    expect(next).toEqual([]);
    expect(events).toHaveLength(1);
    expect(events[0].label).toBe('Custom templates');
    expect(events[0].quotaExceeded).toBe(true);
  });

  it('popup scratchpad change does not throw and reports failure under label "Popup scratchpad"', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw makeQuotaError();
    });

    const res = persistScratchpadText('Quick meeting thought');
    expect(res.ok).toBe(false);
    expect(events).toHaveLength(1);
    expect(events[0].label).toBe('Popup scratchpad');
    expect(events[0].quotaExceeded).toBe(true);
  });

  it('writeCloudMeta does not throw and reports failure under label "Subscription metadata"', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw makeQuotaError();
    });

    const res = writeCloudMeta(makeCloudMeta());
    expect(res.ok).toBe(false);
    expect(events).toHaveLength(1);
    expect(events[0].label).toBe('Subscription metadata');
    expect(events[0].quotaExceeded).toBe(true);
  });

  it('remote vault meta failure does not fail push or pull sync and reports under label "Remote sync metadata"', async () => {
    const ws = makeMinimalWorkspace();
    const dropboxProvider: ProviderConnectionState = {
      id: 'dropbox',
      connected: true,
      credentials: { accessToken: 'test-token' },
    };

    const remoteBundle = JSON.stringify(ws);

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/upload')) {
        return new Response('{}', { status: 200 });
      }
      return new Response(remoteBundle, { status: 200 });
    });

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw makeQuotaError();
    });

    await expect(
      pushWorkspaceToProvider(dropboxProvider, ws, { encryptionEnabled: false })
    ).resolves.toEqual({ syncSaltUsed: undefined, syncKeyCheckUsed: undefined });

    expect(events).toHaveLength(1);
    expect(events[0].label).toBe('Remote sync metadata');
    expect(events[0].quotaExceeded).toBe(true);

    // Reset dedupe timers to also verify pullWorkspaceFromProvider path directly
    resetRemoteVaultMetaFailureDedupeForTests();
    resetStorageFailureDedupeForTests();
    events = [];

    const pulled = await pullWorkspaceFromProvider(dropboxProvider, ws);
    expect(pulled?.workspace.notes).toHaveLength(1);
    expect(events).toHaveLength(1);
    expect(events[0].label).toBe('Remote sync metadata');
  });

  it('remote vault meta failure is de-duplicated by label for 60 seconds', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

    const ws = makeMinimalWorkspace();
    const dropboxProvider: ProviderConnectionState = {
      id: 'dropbox',
      connected: true,
      credentials: { accessToken: 'test-token' },
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(
      async () => new Response('{}', { status: 200 })
    );
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw makeQuotaError();
    });

    // First sync reports once
    await pushWorkspaceToProvider(dropboxProvider, ws, {
      encryptionEnabled: false,
    });
    expect(events).toHaveLength(1);
    expect(events[0].label).toBe('Remote sync metadata');

    // Second sync within 60 seconds is suppressed
    vi.advanceTimersByTime(30_000);
    await pushWorkspaceToProvider(dropboxProvider, ws, {
      encryptionEnabled: false,
    });
    expect(events).toHaveLength(1);

    // After 60 seconds have elapsed, a subsequent sync reports again
    vi.advanceTimersByTime(30_000);
    await pushWorkspaceToProvider(dropboxProvider, ws, {
      encryptionEnabled: false,
    });
    expect(events).toHaveLength(2);
    expect(events[1].label).toBe('Remote sync metadata');
  });
});
