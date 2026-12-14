import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { JivanlekhWorkspaceData } from '../../types/jivanlekh';
import { inspectWorkspaceBackupFile } from '../backupExportImport';
import { setSessionMasterKey } from '../cryptoXChaCha';
import {
  cleanupLegacySubscriptionStorage,
  loadWorkspaceData,
  saveWorkspaceData,
  WORKSPACE_STORAGE_KEY,
} from '../storage';

function collectSourceFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectSourceFiles(fullPath));
    } else if (entry.isFile()) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Step 7: free app verification, legacy field tolerance, and startup cleanup', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    setSessionMasterKey(null);
  });

  it('(a) src/ tree contains none of the removed payment, Pro, trial, or Owner Setup tokens', () => {
    const srcRoot = path.resolve(process.cwd(), 'src');
    const files = collectSourceFiles(srcRoot);
    const forbiddenTokens = [
      'ra' + 'zorpay',
      'lemon' + 'squeezy',
      'stripe' + '.com',
      'merchant' + 'UpiId',
      'localPro' + 'Receipt',
      'owner' + 'Gateway',
      'trial' + 'ExpiresAt',
    ];

    const matches: string[] = [];
    for (const filePath of files) {
      const content = fs.readFileSync(filePath, 'utf8');
      const lower = content.toLowerCase();
      for (const token of forbiddenTokens) {
        if (lower.includes(token.toLowerCase())) {
          matches.push(`${path.relative(process.cwd(), filePath)} -> ${token}`);
        }
      }
    }

    expect(matches).toEqual([]);
  });

  it('(b) loads a workspace backup and stored workspace containing removed Pro/trial/payment fields without error', async () => {
    const receiptKey = 'localPro' + 'Receipt';
    const gatewayKey = 'owner' + 'Gateway';
    const trialExpiryKey = 'trial' + 'ExpiresAt';

    const legacyBackupPayload = {
      format: 'jivanlekh-backup-v2',
      version: 2,
      createdAt: '2025-11-01T10:00:00.000Z',
      cloudOptInConnected: true,
      [receiptKey]: {
        plan: 'yearly',
        method: 'upi',
        referenceId: 'UTR-123456789012',
        activatedAt: '2025-11-01T10:00:00.000Z',
        expiresAt: '2026-11-01T10:00:00.000Z',
      },
      workspace: {
        schemaVersion: 2,
        cloudOptInConnected: true,
        [receiptKey]: {
          plan: 'monthly',
          method: 'license',
          referenceId: 'JLEKH-MO-TEST-0001',
          activatedAt: '2025-11-01T10:00:00.000Z',
          expiresAt: '2025-12-01T10:00:00.000Z',
        },
        notes: [
          {
            id: 'legacy_note_1',
            title: 'Legacy Backup Note',
            content: 'Still loads cleanly',
            notebookId: 'nb_general',
            tags: ['archive'],
            pinned: false,
            createdAt: '2025-11-01T10:00:00.000Z',
            updatedAt: '2025-11-01T10:00:00.000Z',
            deletedAt: null,
          },
        ],
        notebooks: [
          {
            id: 'nb_general',
            workspaceId: 'ws_personal',
            name: 'General',
            createdAt: '2025-11-01T10:00:00.000Z',
            updatedAt: '2025-11-01T10:00:00.000Z',
            deletedAt: null,
          },
        ],
        workspaces: [
          {
            id: 'ws_personal',
            name: 'Personal',
            createdAt: '2025-11-01T10:00:00.000Z',
            updatedAt: '2025-11-01T10:00:00.000Z',
            deletedAt: null,
          },
        ],
        tags: [],
        shortcuts: [],
        attachments: [],
        reminders: [],
        settings: {
          id: 'workspace_settings',
          theme: 'light',
          autoPurgeDays: 30,
          updatedAt: '2025-11-01T10:00:00.000Z',
          trialExplicitlyActivated: true,
          [trialExpiryKey]: '2025-11-15T10:00:00.000Z',
          [gatewayKey]: { merchantName: 'Legacy' },
        },
        conflicts: [],
      },
    };

    const preview = await inspectWorkspaceBackupFile(
      JSON.stringify(legacyBackupPayload),
      'legacy-pro-backup.json'
    );
    expect(preview.workspace.notes).toHaveLength(1);
    expect(preview.workspace.notes[0].title).toBe('Legacy Backup Note');

    // Also verify loadWorkspaceData succeeds when localStorage workspace settings have removed fields
    const saved = saveWorkspaceData(preview.workspace);
    expect(saved.ok).toBe(true);
    const loaded = loadWorkspaceData();
    expect(loaded.ok).toBe(true);
    if (loaded.ok) {
      expect(loaded.data.notes[0].id).toBe('legacy_note_1');
      expect(loaded.data.notes[0].content).toBe('Still loads cleanly');
    }
  });

  it('(c) startup cleanup removes jivanlekh_cloud_meta_v1 and leaves the workspace key byte-for-byte unchanged', () => {
    const sampleWorkspace: JivanlekhWorkspaceData = {
      schemaVersion: 2,
      notes: [
        {
          id: 'ws_note_1',
          title: 'Untouched Note',
          content: 'Exact bytes must match after cleanup',
          notebookId: 'nb_general',
          tags: [],
          pinned: false,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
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
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      conflicts: [],
    };
    const saveRes = saveWorkspaceData(sampleWorkspace);
    expect(saveRes.ok).toBe(true);

    const rawBefore = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    expect(rawBefore).toBeTruthy();

    const receiptKey = 'localPro' + 'Receipt';
    localStorage.setItem(
      'jivanlekh_cloud_meta_v1',
      JSON.stringify({
        cloudOptInConnected: true,
        trialExplicitlyActivated: true,
        [receiptKey]: { plan: 'yearly' },
      })
    );
    localStorage.setItem('jivanlekh_subscription_v1', '{}');

    cleanupLegacySubscriptionStorage();

    expect(localStorage.getItem('jivanlekh_cloud_meta_v1')).toBeNull();
    expect(localStorage.getItem('jivanlekh_subscription_v1')).toBeNull();
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBe(rawBefore);
  });
});
