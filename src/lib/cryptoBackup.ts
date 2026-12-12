import type {
  AppLockPinHash,
  EncryptedVaultEnvelope,
  JivanlekhWorkspaceData,
  WorkspaceSettings,
} from '../types/jivanlekh';
import {
  PBKDF2_ITERATIONS_NEW,
  decryptPayloadXChaCha,
  encryptPayloadXChaCha,
  fromBase64Fast,
  stripUnreadableNoteFields,
  toBase64Fast,
} from './cryptoXChaCha';

export const SYNC_PBKDF2_ITERATIONS = PBKDF2_ITERATIONS_NEW; // 600,000 iterations for new data
export const LEGACY_PBKDF2_ITERATIONS = 100_000;
export const PIN_PBKDF2_ITERATIONS = PBKDF2_ITERATIONS_NEW;
export const MAX_SUPPORTED_SYNC_SCHEMA_VERSION = 2;
export const JIVANLEKH_E2EE_SYNC_FORMAT = 'jivanlekh-e2ee-sync-v1';
export const SYNC_DECRYPT_MISMATCH_MESSAGE =
  "Sync encryption passphrase doesn't match the remote file. Enter the current passphrase.";

export class SyncDecryptError extends Error {
  readonly code = 'SYNC_DECRYPT_FAILED' as const;

  constructor(message = SYNC_DECRYPT_MISMATCH_MESSAGE) {
    super(message);
    this.name = 'SyncDecryptError';
  }
}

export interface EncryptedSyncBundle {
  format: typeof JIVANLEKH_E2EE_SYNC_FORMAT;
  version: 1;
  algorithm: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  /** Shared random salt for this encrypted sync vault so devices derive the session key once per salt. */
  syncSalt: string;
  updatedAt: string;
  envelope: EncryptedVaultEnvelope;
}

export interface SyncDeserializeResult {
  workspace: JivanlekhWorkspaceData;
  adoptedSyncSalt?: string;
}

export interface SyncSerializeResult {
  serialized: string;
  syncSaltUsed?: string;
}

// ============================================================================
// DEVICE-ONLY SETTINGS & SALTED PBKDF2 PIN HASHING
// ============================================================================

export const DEVICE_ONLY_SETTING_KEYS: readonly (keyof WorkspaceSettings)[] = [
  'appLockEnabled',
  'appLockPin',
  'appLockPinHash',
  'autoRelockSeconds',
  'notificationsEnabled',
  'pdfOpenMode',
  'privacyMode',
];

/**
 * Returns a shallow copy of WorkspaceSettings with all device-only fields removed
 * so they are never written to remote sync files, backups, exports, or hashes.
 */
export function stripDeviceOnlySettings(
  settings: WorkspaceSettings
): WorkspaceSettings {
  const cleaned = { ...settings };
  for (const key of DEVICE_ONLY_SETTING_KEYS) {
    delete cleaned[key];
  }
  return cleaned;
}

/**
 * Merges incoming remote/restored settings while strictly preserving every
 * device-only setting from the current local device.
 */
export function preserveLocalDeviceSettings(
  localSettings: WorkspaceSettings,
  incomingSettings: WorkspaceSettings
): WorkspaceSettings {
  const merged: WorkspaceSettings = {
    ...stripDeviceOnlySettings(incomingSettings),
  };
  for (const key of DEVICE_ONLY_SETTING_KEYS) {
    if (localSettings[key] !== undefined) {
      (merged as unknown as Record<string, unknown>)[key] = localSettings[key];
    } else {
      delete (merged as unknown as Record<string, unknown>)[key];
    }
  }
  return merged;
}

function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

/**
 * Hashes an App Lock PIN with a fresh random 16-byte salt using PBKDF2-SHA256 (600,000 iterations).
 */
