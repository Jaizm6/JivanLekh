import type {
  EncryptedVaultEnvelope,
  JivanlekhWorkspaceData,
} from '../types/jivanlekh';
import {
  decryptPayloadXChaCha,
  encryptPayloadXChaCha,
  fromBase64Fast,
  stripUnreadableNoteFields,
  toBase64Fast,
} from './cryptoXChaCha';

const PBKDF2_ITERATIONS = 100_000;
export const JIVANLEKH_E2EE_SYNC_FORMAT = 'jivanlekh-e2ee-sync-v1';

export interface EncryptedSyncBundle {
  format: typeof JIVANLEKH_E2EE_SYNC_FORMAT;
  version: 1;
  algorithm: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  updatedAt: string;
  envelope: EncryptedVaultEnvelope;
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
  iterations = PBKDF2_ITERATIONS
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
    false,
    ['encrypt', 'decrypt']
  );
}

export type EncryptedEnvelope = EncryptedVaultEnvelope;

/**
 * Encrypts a UTF-8 JSON payload locally using Web Crypto PBKDF2-SHA256 + AES-256-GCM.
 */
export async function encryptPayloadAesGcm(
  plaintextJson: string,
  passphrase: string,
  aad = 'jivanlekh:sync:v1'
): Promise<EncryptedEnvelope> {
  const cleanPass = passphrase.trim();
  if (!cleanPass) {
    throw new Error('Sync passphrase is required for AES-256-GCM encryption.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesGcmKey(cleanPass, salt, PBKDF2_ITERATIONS);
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
    iterations: PBKDF2_ITERATIONS,
    salt: toBase64Fast(salt),
    iv: toBase64Fast(iv),
    aad,
    ciphertext: toBase64Fast(new Uint8Array(encryptedBuffer)),
  };
}

export async function encryptBackupPayload(
  plaintextJson: string,
  password: string
): Promise<EncryptedEnvelope> {
  return encryptPayloadXChaCha(plaintextJson, password, 'jivanlekh:vault:v2');
}

export async function decryptBackupPayload(
  envelope: EncryptedEnvelope,
  password: string
): Promise<string> {
  if (envelope.alg === 'XCHACHA20-POLY1305') {
    return decryptPayloadXChaCha(envelope, password);
  }
  const salt = fromBase64Fast(envelope.salt);
  const iv = fromBase64Fast(envelope.iv);
  const ciphertext = fromBase64Fast(envelope.ciphertext);
  const key = await deriveAesGcmKey(
    password,
    salt,
    envelope.iterations ?? PBKDF2_ITERATIONS
  );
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

/**
 * Serializes workspace data for multi-drive sync, encrypting client-side with
 * PBKDF2-SHA256 + AES-256-GCM when a sync passphrase is provided.
 */
export async function serializeWorkspaceForSync(
  data: JivanlekhWorkspaceData,
  syncPassphrase?: string
): Promise<string> {
  const cleanPass = (syncPassphrase || '').trim();
  const sanitizedData: JivanlekhWorkspaceData = {
    ...data,
    notes: data.notes.map((n) => stripUnreadableNoteFields(n)),
  };
  const plaintextJson = JSON.stringify(sanitizedData);
  if (!cleanPass) {
    return plaintextJson;
  }
  const envelope = await encryptPayloadAesGcm(
    plaintextJson,
    cleanPass,
    'jivanlekh:sync:v1'
  );
  const bundle: EncryptedSyncBundle = {
    format: JIVANLEKH_E2EE_SYNC_FORMAT,
    version: 1,
    algorithm: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    updatedAt: new Date().toISOString(),
    envelope,
  };
  return JSON.stringify(bundle);
}

/**
 * Parses and decrypts (if encrypted) a downloaded multi-drive sync payload.
 * Supports both plaintext workspace JSON and AES-256-GCM encrypted bundles.
 */
export async function deserializeWorkspaceFromSync(
  rawText: string,
  syncPassphrase?: string
): Promise<JivanlekhWorkspaceData | null> {
  if (!rawText || !rawText.trim()) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;

  const maybeBundle = parsed as Partial<EncryptedSyncBundle>;
  if (
    maybeBundle.format === JIVANLEKH_E2EE_SYNC_FORMAT &&
    maybeBundle.envelope
  ) {
    const cleanPass = (syncPassphrase || '').trim();
    if (!cleanPass) {
      throw new Error(
        'Synced drive data is AES-256 encrypted. Enter your Sync Passphrase in Sync Rules.'
      );
    }
    let decryptedJson: string;
    try {
      decryptedJson = await decryptBackupPayload(
        maybeBundle.envelope,
        cleanPass
      );
    } catch {
      throw new Error(
        'Unable to decrypt remote sync data — check your Sync Passphrase in Sync Rules.'
      );
    }
    return JSON.parse(decryptedJson) as JivanlekhWorkspaceData;
  }

  return parsed as JivanlekhWorkspaceData;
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
