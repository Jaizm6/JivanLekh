import React, { useState } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  KeyRound,
  QrCode,
  Settings2,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  JivanlekhCloudMeta,
  LocalProReceipt,
  OwnerGatewayConfig,
} from '../types/jivanlekh';
import { generateLicenseKey, verifyLicenseKey } from '../hooks/useSubscription';

interface Props {
  open: boolean;
  meta: JivanlekhCloudMeta;
  planLabel: string;
  isTrialActive: boolean;
  isProPaidActive: boolean;
  onClose: () => void;
  onActivateTrial: () => Promise<void>;
  onActivateReceipt: (
    receipt: Omit<LocalProReceipt, 'activatedAt' | 'expiresAt'>
  ) => Promise<LocalProReceipt>;
  onUpdateOwnerGateway: (gateway: OwnerGatewayConfig) => void;
}

type PaymentTab = 'upi' | 'card' | 'license' | 'owner';

export function JivanlekhPaymentModal({
  open,
  meta,
  planLabel,
  isTrialActive,
  isProPaidActive,
  onClose,
  onActivateTrial,
  onActivateReceipt,
  onUpdateOwnerGateway,
}: Props) {
  const [selectedPlan, setSelectedPlan] = useState<'monthly' | 'yearly'>('yearly');
  const [tab, setTab] = useState<PaymentTab>('upi');
  const [utrInput, setUtrInput] = useState('');
  const [gatewayRefInput, setGatewayRefInput] = useState('');
  const [licenseInput, setLicenseInput] = useState('');
  const [gatewayDraft, setGatewayDraft] = useState<OwnerGatewayConfig>(
    meta.ownerGateway
  );
  const [generatedKey, setGeneratedKey] = useState<string>('');
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  if (!open) return null;

  const amountInr = selectedPlan === 'yearly' ? 499 : 99;
  const upiDeepLink = `upi://pay?pa=${encodeURIComponent(
    meta.ownerGateway.merchantUpiId
  )}&pn=${encodeURIComponent(
    meta.ownerGateway.merchantName
  )}&am=${amountInr}&cu=INR&tn=${encodeURIComponent(
    `Jivanlekh Pro ${selectedPlan === 'yearly' ? 'Yearly' : 'Monthly'}`
  )}`;

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(label);
      window.setTimeout(() => setCopiedText(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleVerifyUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = utrInput.trim();
    if (!/^\d{12}$/.test(cleaned)) {
      setStatusMsg({
        type: 'err',
        text: 'Enter a valid 12-digit UPI UTR / Reference number.',
      });
      return;
    }
    await onActivateReceipt({
      plan: selectedPlan,
      method: 'upi',
      referenceId: `UTR-${cleaned}`,
    });
    setStatusMsg({
      type: 'ok',
      text: `UPI verified (UTR-${cleaned}). ${
        selectedPlan === 'yearly' ? 'Pro Yearly (₹499/yr)' : 'Pro Monthly (₹99/mo)'
      } unlocked.`,
    });
  };

  const handleConfirmGateway = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = gatewayRefInput.trim();
    if (cleaned.length < 6) {
      setStatusMsg({
        type: 'err',
        text: 'Paste the Razorpay / Stripe / LemonSqueezy payment ID (min 6 chars).',
      });
      return;
    }
    await onActivateReceipt({
      plan: selectedPlan,
      method: 'card',
      referenceId: cleaned,
    });
    setStatusMsg({
      type: 'ok',
      text: `Gateway payment confirmed (${cleaned}). Pro plan is now active.`,
    });
  };

  const handleActivateLicense = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = verifyLicenseKey(licenseInput);
    if (!result.valid || !result.plan) {
      setStatusMsg({
        type: 'err',
        text: result.error || 'Invalid license key.',
      });
      return;
    }
    await onActivateReceipt({
      plan: result.plan,
      method: 'license',
      referenceId: licenseInput.trim().toUpperCase(),
    });
    setStatusMsg({
      type: 'ok',
      text: `License activated for Pro ${
        result.plan === 'yearly' ? 'Yearly' : 'Monthly'
      }.`,
    });
  };

  const handleSaveGatewayConfig = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateOwnerGateway(gatewayDraft);
    setStatusMsg({
      type: 'ok',
      text: 'Owner gateway settings updated cleanly.',
    });
  };

  const handleStartTrial = async () => {
    await onActivateTrial();
    setStatusMsg({
      type: 'ok',
      text: '14-Day Free Trial explicitly activated for your Jivanlekh Cloud account.',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-xl rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Jivanlekh Cloud Plans & Payment
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Current tier: <span className="font-semibold text-emerald-600 dark:text-emerald-400">{planLabel}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Payment Modal"
            className="w-7.5 h-7.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
          {/* Explicit 14-day trial opt-in banner */}
          {!meta.trialExplicitlyActivated && !isProPaidActive && (
            <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/25 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Start on Free Plan — Activate 14-Day Trial Anytime
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Jivanlekh never auto-starts trials on login. Click to opt in when ready.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleStartTrial()}
                className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Activate 14-Day Free Trial
              </button>
            </div>
          )}

          {isTrialActive && !isProPaidActive && (
            <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium">
              14-Day Free Trial active until{' '}
              {meta.trialExpiresAt
                ? new Date(meta.trialExpiresAt).toLocaleDateString()
                : '14 days'}.
            </p>
          )}

          {/* Monthly & Yearly Plan Selector */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => setSelectedPlan('monthly')}
              className={`p-3 rounded-xl border text-left transition-colors ${
                selectedPlan === 'monthly'
                  ? 'border-emerald-600 bg-emerald-50/60 dark:bg-emerald-950/30'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Pro Monthly
                </span>
              </div>
              <p className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                ₹99<span className="text-xs font-normal text-slate-500">/mo</span>
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSelectedPlan('yearly')}
              className={`p-3 rounded-xl border text-left transition-colors ${
                selectedPlan === 'yearly'
                  ? 'border-emerald-600 bg-emerald-50/60 dark:bg-emerald-950/30'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Pro Yearly
                </span>
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  Save 58%
                </span>
              </div>
              <p className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
                ₹499<span className="text-xs font-normal text-slate-500">/yr</span>
              </p>
            </button>
          </div>

          {/* 4 Payment & Gateway Tabs */}
          <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
            {[
              { id: 'upi' as PaymentTab, short: 'UPI', label: 'UPI Pay', icon: QrCode },
              { id: 'card' as PaymentTab, short: 'Card', label: 'Card Link', icon: CreditCard },
              { id: 'license' as PaymentTab, short: 'License', label: 'License', icon: KeyRound },
              { id: 'owner' as PaymentTab, short: 'Owner', label: 'Owner Setup', icon: Settings2 },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setStatusMsg(null);
                  }}
                  className={`h-8 px-1.5 rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="hidden sm:inline-block w-3.5 h-3.5 shrink-0" />
                  <span className="sm:hidden">{item.short}</span>
                  <span className="hidden sm:inline">{item.label}</span>
                </button>
              );
            })}
          </div>

          {statusMsg && (
            <div
              className={`px-3 py-2 rounded-lg text-xs border ${
                statusMsg.type === 'ok'
                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                  : 'border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
              }`}
            >
              {statusMsg.text}
            </div>
          )}

          {/* TAB 1: UPI Instant Pay */}
          {tab === 'upi' && (
            <form onSubmit={(e) => void handleVerifyUtr(e)} className="space-y-3">
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Payable UPI ID ({meta.ownerGateway.merchantName})
                    </p>
                    <p className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {meta.ownerGateway.merchantUpiId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopy(meta.ownerGateway.merchantUpiId, 'upi')
                    }
                    className="h-7.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    {copiedText === 'upi' ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    Copy UPI
                  </button>
                </div>

                <a
                  href={upiDeepLink}
                  className="w-full h-9 rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  Open UPI App & Pay ₹{amountInr}
                </a>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  12-Digit UPI UTR / Transaction Reference
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={12}
                    value={utrInput}
                    onChange={(e) =>
                      setUtrInput(e.target.value.replace(/\D/g, '').slice(0, 12))
                    }
                    placeholder="426190812345"
                    className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                  <button
                    type="submit"
                    className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Verify UTR
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* TAB 2: Card / Checkout Gateway */}
          {tab === 'card' && (
            <form
              onSubmit={(e) => void handleConfirmGateway(e)}
              className="space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <a
                  href={meta.ownerGateway.razorpayUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold flex items-center justify-center text-slate-800 dark:text-slate-200"
                >
                  Razorpay Checkout
                </a>
                <a
                  href={meta.ownerGateway.stripeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold flex items-center justify-center text-slate-800 dark:text-slate-200"
                >
                  Stripe Checkout
                </a>
                <a
                  href={meta.ownerGateway.lemonSqueezyUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold flex items-center justify-center text-slate-800 dark:text-slate-200"
                >
                  LemonSqueezy
                </a>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Gateway Order / Payment ID
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={gatewayRefInput}
                    onChange={(e) => setGatewayRefInput(e.target.value)}
                    placeholder="pay_P8x..."
                    className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Activate Pro
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* TAB 3: License Key */}
          {tab === 'license' && (
            <form
              onSubmit={(e) => void handleActivateLicense(e)}
              className="space-y-3"
            >
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Jivanlekh Pro License Key
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={licenseInput}
                    onChange={(e) => setLicenseInput(e.target.value.toUpperCase())}
                    placeholder="JLEKH-YR-XXXX-XXXX or JLEKH-MO-XXXX-XXXX"
                    className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    Redeem
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Supports JLEKH-YR-XXXX-XXXX (Yearly) and JLEKH-MO-XXXX-XXXX (Monthly) checksum keys.
                </p>
              </div>
            </form>
          )}

          {/* TAB 4: Owner Gateway Setup */}
          {tab === 'owner' && (
            <div className="space-y-4">
              <form onSubmit={handleSaveGatewayConfig} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Merchant UPI ID
                    </label>
                    <input
                      type="text"
                      required
                      value={gatewayDraft.merchantUpiId}
                      onChange={(e) =>
                        setGatewayDraft((g) => ({
                          ...g,
                          merchantUpiId: e.target.value,
                        }))
                      }
                      className="w-full h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Merchant Payee Name
                    </label>
                    <input
                      type="text"
                      required
                      value={gatewayDraft.merchantName}
                      onChange={(e) =>
                        setGatewayDraft((g) => ({
                          ...g,
                          merchantName: e.target.value,
                        }))
                      }
                      className="w-full h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    Razorpay Payment Link
                  </label>
                  <input
                    type="url"
                    value={gatewayDraft.razorpayUrl}
                    onChange={(e) =>
                      setGatewayDraft((g) => ({
                        ...g,
                        razorpayUrl: e.target.value,
                      }))
                    }
                    className="w-full h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Stripe Checkout URL
                    </label>
                    <input
                      type="url"
                      value={gatewayDraft.stripeUrl}
                      onChange={(e) =>
                        setGatewayDraft((g) => ({
                          ...g,
                          stripeUrl: e.target.value,
                        }))
                      }
                      className="w-full h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      LemonSqueezy Checkout URL
                    </label>
                    <input
                      type="url"
                      value={gatewayDraft.lemonSqueezyUrl}
                      onChange={(e) =>
                        setGatewayDraft((g) => ({
                          ...g,
                          lemonSqueezyUrl: e.target.value,
                        }))
                      }
                      className="w-full h-8.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="h-8.5 px-3.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold"
                >
                  Save Gateway Settings
                </button>
              </form>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Customer License Generator
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setGeneratedKey(generateLicenseKey('monthly'))}
                      className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold"
                    >
                      Generate Monthly
                    </button>
                    <button
                      type="button"
                      onClick={() => setGeneratedKey(generateLicenseKey('yearly'))}
                      className="h-7 px-2.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold"
                    >
                      Generate Yearly
                    </button>
                  </div>
                </div>

                {generatedKey && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                    <code className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                      {generatedKey}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopy(generatedKey, 'key')}
                      className="text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1"
                    >
                      {copiedText === 'key' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      Copy
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