export async function hashAppLockPin(pin: string): Promise<AppLockPinHash> {
  const cleaned = pin.trim();
  if (!cleaned) {
    throw new Error('App Lock PIN cannot be empty.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(cleaned),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations: PIN_PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return {
    alg: 'PBKDF2-SHA256',
    iterations: PIN_PBKDF2_ITERATIONS,
    salt: toBase64Fast(salt),
    hash: toBase64Fast(new Uint8Array(derivedBits)),
  };
}

/**
 * Verifies a candidate PIN against a stored salted PBKDF2-SHA256 PIN hash in constant time.
 */
export async function verifyAppLockPin(
  candidatePin: string,
  stored: AppLockPinHash | null | undefined
): Promise<boolean> {
  if (
    !stored ||
    stored.alg !== 'PBKDF2-SHA256' ||
    typeof stored.salt !== 'string' ||
    typeof stored.hash !== 'string' ||
    !stored.salt ||
    !stored.hash
  ) {
    return false;
  }
  try {
    const salt = fromBase64Fast(stored.salt);
    const expected = fromBase64Fast(stored.hash);
    const iterations =
      typeof stored.iterations === 'number' &&
      Number.isFinite(stored.iterations) &&
      stored.iterations > 0
        ? Math.floor(stored.iterations)
        : LEGACY_PBKDF2_ITERATIONS;
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(candidatePin.trim()),
      'PBKDF2',
      false,
      ['deriveBits']
    );
    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: salt.buffer as ArrayBuffer,
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      expected.byteLength * 8
    );
    return timingSafeEqualBytes(new Uint8Array(derivedBits), expected);
  } catch {
    return false;
  }
}

// ============================================================================
// SYNC SESSION KEY CACHE (Salt-Only Keyed, Non-Extractable CryptoKey)
// ============================================================================

/**
 * In-memory cache of non-extractable AES-256-GCM CryptoKeys keyed ONLY by the
 * base64 salt string (never by passphrase text).
 */
const syncAesKeyCache = new Map<
  string,
  { key: CryptoKey; iterations: number }
>();

/**
 * Monotonically increasing request counter guarding async PBKDF2 key derivations
 * so an older in-flight derivation can never overwrite a newer cached key or
 * repopulate a cleared cache.
 */
let syncKeyDerivationCounter = 0;

export function generateSyncSalt(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return toBase64Fast(bytes);
}

export function clearSyncKeyCache(): void {
  syncKeyDerivationCounter += 1;
  syncAesKeyCache.clear();
}

export function hasCachedSyncKey(saltB64?: string | null): boolean {
  if (!saltB64 || !saltB64.trim()) return false;
  return syncAesKeyCache.has(saltB64.trim());
}

export function getCachedSyncKey(
  saltB64: string,
  expectedIterations?: number
): CryptoKey | null {
  const entry = syncAesKeyCache.get(saltB64);
  if (!entry) return null;
  if (
    expectedIterations !== undefined &&
    entry.iterations !== expectedIterations
  ) {
    return null;
  }
  return entry.key;
}

export function cacheSyncKey(
  saltB64: string,
  key: CryptoKey,
  iterations: number,
  requestId?: number
): boolean {
  if (requestId !== undefined && requestId !== syncKeyDerivationCounter) {
    return false;
  }
  if (syncAesKeyCache.size >= 16 && !syncAesKeyCache.has(saltB64)) {
    const oldest = syncAesKeyCache.keys().next().value;
    if (oldest) syncAesKeyCache.delete(oldest);
  }
  syncAesKeyCache.set(saltB64, { key, iterations });
  return true;
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function deriveAesGcmKey(
  password: string,
  salt: Uint8Array,
  iterations = SYNC_PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt.buffer as ArrayBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false, // Non-extractable CryptoKey
    ['encrypt', 'decrypt']
  );
}

/**
 * Derives and caches the non-extractable AES-256-GCM sync CryptoKey once for a
 * given base64 salt (using 600,000 iterations by default).
 * Uses a monotonic request counter so an older derivation never overwrites a newer key.
 */
