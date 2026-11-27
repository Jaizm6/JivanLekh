import { useCallback, useEffect, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import type {
  JivanlekhCloudMeta,
  LocalProReceipt,
  OwnerGatewayConfig,
} from '../types/jivanlekh';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';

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

function writeCloudMeta(meta: JivanlekhCloudMeta): void {
  localStorage.setItem(CLOUD_META_KEY, JSON.stringify(meta));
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

  const syncEntitlementToFirestore = useCallback(
    async (nextMeta: JivanlekhCloudMeta) => {
      const user = auth.currentUser;
      if (!user) return;
      const path = `users/${user.uid}`;
      const ref = doc(db, 'users', user.uid);
      const activePlan = nextMeta.localProReceipt
        ? nextMeta.localProReceipt.plan
        : nextMeta.trialExplicitlyActivated
          ? 'trial'
          : 'free';
      try {
        const snap = await getDoc(ref);
        await setDoc(ref, {
          ownerId: user.uid,
          email: user.email ?? '',
          displayName: user.displayName ?? 'Jivanlekh User',
          trialExplicitlyActivated: nextMeta.trialExplicitlyActivated,
          ...(nextMeta.trialStartedAt
            ? { trialStartedAt: nextMeta.trialStartedAt }
            : {}),
          ...(nextMeta.trialExpiresAt
            ? { trialExpiresAt: nextMeta.trialExpiresAt }
            : {}),
          proPlan: activePlan,
          ...(nextMeta.localProReceipt?.expiresAt
            ? { proExpiresAt: nextMeta.localProReceipt.expiresAt }
            : {}),
          paymentMethod: nextMeta.localProReceipt?.method ?? 'none',
          ...(nextMeta.localProReceipt?.referenceId
            ? { paymentRef: nextMeta.localProReceipt.referenceId }
            : {}),
          createdAt: snap.exists()
            ? snap.data().createdAt
            : serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    []
  );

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
    if (auth.currentUser) {
      await syncEntitlementToFirestore(next);
    }
  }, [meta, persistMeta, syncEntitlementToFirestore]);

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
      if (auth.currentUser) {
        await syncEntitlementToFirestore(next);
      }
      return fullReceipt;
    },
    [meta, persistMeta, syncEntitlementToFirestore]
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

  return {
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
  };
}
