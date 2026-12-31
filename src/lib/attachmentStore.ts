/**
 * Binary Attachment Store (INK-4)
 *
 * Stores large canvas images and camera captures as indexed attachments in
 * IndexedDB + an in-memory cache so `note.content` and `localStorage` remain
 * lean while sync & backup include every attachment's full data URL.
 */

import type { AttachmentMeta, JivanlekhWorkspaceData } from '../types/jivanlekh';
import {
  clearStorageFailure,
  isQuotaExceededError,
  reportStorageFailure,
} from './storageErrors';

const ATTACHMENT_DB_NAME = 'jivanlekh_attachments_db_v1';
const ATTACHMENT_STORE_NAME = 'attachments';
const IDB_TIMEOUT_MS = 1800;
const INLINE_ATTACHMENT_LIMIT = 16 * 1024;

interface AttachmentRecord {
  id: string;
  dataUrl: string;
  updatedAt: number;
}

const DESKTOP_MEMORY_CACHE_MAX_BYTES = 24 * 1024 * 1024;
const MOBILE_MEMORY_CACHE_MAX_BYTES = 10 * 1024 * 1024;
const DESKTOP_MEMORY_CACHE_MAX_ENTRIES = 64;
const MOBILE_MEMORY_CACHE_MAX_ENTRIES = 32;

const isMobileAttachmentProfile = (): boolean =>
  typeof navigator !== 'undefined' &&
  /Android|iPhone|iPod|Mobile/i.test(navigator.userAgent || '');

let attachmentMemoryMaxBytes = isMobileAttachmentProfile()
  ? MOBILE_MEMORY_CACHE_MAX_BYTES
  : DESKTOP_MEMORY_CACHE_MAX_BYTES;
let attachmentMemoryMaxEntries = isMobileAttachmentProfile()
  ? MOBILE_MEMORY_CACHE_MAX_ENTRIES
  : DESKTOP_MEMORY_CACHE_MAX_ENTRIES;
let memoryAttachmentCacheBytes = 0;
let memoryAttachmentEvictions = 0;

const memoryAttachmentCache = new Map<string, string>();
const pendingListeners = new Map<string, Set<(dataUrl: string) => void>>();

function setMemoryAttachment(id: string, dataUrl: string): void {
  if (!id || !dataUrl) return;
  const prev = memoryAttachmentCache.get(id);
  if (prev !== undefined) {
    memoryAttachmentCacheBytes = Math.max(0, memoryAttachmentCacheBytes - prev.length);
    memoryAttachmentCache.delete(id);
  }
  memoryAttachmentCache.set(id, dataUrl);
  memoryAttachmentCacheBytes += dataUrl.length;
  for (const [k, v] of Array.from(memoryAttachmentCache.entries())) {
    if (
      memoryAttachmentCache.size <= attachmentMemoryMaxEntries &&
      memoryAttachmentCacheBytes <= attachmentMemoryMaxBytes
    ) {
      break;
    }
    if (memoryAttachmentCache.size === 1) break;
    memoryAttachmentCache.delete(k);
    memoryAttachmentCacheBytes = Math.max(0, memoryAttachmentCacheBytes - v.length);
    memoryAttachmentEvictions += 1;
  }
}

function deleteMemoryAttachment(id: string): void {
  const prev = memoryAttachmentCache.get(id);
  if (prev === undefined) return;
  memoryAttachmentCache.delete(id);
  memoryAttachmentCacheBytes = Math.max(0, memoryAttachmentCacheBytes - prev.length);
}

export function getAttachmentMemoryCacheStats(): {
  entries: number;
  bytes: number;
  maxBytes: number;
  maxEntries: number;
  evictions: number;
} {
  return {
    entries: memoryAttachmentCache.size,
    bytes: memoryAttachmentCacheBytes,
    maxBytes: attachmentMemoryMaxBytes,
    maxEntries: attachmentMemoryMaxEntries,
    evictions: memoryAttachmentEvictions,
  };
}

export function setAttachmentMemoryBudgetForTests(opts?: {
  maxBytes?: number;
  maxEntries?: number;
}): void {
  const mobile = isMobileAttachmentProfile();
  attachmentMemoryMaxBytes =
    opts?.maxBytes ?? (mobile ? MOBILE_MEMORY_CACHE_MAX_BYTES : DESKTOP_MEMORY_CACHE_MAX_BYTES);
  attachmentMemoryMaxEntries =
    opts?.maxEntries ?? (mobile ? MOBILE_MEMORY_CACHE_MAX_ENTRIES : DESKTOP_MEMORY_CACHE_MAX_ENTRIES);
}

