import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  JivanlekhCloudMeta,
  LocalProReceipt,
  OwnerGatewayConfig,
} from '../types/jivanlekh';
import {
  clearStorageFailure,
  isQuotaExceededError,
  reportStorageFailure,
  type StorageWriteResult,
  writeLocalStorageVerified,
} from '../lib/storageErrors';

const CLOUD_META_KEY = 'jivanlekh_cloud_meta_v1';

const DEFAULT_OWNER_GATEWAY: OwnerGatewayConfig = {
  merchantUpiId: 'jivanlekh@upi',
  merchantName: 'Jivanlekh Notes',
  razorpayUrl: 'https://rzp.io/l/jivanlekh-pro',
  stripeUrl: 'https://buy.stripe.com/jivanlekh-pro',
  lemonSqueezyUrl: 'https://jivanlekh.lemonsqueezy.com/checkout',
};

const DEFAULT_CLOUD_META: JivanlekhCloudMeta = {
  cloudOptInConnected: false,
  trialExplicitlyActivated: false,
  trialStartedAt: null,
  trialExpiresAt: null,
  localProReceipt: null,
  ownerGateway: DEFAULT_OWNER_GATEWAY,
};

function readCloudMeta(): JivanlekhCloudMeta {
  try {
    const raw = localStorage.getItem(CLOUD_META_KEY);
    if (!raw) return DEFAULT_CLOUD_META;
    const parsed = JSON.parse(raw) as Partial<JivanlekhCloudMeta>;
    return {
      ...DEFAULT_CLOUD_META,
      ...parsed,
      ownerGateway: {
        ...DEFAULT_OWNER_GATEWAY,
        ...(parsed.ownerGateway || {}),
      },
    };
  } catch {
    return DEFAULT_CLOUD_META;
  }
}

export function writeCloudMeta(meta: JivanlekhCloudMeta): StorageWriteResult {
  try {
    const res = writeLocalStorageVerified(CLOUD_META_KEY, JSON.stringify(meta));
    if (!res.ok) {
      reportStorageFailure(
        'Subscription metadata',
        res.error || 'Failed to save subscription metadata.',
        { quotaExceeded: res.quotaExceeded }
      );
    } else {
      clearStorageFailure('Subscription metadata');
    }
    return res;
  } catch (err) {
    const quotaExceeded = isQuotaExceededError(err);
    const message =
      err instanceof Error
        ? err.message
        : 'Failed to save subscription metadata.';
    reportStorageFailure('Subscription metadata', message, { quotaExceeded });
    return {
      ok: false,
      quotaExceeded,
      error: message,
      bytesWritten: 0,
    };
  }
}

export function generateLicenseKey(plan: 'monthly' | 'yearly'): string {
  const prefix = plan === 'yearly' ? 'JLEKH-YR' : 'JLEKH-MO';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const block = () =>
    Array.from({ length: 4 }, () =>
      chars.charAt(Math.floor(Math.random() * chars.length))
    ).join('');
  const b1 = block();
  const sum = (b1.charCodeAt(0) + b1.charCodeAt(1) + b1.charCodeAt(2) + b1.charCodeAt(3)) % chars.length;
  const b2 = block().slice(0, 3) + chars.charAt(sum);
  return `${prefix}-${b1}-${b2}`;
}

export function verifyLicenseKey(
  rawKey: string
): { valid: boolean; plan?: 'monthly' | 'yearly'; error?: string } {
  const key = rawKey.trim().toUpperCase();
  const match = /^JLEKH-(YR|MO)-([A-Z2-9]{4})-([A-Z2-9]{4})$/.exec(key);
  if (!match) {
    return {
      valid: false,
      error: 'Expected format: JLEKH-YR-XXXX-XXXX or JLEKH-MO-XXXX-XXXX',
    };
  }
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b1 = match[2];
  const b2 = match[3];
  const expectedChecksumChar = chars.charAt(
    (b1.charCodeAt(0) + b1.charCodeAt(1) + b1.charCodeAt(2) + b1.charCodeAt(3)) %
      chars.length
  );
  if (b2[3] !== expectedChecksumChar) {
    return {
      valid: false,
      error: 'Invalid license checksum. Generate a key in Owner Gateway Setup.',
    };
  }
  return {
    valid: true,
    plan: match[1] === 'YR' ? 'yearly' : 'monthly',
  };
}