export async function unlockSyncAesKey(
  passphrase: string,
  saltB64: string,
  iterations = SYNC_PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const cleanPass = passphrase.trim();
  const cleanSalt = saltB64.trim();
  if (!cleanPass) {
    throw new Error('Sync passphrase is required.');
  }
  if (!cleanSalt) {
    throw new Error('Sync salt is required.');
  }
  const requestId = ++syncKeyDerivationCounter;
  const saltBytes = fromBase64Fast(cleanSalt);
  const key = await deriveAesGcmKey(cleanPass, saltBytes, iterations);
  cacheSyncKey(cleanSalt, key, iterations, requestId);
  return key;
}

export type EncryptedEnvelope = EncryptedVaultEnvelope;

/**
 * Encrypts a UTF-8 JSON payload locally using Web Crypto PBKDF2-SHA256 + AES-256-GCM.
 * When `reuseCachedKey: true` and `saltB64` is supplied, reuses the session's
 * cached non-extractable CryptoKey for that salt (deriving once if not cached)
 * and generates only a fresh random 12-byte IV.
 */
export async function encryptPayloadAesGcm(
  plaintextJson: string,
  passphrase?: string,
  optionsOrAad?:
    | string
    | {
        aad?: string;
        saltB64?: string;
        reuseCachedKey?: boolean;
      }
): Promise<EncryptedEnvelope> {
  const aad =
    typeof optionsOrAad === 'string'
      ? optionsOrAad
      : optionsOrAad?.aad ?? 'jivanlekh:sync:v1';
  const reuseCachedKey =
    typeof optionsOrAad === 'object' && Boolean(optionsOrAad?.reuseCachedKey);
  const providedSaltB64 =
    typeof optionsOrAad === 'object' ? optionsOrAad?.saltB64?.trim() : undefined;

  const saltB64 = providedSaltB64 || generateSyncSalt();
  const saltBytes = fromBase64Fast(saltB64);
  const iv = crypto.getRandomValues(new Uint8Array(12));

  let key: CryptoKey | null = reuseCachedKey
    ? getCachedSyncKey(saltB64, SYNC_PBKDF2_ITERATIONS)
    : null;

  if (!key) {
    const cleanPass = (passphrase || '').trim();
    if (!cleanPass) {
      throw new Error(
        'Sync passphrase is required for AES-256-GCM encryption.'
      );
    }
    const requestId = reuseCachedKey ? ++syncKeyDerivationCounter : undefined;
    key = await deriveAesGcmKey(cleanPass, saltBytes, SYNC_PBKDF2_ITERATIONS);
    if (reuseCachedKey) {
      cacheSyncKey(saltB64, key, SYNC_PBKDF2_ITERATIONS, requestId);
    }
  }

  const plaintextBytes = new TextEncoder().encode(plaintextJson);
  const aadBytes = new TextEncoder().encode(aad);
  const encryptedBuffer = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv.buffer as ArrayBuffer,
      additionalData: aadBytes.buffer as ArrayBuffer,
    },
    key,
    plaintextBytes
  );
  return {
    v: 2,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: SYNC_PBKDF2_ITERATIONS,
    salt: saltB64,
    iv: toBase64Fast(iv),
    aad,
    ciphertext: toBase64Fast(new Uint8Array(encryptedBuffer)),
  };
}

/**
 * Normalizes a backup/export password consistently across all encrypt/decrypt call sites
 * (trims leading/trailing whitespace and applies Unicode NFC normalization).
 */
export function normalizeBackupPassword(password?: string | null): string {
  if (typeof password !== 'string') return '';
  return password.trim().normalize('NFC');
}

/**
 * Encrypts a backup or locked-note payload with a fresh 16-byte salt and
 * 600,000 PBKDF2-SHA256 iterations (XChaCha20-Poly1305).
 */
export async function encryptBackupPayload(
  plaintextJson: string,
  password: string
): Promise<EncryptedEnvelope> {
  const normalized = normalizeBackupPassword(password);
  if (!normalized) {
    throw new Error('Enter your backup password to continue');
  }
  return encryptPayloadXChaCha(plaintextJson, normalized, 'jivanlekh:vault:v2');
}