export function evictAttachmentMemoryCache(): void {
  memoryAttachmentEvictions += memoryAttachmentCache.size;
  memoryAttachmentCache.clear();
  memoryAttachmentCacheBytes = 0;
}

function withIdbTimeout<T>(op: () => Promise<T>, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`Attachment IndexedDB ${label} timed out.`));
      }
    }, IDB_TIMEOUT_MS);

    op().then(
      (res) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(res);
        }
      },
      (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      }
    );
  });
}

function openAttachmentDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB unavailable'));
  }
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(ATTACHMENT_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(ATTACHMENT_STORE_NAME)) {
        db.createObjectStore(ATTACHMENT_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
    req.onblocked = () => reject(new Error('IndexedDB open blocked'));
  });
}

function notifyAttachmentLoaded(id: string, dataUrl: string) {
  const listeners = pendingListeners.get(id);
  if (!listeners) return;
  pendingListeners.delete(id);
  for (const cb of listeners) {
    try {
      cb(dataUrl);
    } catch {
      // ignore subscriber failure
    }
  }
}

export function getCachedAttachmentData(id: string): string | undefined {
  if (!id) return undefined;
  const hit = memoryAttachmentCache.get(id);
  if (hit !== undefined) {
    // Move to MRU tail
    memoryAttachmentCache.delete(id);
    memoryAttachmentCache.set(id, hit);
  }
  return hit;
}

export function subscribeAttachmentLoad(
  id: string,
  onLoad: (dataUrl: string) => void
): void {
  if (!id) return;
  const cached = memoryAttachmentCache.get(id);
  if (cached) {
    onLoad(cached);
    return;
  }
  let set = pendingListeners.get(id);
  if (!set) {
    set = new Set();
    pendingListeners.set(id, set);
  }
  set.add(onLoad);
  void getAttachmentData(id).then((loaded) => {
    if (loaded) notifyAttachmentLoaded(id, loaded);
  });
}