export function useSubscription() {
  const [meta, setMeta] = useState<JivanlekhCloudMeta>(() => readCloudMeta());

  const persistMeta = useCallback((next: JivanlekhCloudMeta) => {
    setMeta(next);
    writeCloudMeta(next);
  }, []);

  useEffect(() => {
    writeCloudMeta(meta);
  }, [meta]);

  // Explicit opt-in sign-in: ALWAYS starts on Free Plan, NEVER auto-starts 14-day trial.
  const markCloudSignedIn = useCallback(() => {
    setMeta((prev) => {
      const next: JivanlekhCloudMeta = {
        ...prev,
        cloudOptInConnected: true,
      };
      writeCloudMeta(next);
      return next;
    });
  }, []);

  const markCloudSignedOut = useCallback(() => {
    setMeta((prev) => {
      const next: JivanlekhCloudMeta = {
        ...prev,
        cloudOptInConnected: false,
      };
      writeCloudMeta(next);
      return next;
    });
  }, []);

  // Trial only starts when the user explicitly clicks "Start / Activate 14-Day Free Trial".
  const activateTrial = useCallback(async () => {
    const now = new Date();
    const expires = new Date(now.getTime() + 14 * 86400_000);
    const next: JivanlekhCloudMeta = {
      ...meta,
      trialExplicitlyActivated: true,
      trialStartedAt: now.toISOString(),
      trialExpiresAt: expires.toISOString(),
    };
    persistMeta(next);
  }, [meta, persistMeta]);

  const activatePaymentReceipt = useCallback(
    async (receipt: Omit<LocalProReceipt, 'activatedAt' | 'expiresAt'>) => {
      const now = new Date();
      const durationDays = receipt.plan === 'yearly' ? 365 : 30;
      const expires = new Date(now.getTime() + durationDays * 86400_000);
      const fullReceipt: LocalProReceipt = {
        ...receipt,
        activatedAt: now.toISOString(),
        expiresAt: expires.toISOString(),
      };
      const next: JivanlekhCloudMeta = {
        ...meta,
        localProReceipt: fullReceipt,
      };
      persistMeta(next);
      return fullReceipt;
    },
    [meta, persistMeta]
  );

  const updateOwnerGateway = useCallback(
    (gateway: OwnerGatewayConfig) => {
      const next: JivanlekhCloudMeta = {
        ...meta,
        ownerGateway: gateway,
      };
      persistMeta(next);
    },
    [meta, persistMeta]
  );

  const isTrialActive =
    meta.trialExplicitlyActivated &&
    !!meta.trialExpiresAt &&
    Date.parse(meta.trialExpiresAt) > Date.now();

  const isProPaidActive =
    !!meta.localProReceipt &&
    Date.parse(meta.localProReceipt.expiresAt) > Date.now();

  const planTier: 'free' | 'trial' | 'pro' = isProPaidActive
    ? 'pro'
    : isTrialActive
      ? 'trial'
      : 'free';

  const planLabel = isProPaidActive
    ? meta.localProReceipt?.plan === 'yearly'
      ? 'Pro Yearly (₹499/yr)'
      : 'Pro Monthly (₹99/mo)'
    : isTrialActive
      ? '14-Day Free Trial'
      : 'Free Plan';

  return useMemo(
    () => ({
      meta,
      planTier,
      planLabel,
      isTrialActive,
      isProPaidActive,
      markCloudSignedIn,
      markCloudSignedOut,
      activateTrial,
      activatePaymentReceipt,
      updateOwnerGateway,
    }),
    [
      meta,
      planTier,
      planLabel,
      isTrialActive,
      isProPaidActive,
      markCloudSignedIn,
      markCloudSignedOut,
      activateTrial,
      activatePaymentReceipt,
      updateOwnerGateway,
    ]
  );
}
