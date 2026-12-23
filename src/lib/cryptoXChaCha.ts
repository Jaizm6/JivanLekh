import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import type {
  EncryptedVaultEnvelope,
  NoteItem,
  SensitiveNotePayload,
} from '../types/jivanlekh';
import {
  reportStorageFailure,
  writeLocalStorageVerified,
} from './storageErrors';

const DEVICE_MWK_STORAGE_KEY = 'jivanlekh_device_mwk_v2';
export const PBKDF2_ITERATIONS_NEW = 600_000;
const LEGACY_PBKDF2_ITERATIONS = 100_000;
const NONCE_BYTES = 24; // 192-bit XChaCha20-Poly1305 extended nonce
const SALT_BYTES = 16;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Chunked Base64 encoder (8 KB chunks) to avoid O(N^2) string concatenation on large notes.
 */
export function toBase64Fast(bytes: Uint8Array): string {
  const CHUNK_SIZE = 0x2000;
  if (bytes.byteLength <= CHUNK_SIZE) {
    return btoa(String.fromCharCode(...bytes));
  }
  const chunks: string[] = [];
  for (let i = 0; i < bytes.byteLength; i += CHUNK_SIZE) {
    const slice = bytes.subarray(i, i + CHUNK_SIZE);
    chunks.push(String.fromCharCode(...slice));
  }
  return btoa(chunks.join(''));
}

export function fromBase64Fast(b64: string): Uint8Array {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// In-memory Master Workspace Key & memoization caches for sub-millisecond saves
let cachedMasterKey: Uint8Array | null = null;
let cachedMasterKeyB64: string | null = null;
const MAX_CRYPTO_CACHE_ENTRIES = 500;
const sealedNoteCache = new Map<
  string,
  { fingerprint: string; sealed: NoteItem }
>();
const unsealedNoteCache = new Map<
  string,
  { ciphertext: string; unsealed: NoteItem }
>();

function setBoundedCache<V>(map: Map<string, V>, key: string, value: V): void {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= MAX_CRYPTO_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== undefined) map.delete(oldestKey);
  }
  map.set(key, value);
}

function computePlainNoteFingerprint(note: NoteItem): string {
  return `${note.id}|${note.updatedAt}|${note.deletedAt ?? ''}|${note.title.length}|${note.content.length}|${note.tags.join(',')}|${note.attributes?.length ?? 0}|${note.revisions?.length ?? 0}|${note.pinned ? 1 : 0}|${note.favorite ? 1 : 0}|${note.color ?? ''}|${note.notebookId ?? ''}|${note.locked ? 1 : 0}`;
}

/**
 * Retrieves or provisions the 256-bit client Master Workspace Key in memory.
 * Guarantees the key is never used or cached unless confirmed persisted in storage,
 * and never overwrites a present-but-invalid key.
 */
export function getOrCreateSessionMasterKey(): Uint8Array {
  let existingB64: string | null;
  try {
    existingB64 = localStorage.getItem(DEVICE_MWK_STORAGE_KEY);
  } catch (err) {
    cachedMasterKey = null;
    cachedMasterKeyB64 = null;
    throw new Error(
      err instanceof Error
        ? `Unable to read device master key from browser storage: ${err.message}`
        : 'Unable to read device master key from browser storage.'
    );
  }

  if (existingB64 !== null) {
    if (
      cachedMasterKey &&
      cachedMasterKeyB64 !== null &&
      existingB64 === cachedMasterKeyB64
    ) {
      return cachedMasterKey;
    }

    let parsed: Uint8Array;
    try {
      parsed = fromBase64Fast(existingB64);
    } catch {
      cachedMasterKey = null;
      cachedMasterKeyB64 = null;
      throw new Error(
        'Device master key in browser storage is corrupted and cannot be decoded. Restore from backup or start fresh.'
      );
    }

    if (parsed.byteLength !== 32) {
      cachedMasterKey = null;
      cachedMasterKeyB64 = null;
      throw new Error(
        `Device master key in browser storage is invalid or truncated (${parsed.byteLength} bytes; expected 32 bytes). Restore from backup or start fresh.`
      );
    }

    cachedMasterKey = parsed;
    cachedMasterKeyB64 = existingB64;
    return parsed;
  }

  cachedMasterKey = null;
  cachedMasterKeyB64 = null;

  const fresh = crypto.getRandomValues(new Uint8Array(32));
  const freshB64 = toBase64Fast(fresh);
  const res = writeLocalStorageVerified(DEVICE_MWK_STORAGE_KEY, freshB64);
  if (!res.ok) {
    const msg = res.error
      ? `Failed to save device master key to browser storage: ${res.error}`
      : 'Failed to save device master key to browser storage.';
    reportStorageFailure('Device encryption key', msg, {
      quotaExceeded: res.quotaExceeded,
    });
    throw new Error(msg);
  }

  let verifiedReadBack: string | null;
  try {
    verifiedReadBack = localStorage.getItem(DEVICE_MWK_STORAGE_KEY);
  } catch {
    verifiedReadBack = null;
  }
  if (verifiedReadBack !== freshB64) {
    const msg =
      'Failed to read back newly created device master key from browser storage.';
    reportStorageFailure('Device encryption key', msg);
    throw new Error(msg);
  }

  cachedMasterKey = fresh;
  cachedMasterKeyB64 = freshB64;
  return fresh;
}