async function decryptAesGcmWithKey(
  envelope: EncryptedEnvelope,
  key: CryptoKey
): Promise<string> {
  const iv = fromBase64Fast(envelope.iv);
  const ciphertext = fromBase64Fast(envelope.ciphertext);
  const decryptedBuffer = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: iv.buffer as ArrayBuffer,
      ...(envelope.aad
        ? {
            additionalData: new TextEncoder().encode(envelope.aad)
              .buffer as ArrayBuffer,
          }
        : {}),
    },
    key,
    ciphertext.buffer as ArrayBuffer
  );
  return new TextDecoder().decode(decryptedBuffer);
}

async function decryptBackupPayloadWithCandidate(
  envelope: EncryptedEnvelope,
  candidatePassword: string
): Promise<string> {
  if (envelope.alg === 'XCHACHA20-POLY1305') {
    return decryptPayloadXChaCha(envelope, candidatePassword);
  }
  const salt = fromBase64Fast(envelope.salt);
  const iterations =
    typeof envelope.iterations === 'number' &&
    Number.isFinite(envelope.iterations) &&
    envelope.iterations > 0
      ? Math.floor(envelope.iterations)
      : LEGACY_PBKDF2_ITERATIONS;
  const key = await deriveAesGcmKey(candidatePassword, salt, iterations);
  return decryptAesGcmWithKey(envelope, key);
}

/**
 * Decrypts a backup or locked-note envelope (XChaCha20-Poly1305 or AES-256-GCM).
 * Always honors `envelope.iterations`, falling back to legacy 100,000 for old files.
 * Tries the normalized password first; if that fails and the raw password differs,
 * retries with the raw untrimmed password so backups made before this change still open.
 */
export async function decryptBackupPayload(
  envelope: EncryptedEnvelope,
  password: string
): Promise<string> {
  const normalized = normalizeBackupPassword(password);
  if (normalized) {
    try {
      return await decryptBackupPayloadWithCandidate(envelope, normalized);
    } catch (normalizedErr) {
      if (password && password !== normalized) {
        return await decryptBackupPayloadWithCandidate(envelope, password);
      }
      throw normalizedErr;
    }
  }
  if (password) {
    return await decryptBackupPayloadWithCandidate(envelope, password);
  }
  throw new Error('Enter your backup password to continue');
}

// ============================================================================
// DOWNLOADED SYNC FILE VALIDATION
// ============================================================================

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function assertValidEntityArray(
  obj: Record<string, unknown>,
  field: string,
  required: boolean
): void {
  const val = obj[field];
  if (val === undefined) {
    if (required) {
      throw new Error(
        `Downloaded sync file is invalid: missing "${field}" list.`
      );
    }
    return;
  }
  if (!Array.isArray(val)) {
    throw new Error(
      `Downloaded sync file is invalid: "${field}" must be an array.`
    );
  }
  for (let i = 0; i < val.length; i++) {
    const item = val[i];
    if (!isPlainObject(item) || typeof item.id !== 'string' || !item.id) {
      throw new Error(
        `Downloaded sync file is invalid: "${field}" contains a corrupted entry at index ${i}.`
      );
    }
  }
}

/**
 * Strictly validates a downloaded workspace JSON object before any merge occurs.
 * Throws a clear user-facing error if the file is malformed or created by a newer app version.
 */
