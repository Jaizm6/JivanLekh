// IndexedDB persistence for File System Access API directory handles (Local / Syncthing sync & backup)

const DB_NAME = 'jivanlekh_fs_handles_v1';
const STORE_NAME = 'handles';

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open handle store'));
  });
}

export async function saveLocalDirectoryHandle(
  key: 'sync_local_folder' | 'backup_local_device',
  handle: FileSystemDirectoryHandle
): Promise<boolean> {
  try {
    const db = await openHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(handle, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to save directory handle'));
    });
    db.close();
    return true;
  } catch {
    return false;
  }
}

export async function loadLocalDirectoryHandle(
  key: 'sync_local_folder' | 'backup_local_device'
): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await openHandleDb();
    const result = await new Promise<FileSystemDirectoryHandle | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () =>
        resolve((req.result as FileSystemDirectoryHandle | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export async function ensureDirectoryPermission(
  handle: FileSystemDirectoryHandle,
  mode: 'read' | 'readwrite'
): Promise<boolean> {
  try {
    const permFn = (
      handle as unknown as {
        queryPermission?: (opts: { mode: string }) => Promise<PermissionState>;
        requestPermission?: (opts: { mode: string }) => Promise<PermissionState>;
      }
    );
    if (!permFn.queryPermission) return true;
    const current = await permFn.queryPermission({ mode });
    if (current === 'granted') return true;
    if (permFn.requestPermission) {
      const requested = await permFn.requestPermission({ mode });
      return requested === 'granted';
    }
    return false;
  } catch {
    return false;
  }
}

export async function writeFileToDirectoryHandle(
  handle: FileSystemDirectoryHandle,
  filename: string,
  content: string
): Promise<void> {
  const ok = await ensureDirectoryPermission(handle, 'readwrite');
  if (!ok) {
    throw new Error(`Write permission denied for folder "${handle.name}". Re-select the folder and grant access.`);
  }
  const fileHandle = await handle.getFileHandle(filename, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
}

export async function readFileFromDirectoryHandle(
  handle: FileSystemDirectoryHandle,
  filename: string
): Promise<string | null> {
  const ok = await ensureDirectoryPermission(handle, 'read');
  if (!ok) {
    throw new Error(`Read permission denied for folder "${handle.name}". Re-select the folder and grant access.`);
  }
  try {
    const fileHandle = await handle.getFileHandle(filename);
    const file = await fileHandle.getFile();
    return await file.text();
  } catch (err) {
    if (
      err &&
      typeof err === 'object' &&
      'name' in err &&
      (err as { name?: string }).name === 'NotFoundError'
    ) {
      return null;
    }
    throw err instanceof Error
      ? err
      : new Error(`Failed to read ${filename} from folder "${handle.name}".`);
  }
}