export function setSessionMasterKey(key: Uint8Array | null): void {
  cachedMasterKey = key;
  cachedMasterKeyB64 = key ? toBase64Fast(key) : null;
  sealedNoteCache.clear();
  unsealedNoteCache.clear();
}

/**
 * Derives a 256-bit key from a user passphrase via WebCrypto PBKDF2-SHA256.
 * Never caches passphrases or uses passphrase text in any cache key.
 */
export async function derivePassphraseKey256(
  passphrase: string,
  salt: Uint8Array,
  iterations = PBKDF2_ITERATIONS_NEW
): Promise<Uint8Array> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return new Uint8Array(bits);
}

/**
 * Derives a unique 256-bit per-note subkey via HKDF-SHA256.
 */
export function deriveNoteSubkey(
  masterKey: Uint8Array,
  noteSalt: Uint8Array,
  noteId: string
): Uint8Array {
  const info = encoder.encode(`jivanlekh:note:xchacha20:v2:${noteId}`);
  return hkdf(sha256, masterKey, noteSalt, info, 32);
}

function buildNoteAad(
  note: Pick<NoteItem, 'id' | 'workspaceId' | 'updatedAt'>
): Uint8Array {
  return encoder.encode(
    `${note.id}|${note.workspaceId ?? 'ws_personal'}|${note.updatedAt}`
  );
}

/**
 * Encrypts a UTF-8 payload with a passphrase using XChaCha20-Poly1305.
 * Uses a fresh 16-byte salt and 600,000 PBKDF2-SHA256 iterations per backup/lock.
 */
export async function encryptPayloadXChaCha(
  plaintext: string,
  passphrase: string,
  aadContext = 'jivanlekh:vault:v2'
): Promise<EncryptedVaultEnvelope> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const key = await derivePassphraseKey256(
    passphrase,
    salt,
    PBKDF2_ITERATIONS_NEW
  );
  const aad = encoder.encode(aadContext);

  const cipher = xchacha20poly1305(key, nonce, aad);
  const ciphertext = cipher.encrypt(encoder.encode(plaintext));

  return {
    v: 2,
    alg: 'XCHACHA20-POLY1305',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS_NEW,
    salt: toBase64Fast(salt),
    iv: toBase64Fast(nonce),
    aad: aadContext,
    ciphertext: toBase64Fast(ciphertext),
  };
}

/**
 * Decrypts an XChaCha20-Poly1305 envelope with a passphrase.
 * Honors the iterations stored in the envelope (falling back to legacy 100,000).
 */
export async function decryptPayloadXChaCha(
  envelope: EncryptedVaultEnvelope,
  passphrase: string
): Promise<string> {
  const salt = fromBase64Fast(envelope.salt);
  const nonce = fromBase64Fast(envelope.iv);
  const ciphertext = fromBase64Fast(envelope.ciphertext);
  const iterations =
    typeof envelope.iterations === 'number' &&
    Number.isFinite(envelope.iterations) &&
    envelope.iterations > 0
      ? Math.floor(envelope.iterations)
      : LEGACY_PBKDF2_ITERATIONS;
  const key = await derivePassphraseKey256(passphrase, salt, iterations);
  const aad = envelope.aad ? encoder.encode(envelope.aad) : undefined;

  const cipher = xchacha20poly1305(key, nonce, aad);
  const decryptedBytes = cipher.decrypt(ciphertext);
  return decoder.decode(decryptedBytes);
}

export function stripUnreadableNoteFields(note: NoteItem): NoteItem {
  if (!('unreadable' in note) && !('unreadableError' in note)) {
    return note;
  }
  const { unreadable, unreadableError, ...clean } = note;
  if (unreadable) {
    return {
      ...clean,
      title: '',
      content: '',
      tags: [],
      attributes: [],
      revisions: [],
    };
  }
  return clean;
}

/**
 * Synchronously seals a NoteItem with XChaCha20-Poly1305 before storage.
 * Uses an O(1) dirty-fingerprint cache so unchanged notes are never re-encrypted.
 */