export function validateDownloadedWorkspaceData(
  raw: unknown
): JivanlekhWorkspaceData {
  if (!isPlainObject(raw)) {
    throw new Error(
      'Downloaded sync file is invalid: root content must be a JSON object.'
    );
  }

  if (raw.schemaVersion !== undefined) {
    if (
      typeof raw.schemaVersion !== 'number' ||
      !Number.isFinite(raw.schemaVersion) ||
      raw.schemaVersion < 1
    ) {
      throw new Error(
        'Downloaded sync file is invalid: schemaVersion is corrupted.'
      );
    }
    if (raw.schemaVersion > MAX_SUPPORTED_SYNC_SCHEMA_VERSION) {
      throw new Error(
        `This sync file was created by a newer version of JivanLekh (schema v${raw.schemaVersion}). Please update the app.`
      );
    }
  }

  assertValidEntityArray(raw, 'notes', true);
  assertValidEntityArray(raw, 'notebooks', true);
  assertValidEntityArray(raw, 'tags', true);
  assertValidEntityArray(raw, 'workspaces', false);
  assertValidEntityArray(raw, 'shortcuts', false);
  assertValidEntityArray(raw, 'attachments', false);
  assertValidEntityArray(raw, 'reminders', false);
  assertValidEntityArray(raw, 'conflicts', false);

  if (!isPlainObject(raw.settings)) {
    throw new Error(
      'Downloaded sync file is invalid: "settings" must be an object.'
    );
  }

  const candidate = raw as unknown as JivanlekhWorkspaceData;
  return {
    ...candidate,
    workspaces: Array.isArray(candidate.workspaces) ? candidate.workspaces : [],
    shortcuts: Array.isArray(candidate.shortcuts) ? candidate.shortcuts : [],
    attachments: Array.isArray(candidate.attachments)
      ? candidate.attachments
      : [],
    reminders: Array.isArray(candidate.reminders) ? candidate.reminders : [],
    conflicts: Array.isArray(candidate.conflicts) ? candidate.conflicts : [],
    settings: stripDeviceOnlySettings(candidate.settings),
  };
}

// ============================================================================
// SYNC SERIALIZE & DESERIALIZE
// ============================================================================

/**
 * Serializes workspace data for multi-drive sync:
 * - Strips transient unreadable note UI flags and all device-only settings
 *   (appLockPin, appLockPinHash, appLockEnabled, etc.)
 * - When encryption is enabled, reuses the session's cached non-extractable
 *   AES-256-GCM key for `syncSalt` and generates only a fresh 12-byte IV.
 */
export async function serializeWorkspaceForSync(
  data: JivanlekhWorkspaceData,
  options?: {
    syncPassphrase?: string;
    syncSalt?: string | null;
    encryptionEnabled?: boolean;
  }
): Promise<SyncSerializeResult> {
  const sanitizedData: JivanlekhWorkspaceData = {
    ...data,
    notes: data.notes.map((n) => stripUnreadableNoteFields(n)),
    settings: stripDeviceOnlySettings(data.settings),
  };
  const plaintextJson = JSON.stringify(sanitizedData);

  const cleanPass = (options?.syncPassphrase || '').trim();
  const shouldEncrypt =
    options?.encryptionEnabled !== undefined
      ? options.encryptionEnabled
      : Boolean(cleanPass);

  if (!shouldEncrypt) {
    return { serialized: plaintextJson };
  }

  const saltToUse = options?.syncSalt?.trim() || generateSyncSalt();
  const envelope = await encryptPayloadAesGcm(plaintextJson, cleanPass, {
    aad: 'jivanlekh:sync:v1',
    saltB64: saltToUse,
    reuseCachedKey: true,
  });

  const bundle: EncryptedSyncBundle = {
    format: JIVANLEKH_E2EE_SYNC_FORMAT,
    version: 1,
    algorithm: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    syncSalt: saltToUse,
    updatedAt: new Date().toISOString(),
    envelope,
  };
  return {
    serialized: JSON.stringify(bundle),
    syncSaltUsed: saltToUse,
  };
}

/**
 * Parses, decrypts (if encrypted), and strictly validates a downloaded sync payload.
 * - Throws on invalid/corrupt JSON or invalid schema (never silently returns null)
 * - Adopts `syncSalt` from the remote bundle header (or legacy `envelope.salt`)
 * - Reuses the session's cached non-extractable CryptoKey when salt + iterations match,
 *   or derives once using `envelope.iterations` (defaulting to legacy 100,000) and caches
 *   only after decryption succeeds.
 */