export async function putAttachmentData(
  id: string,
  dataUrl: string,
  options?: { strict?: boolean }
): Promise<void> {
  if (!id || !dataUrl) return;
  if (!options?.strict) {
    setMemoryAttachment(id, dataUrl);
    notifyAttachmentLoaded(id, dataUrl);
  }
  if (typeof indexedDB === 'undefined') {
    setMemoryAttachment(id, dataUrl);
    notifyAttachmentLoaded(id, dataUrl);
    return;
  }
  let db: IDBDatabase | null = null;
  try {
    db = await withIdbTimeout(() => openAttachmentDb(), 'open-put');
    await withIdbTimeout(
      () =>
        new Promise<void>((resolve, reject) => {
          const tx = db!.transaction(ATTACHMENT_STORE_NAME, 'readwrite');
          tx.objectStore(ATTACHMENT_STORE_NAME).put({
            id,
            dataUrl,
            updatedAt: Date.now(),
          } satisfies AttachmentRecord);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error('put failed'));
          tx.onabort = () => reject(tx.error || new Error('put aborted'));
        }),
      'put'
    );
    if (options?.strict) {
      setMemoryAttachment(id, dataUrl);
      notifyAttachmentLoaded(id, dataUrl);
    }
    clearStorageFailure('Attachments');
  } catch (err) {
    // Keep in-memory cache intact if non-strict IDB fails, and alert the user on real write/quota errors
    const msg =
      err instanceof Error
        ? err.message
        : 'Failed to save drawing or image attachment.';
    reportStorageFailure('Attachments', msg, {
      quotaExceeded: isQuotaExceededError(err),
    });
    if (options?.strict) {
      throw err instanceof Error ? err : new Error(msg);
    }
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

/** Converts a base64 data URL into a Blob for safe in-app viewing or download. */
export function dataUrlToBlob(dataUrl: string, fallbackMime = 'application/octet-stream'): Blob | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (!dataUrl.startsWith('data:') || commaIdx < 0) return null;
    const header = dataUrl.slice(5, commaIdx);
    const mimeMatch = /^([^;,]+)/.exec(header);
    const mime = mimeMatch ? mimeMatch[1] : fallbackMime;
    const b64 = dataUrl.slice(commaIdx + 1);
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

export async function getAttachmentData(id: string): Promise<string | undefined> {
  if (!id) return undefined;
  const cached = memoryAttachmentCache.get(id);
  if (cached) return cached;
  if (typeof indexedDB === 'undefined') return undefined;
  let db: IDBDatabase | null = null;
  try {
    db = await withIdbTimeout(() => openAttachmentDb(), 'open-get');
    const rec = await withIdbTimeout(
      () =>
        new Promise<AttachmentRecord | undefined>((resolve, reject) => {
          const tx = db!.transaction(ATTACHMENT_STORE_NAME, 'readonly');
          const req = tx.objectStore(ATTACHMENT_STORE_NAME).get(id);
          req.onsuccess = () => resolve(req.result as AttachmentRecord | undefined);
          req.onerror = () => reject(req.error || new Error('get failed'));
        }),
      'get'
    );
    if (rec?.dataUrl) {
      setMemoryAttachment(id, rec.dataUrl);
      return rec.dataUrl;
    }
    return undefined;
  } catch {
    return undefined;
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

export async function deleteAttachmentData(id: string): Promise<void> {
  if (!id) return;
  deleteMemoryAttachment(id);
  pendingListeners.delete(id);
  if (typeof indexedDB === 'undefined') return;
  let db: IDBDatabase | null = null;
  try {
    db = await withIdbTimeout(() => openAttachmentDb(), 'open-delete');
    await withIdbTimeout(
      () =>
        new Promise<void>((resolve, reject) => {
          const tx = db!.transaction(ATTACHMENT_STORE_NAME, 'readwrite');
          tx.objectStore(ATTACHMENT_STORE_NAME).delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error || new Error('delete failed'));
        }),
      'delete'
    );
  } catch {
    // ignore
  } finally {
    try {
      db?.close();
    } catch {
      // ignore
    }
  }
}

export function cacheAttachmentMetadataPayloads(
  attachments: readonly AttachmentMeta[] | undefined
): void {
  if (!attachments || attachments.length === 0) return;
  for (let i = 0; i < attachments.length; i++) {
    const att = attachments[i];
    if (att?.id && att.dataUrl && !att.deletedAt) {
      setMemoryAttachment(att.id, att.dataUrl);
      void putAttachmentData(att.id, att.dataUrl);
    }
  }
}

export function attachCachedAttachmentPayloadsSync(
  workspace: JivanlekhWorkspaceData
): JivanlekhWorkspaceData {
  if (!workspace.attachments || workspace.attachments.length === 0) {
    return workspace;
  }
  let changed = false;
  const nextAttachments = workspace.attachments.map((att) => {
    if (att.deletedAt || att.dataUrl) return att;
    const cached = memoryAttachmentCache.get(att.id);
    if (!cached) return att;
    changed = true;
    return { ...att, dataUrl: cached };
  });
  return changed ? { ...workspace, attachments: nextAttachments } : workspace;
}

export async function hydrateWorkspaceAttachments(
  workspace: JivanlekhWorkspaceData
): Promise<JivanlekhWorkspaceData> {
  if (!workspace.attachments || workspace.attachments.length === 0) {
    return workspace;
  }
  let changed = false;
  const nextAttachments = await Promise.all(
    workspace.attachments.map(async (att) => {
      if (att.deletedAt) return att;
      if (att.dataUrl) {
        setMemoryAttachment(att.id, att.dataUrl);
        return att;
      }
      const dataUrl = await getAttachmentData(att.id);
      if (!dataUrl) return att;
      changed = true;
      return { ...att, dataUrl };
    })
  );
  return changed ? { ...workspace, attachments: nextAttachments } : workspace;
}

export function offloadLargeAttachmentsForStorage(
  workspace: JivanlekhWorkspaceData
): JivanlekhWorkspaceData {
  if (!workspace.attachments || workspace.attachments.length === 0) {
    return workspace;
  }
  let changed = false;
  const nextAttachments = workspace.attachments.map((att) => {
    if (att.dataUrl && att.dataUrl.length > INLINE_ATTACHMENT_LIMIT) {
      if (!att.deletedAt) {
        setMemoryAttachment(att.id, att.dataUrl);
        void putAttachmentData(att.id, att.dataUrl);
      }
      changed = true;
      const { dataUrl: _omitted, ...rest } = att;
      return rest;
    }
    return att;
  });
  return changed ? { ...workspace, attachments: nextAttachments } : workspace;
}

export function resetAttachmentStoreForTests(): void {
  memoryAttachmentCache.clear();
  memoryAttachmentCacheBytes = 0;
  memoryAttachmentEvictions = 0;
  pendingListeners.clear();
  setAttachmentMemoryBudgetForTests();
}