export function sealNoteForStorage(
  note: NoteItem,
  masterKey?: Uint8Array
): NoteItem {
  // Preserve unreadable notes completely unaltered (and stripped of UI flags)
  if (note.unreadable) {
    return stripUnreadableNoteFields(note);
  }

  // Never seal with a key that is not verified persisted in browser storage
  const persistedKey = getOrCreateSessionMasterKey();
  if (masterKey !== undefined) {
    if (
      masterKey.byteLength !== persistedKey.byteLength ||
      masterKey.some((byte, idx) => byte !== persistedKey[idx])
    ) {
      throw new Error(
        'Cannot seal note: provided device master key is not persisted in browser storage.'
      );
    }
  }
  const activeKey = persistedKey;

  const sanitizedNote = stripUnreadableNoteFields(note);

  // Already sealed note passed through directly
  if (
    sanitizedNote.encryptedPayload &&
    sanitizedNote.encryptedPayload.alg === 'XCHACHA20-POLY1305' &&
    !sanitizedNote.title &&
    !sanitizedNote.content
  ) {
    return sanitizedNote;
  }

  const fingerprint = computePlainNoteFingerprint(sanitizedNote);
  const cached = sealedNoteCache.get(sanitizedNote.id);
  if (cached && cached.fingerprint === fingerprint) {
    return cached.sealed;
  }

  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const subkey = deriveNoteSubkey(activeKey, salt, sanitizedNote.id);
  const aad = buildNoteAad(sanitizedNote);

  const sensitive: SensitiveNotePayload = {
    title: sanitizedNote.title,
    content: sanitizedNote.content,
    tags: sanitizedNote.tags,
    attributes: sanitizedNote.attributes,
    revisions: sanitizedNote.revisions,
  };

  const cipher = xchacha20poly1305(subkey, nonce, aad);
  const ciphertextBytes = cipher.encrypt(
    encoder.encode(JSON.stringify(sensitive))
  );
  const ciphertextB64 = toBase64Fast(ciphertextBytes);

  const digestBytes = hmac(
    sha256,
    activeKey,
    encoder.encode(sanitizedNote.content)
  );

  const sealed: NoteItem = {
    ...sanitizedNote,
    title: '',
    content: '',
    tags: [],
    attributes: [],
    revisions: [],
    contentDigest: toBase64Fast(digestBytes),
    encryptedPayload: {
      v: 2,
      alg: 'XCHACHA20-POLY1305',
      kdf: 'HKDF-SHA256',
      salt: toBase64Fast(salt),
      iv: toBase64Fast(nonce),
      ciphertext: ciphertextB64,
    },
  };

  setBoundedCache(sealedNoteCache, sanitizedNote.id, { fingerprint, sealed });
  setBoundedCache(unsealedNoteCache, sanitizedNote.id, {
    ciphertext: ciphertextB64,
    unsealed: {
      ...sanitizedNote,
      contentDigest: sealed.contentDigest,
      encryptedPayload: null,
    },
  });

  return sealed;
}

/**
 * Synchronously unseals a stored NoteItem back into plaintext in memory.
 * Legacy plaintext notes pass through untouched and are sealed on the next save.
 */
export function unsealNoteFromStorage(
  storedNote: NoteItem,
  masterKey: Uint8Array = getOrCreateSessionMasterKey()
): NoteItem {
  const env = storedNote.encryptedPayload;
  if (!env || env.alg !== 'XCHACHA20-POLY1305') {
    return storedNote;
  }

  const cached = unsealedNoteCache.get(storedNote.id);
  if (cached && cached.ciphertext === env.ciphertext) {
    return {
      ...storedNote,
      title: cached.unsealed.title,
      content: cached.unsealed.content,
      tags: cached.unsealed.tags,
      attributes: cached.unsealed.attributes,
      revisions: cached.unsealed.revisions,
      encryptedPayload: null,
    };
  }

  const salt = fromBase64Fast(env.salt);
  const nonce = fromBase64Fast(env.iv);
  const ciphertext = fromBase64Fast(env.ciphertext);
  const subkey = deriveNoteSubkey(masterKey, salt, storedNote.id);
  const aad = buildNoteAad(storedNote);

  const cipher = xchacha20poly1305(subkey, nonce, aad);
  const decryptedBytes = cipher.decrypt(ciphertext);
  const payload = JSON.parse(
    decoder.decode(decryptedBytes)
  ) as SensitiveNotePayload;

  const unsealed: NoteItem = {
    ...storedNote,
    title: payload.title ?? '',
    content: payload.content ?? '',
    tags: Array.isArray(payload.tags) ? payload.tags : [],
    attributes: payload.attributes ?? [],
    revisions: payload.revisions ?? [],
    encryptedPayload: null,
  };

  const fingerprint = computePlainNoteFingerprint(unsealed);
  setBoundedCache(sealedNoteCache, storedNote.id, { fingerprint, sealed: storedNote });
  setBoundedCache(unsealedNoteCache, storedNote.id, {
    ciphertext: env.ciphertext,
    unsealed,
  });

  return unsealed;
}