export async function deserializeWorkspaceFromSync(
  rawText: string,
  syncPassphrase?: string
): Promise<SyncDeserializeResult | null> {
  if (!rawText || !rawText.trim()) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(
      'Downloaded sync file is corrupted (not valid JSON). Local data was kept unchanged.'
    );
  }

  if (!isPlainObject(parsed)) {
    throw new Error(
      'Downloaded sync file is invalid (expected a JSON object). Local data was kept unchanged.'
    );
  }

  const maybeBundle = parsed as Partial<EncryptedSyncBundle>;
  if (
    typeof maybeBundle.format === 'string' &&
    maybeBundle.format.startsWith('jivanlekh-e2ee-sync-')
  ) {
    if (
      maybeBundle.format !== JIVANLEKH_E2EE_SYNC_FORMAT ||
      (typeof maybeBundle.version === 'number' && maybeBundle.version > 1)
    ) {
      throw new Error(
        'This encrypted sync file requires a newer version of JivanLekh. Please update the app.'
      );
    }

    const envelope = maybeBundle.envelope;
    if (
      !isPlainObject(envelope) ||
      typeof envelope.salt !== 'string' ||
      typeof envelope.iv !== 'string' ||
      typeof envelope.ciphertext !== 'string'
    ) {
      throw new Error(
        'Downloaded encrypted sync file is damaged (missing encryption envelope). Local data was kept unchanged.'
      );
    }

    const remoteSalt =
      (typeof maybeBundle.syncSalt === 'string' && maybeBundle.syncSalt.trim()) ||
      envelope.salt.trim();
    if (!remoteSalt) {
      throw new Error(
        'Downloaded encrypted sync file is missing its salt. Local data was kept unchanged.'
      );
    }

    const envelopeIterations =
      typeof envelope.iterations === 'number' &&
      Number.isFinite(envelope.iterations) &&
      envelope.iterations > 0
        ? Math.floor(envelope.iterations)
        : LEGACY_PBKDF2_ITERATIONS;

    const cleanPass = (syncPassphrase || '').trim();
    let decryptedJson: string;

    if (envelope.alg === 'XCHACHA20-POLY1305') {
      if (!cleanPass) {
        clearSyncKeyCache();
        throw new SyncDecryptError();
      }
      try {
        decryptedJson = await decryptPayloadXChaCha(envelope, cleanPass);
      } catch {
        clearSyncKeyCache();
        throw new SyncDecryptError();
      }
    } else {
      const cachedKey = getCachedSyncKey(remoteSalt, envelopeIterations);
      if (cachedKey) {
        try {
          decryptedJson = await decryptAesGcmWithKey(envelope, cachedKey);
        } catch {
          clearSyncKeyCache();
          if (!cleanPass) {
            throw new SyncDecryptError();
          }
          try {
            const requestId = ++syncKeyDerivationCounter;
            const freshKey = await deriveAesGcmKey(
              cleanPass,
              fromBase64Fast(remoteSalt),
              envelopeIterations
            );
            decryptedJson = await decryptAesGcmWithKey(envelope, freshKey);
            cacheSyncKey(remoteSalt, freshKey, envelopeIterations, requestId);
          } catch {
            clearSyncKeyCache();
            throw new SyncDecryptError();
          }
        }
      } else {
        if (!cleanPass) {
          clearSyncKeyCache();
          throw new SyncDecryptError();
        }
        try {
          const requestId = ++syncKeyDerivationCounter;
          const derivedKey = await deriveAesGcmKey(
            cleanPass,
            fromBase64Fast(remoteSalt),
            envelopeIterations
          );
          decryptedJson = await decryptAesGcmWithKey(envelope, derivedKey);
          // Cache non-extractable CryptoKey keyed by salt ONLY after decryption succeeds
          cacheSyncKey(remoteSalt, derivedKey, envelopeIterations, requestId);
        } catch {
          clearSyncKeyCache();
          throw new SyncDecryptError();
        }
      }
    }

    let decryptedObj: unknown;
    try {
      decryptedObj = JSON.parse(decryptedJson);
    } catch {
      throw new Error(
        'Decrypted sync file is not valid JSON. Local data was kept unchanged.'
      );
    }

    return {
      workspace: validateDownloadedWorkspaceData(decryptedObj),
      adoptedSyncSalt: remoteSalt,
    };
  }

  return {
    workspace: validateDownloadedWorkspaceData(parsed),
  };
}

export function formatBackupFilename(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const min = pad(date.getMinutes());
  return `Jivanlekh-backup-${yyyy}-${mm}-${dd}-${hh}${min}.json`;
}
