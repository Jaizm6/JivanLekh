/**
 * Dedicated module Worker for scheduled backup serialization, hashing, and
 * XChaCha20-Poly1305 encryption (PART 2D). Keeps heavy PBKDF2-SHA256 (600k)
 * and JSON serialization completely off the UI thread.
 */

import type { BackupDestinationId, JivanlekhWorkspaceData } from '../types/jivanlekh';
import {
  serializeEncryptedBackupFile,
  serializeWorkspaceBackupManifest,
} from './backupExportImport';
import { encryptBackupPayload, type EncryptedEnvelope } from './cryptoBackup';

export interface BackupWorkerRequest {
  id: number;
  workspace: JivanlekhWorkspaceData;
  destinationId: BackupDestinationId;
  filename: string;
  createdAtIso: string;
  shouldEncrypt: boolean;
  password?: string;
  compact?: boolean;
}

export interface BackupWorkerResponse {
  id: number;
  ok: boolean;
  itemCount?: number;
  uploadText?: string;
  plaintextJson?: string;
  encryptedEnvelope?: EncryptedEnvelope;
  sizeBytes?: number;
  contentHash?: string;
  error?: string;
}

async function computeCanonicalHashInWorker(
  data: JivanlekhWorkspaceData
): Promise<string> {
  const canonical = JSON.stringify({
    v: data.schemaVersion ?? 2,
    workspaces: data.workspaces ?? [],
    notebooks: data.notebooks,
    notes: data.notes,
    tags: data.tags,
    attachments: data.attachments,
  });
  const encoded = new TextEncoder().encode(canonical);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    const bytes = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < bytes.length; i += 1) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }
  return String(encoded.byteLength);
}

self.onmessage = async (ev: MessageEvent<BackupWorkerRequest>) => {
  const req = ev.data;
  try {
    const now = new Date(req.createdAtIso);
    const { plaintextJson, itemCount } = serializeWorkspaceBackupManifest(
      req.workspace,
      req.destinationId,
      now,
      Boolean(req.compact)
    );
    const contentHash = await computeCanonicalHashInWorker(req.workspace);

    if (req.shouldEncrypt && req.password) {
      const envelope = await encryptBackupPayload(plaintextJson, req.password);
      const uploadText = serializeEncryptedBackupFile(
        envelope,
        req.filename,
        req.createdAtIso
      );
      const sizeBytes = new TextEncoder().encode(uploadText).byteLength;
      const response: BackupWorkerResponse = {
        id: req.id,
        ok: true,
        itemCount,
        uploadText,
        encryptedEnvelope: envelope,
        sizeBytes,
        contentHash,
      };
      self.postMessage(response);
    } else {
      const sizeBytes = new TextEncoder().encode(plaintextJson).byteLength;
      const response: BackupWorkerResponse = {
        id: req.id,
        ok: true,
        itemCount,
        uploadText: plaintextJson,
        plaintextJson,
        sizeBytes,
        contentHash,
      };
      self.postMessage(response);
    }
  } catch (err) {
    const response: BackupWorkerResponse = {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : 'Backup worker failed.',
    };
    self.postMessage(response);
  }
};
