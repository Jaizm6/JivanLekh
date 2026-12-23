/**
 * Worker offload for large encryption/decryption operations (PART 2B).
 * Uses Web Crypto API (AES-256-GCM) inside a dedicated Worker when available
 * for payloads >= CRYPTO_WORKER_THRESHOLD_BYTES (32 KB), keeping the exact same
 * wire format and falling back seamlessly on main thread when Workers are absent.
 */

export const CRYPTO_WORKER_THRESHOLD_BYTES = 32 * 1024;

export interface WorkerAesGcmPayload {
  iv: Uint8Array;
  ciphertext: Uint8Array;
}

const CRYPTO_WORKER_SOURCE = `
self.onmessage = async function(ev) {
  var msg = ev.data || {};
  try {
    var key = await crypto.subtle.importKey(
      'raw',
      msg.rawKey,
      { name: 'AES-GCM' },
      false,
      [msg.op]
    );
    if (msg.op === 'encrypt') {
      var iv = msg.iv ? new Uint8Array(msg.iv) : crypto.getRandomValues(new Uint8Array(12));
      var buf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, msg.data);
      self.postMessage({ id: msg.id, ok: true, iv: iv.buffer, result: buf }, [iv.buffer, buf]);
    } else if (msg.op === 'decrypt') {
      var plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: new Uint8Array(msg.iv) },
        key,
        msg.data
      );
      self.postMessage({ id: msg.id, ok: true, result: plain }, [plain]);
    } else {
      self.postMessage({ id: msg.id, ok: false, error: 'Unsupported crypto op' });
    }
  } catch (err) {
    self.postMessage({ id: msg.id, ok: false, error: String(err && err.message || err) });
  }
};
`;

let cryptoWorker: Worker | null = null;
let cryptoWorkerUrl: string | null = null;
let nextCryptoReqId = 1;
const cryptoPending = new Map<
  number,
  { resolve: (v: { result: ArrayBuffer; iv?: ArrayBuffer }) => void; reject: (e: Error) => void }
>();

function getCryptoWorker(): Worker | null {
  if (cryptoWorker) return cryptoWorker;
  if (
    typeof Worker === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function' ||
    typeof crypto === 'undefined' ||
    !crypto.subtle
  ) {
    return null;
  }
  try {
    const blob = new Blob([CRYPTO_WORKER_SOURCE], { type: 'application/javascript' });
    cryptoWorkerUrl = URL.createObjectURL(blob);
    cryptoWorker = new Worker(cryptoWorkerUrl);
    cryptoWorker.onmessage = (
      ev: MessageEvent<{ id: number; ok: boolean; result?: ArrayBuffer; iv?: ArrayBuffer; error?: string }>
    ) => {
      const msg = ev.data;
      const entry = cryptoPending.get(msg.id);
      if (!entry) return;
      cryptoPending.delete(msg.id);
      if (msg.ok && msg.result) {
        entry.resolve({ result: msg.result, iv: msg.iv });
      } else {
        entry.reject(new Error(msg.error || 'Crypto worker failed'));
      }
    };
    cryptoWorker.onerror = () => {
      disposeCryptoWorker();
    };
    return cryptoWorker;
  } catch {
    return null;
  }
}

export function disposeCryptoWorker(): void {
  if (cryptoWorker) {
    try {
      cryptoWorker.terminate();
    } catch {
      // Ignore terminate errors
    }
    cryptoWorker = null;
  }
  if (cryptoWorkerUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    try {
      URL.revokeObjectURL(cryptoWorkerUrl);
    } catch {
      // Ignore revoke errors
    }
    cryptoWorkerUrl = null;
  }
  for (const [, p] of cryptoPending) {
    p.reject(new Error('Crypto worker disposed'));
  }
  cryptoPending.clear();
}

export async function encryptAesGcmOffThread(
  rawKey: Uint8Array,
  plaintext: Uint8Array,
  ivOverride?: Uint8Array
): Promise<WorkerAesGcmPayload> {
  const keyCopy = rawKey.slice().buffer;
  const dataCopy = plaintext.slice().buffer;
  const ivCopy = ivOverride ? ivOverride.slice().buffer : undefined;

  const w =
    plaintext.byteLength >= CRYPTO_WORKER_THRESHOLD_BYTES
      ? getCryptoWorker()
      : null;

  if (w) {
    const id = nextCryptoReqId++;
    return new Promise<WorkerAesGcmPayload>((resolve, reject) => {
      cryptoPending.set(id, {
        resolve: ({ result, iv }) =>
          resolve({
            iv: new Uint8Array(iv || new ArrayBuffer(0)),
            ciphertext: new Uint8Array(result),
          }),
        reject,
      });
      const transfer: Transferable[] = [keyCopy, dataCopy];
      if (ivCopy) transfer.push(ivCopy);
      w.postMessage({ id, op: 'encrypt', rawKey: keyCopy, data: dataCopy, iv: ivCopy }, transfer);
    });
  }

  const key = await crypto.subtle.importKey('raw', keyCopy, { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = ivOverride ? ivOverride.slice() : crypto.getRandomValues(new Uint8Array(12));
  const buf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, dataCopy);
  return { iv, ciphertext: new Uint8Array(buf) };
}

export async function decryptAesGcmOffThread(
  rawKey: Uint8Array,
  iv: Uint8Array,
  ciphertext: Uint8Array
): Promise<Uint8Array> {
  const keyCopy = rawKey.slice().buffer;
  const ivCopy = iv.slice().buffer;
  const dataCopy = ciphertext.slice().buffer;

  const w =
    ciphertext.byteLength >= CRYPTO_WORKER_THRESHOLD_BYTES
      ? getCryptoWorker()
      : null;

  if (w) {
    const id = nextCryptoReqId++;
    return new Promise<Uint8Array>((resolve, reject) => {
      cryptoPending.set(id, {
        resolve: ({ result }) => resolve(new Uint8Array(result)),
        reject,
      });
      w.postMessage(
        { id, op: 'decrypt', rawKey: keyCopy, iv: ivCopy, data: dataCopy },
        [keyCopy, ivCopy, dataCopy]
      );
    });
  }

  const key = await crypto.subtle.importKey('raw', keyCopy, { name: 'AES-GCM' }, false, ['decrypt']);
  const buf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ivCopy }, key, dataCopy);
  return new Uint8Array(buf);
}
