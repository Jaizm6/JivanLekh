import React, { useState } from 'react';
import { AlertTriangle, Loader2, Lock, RefreshCw, X } from 'lucide-react';
import type {
  ConcreteProviderId,
  NetworkPreference,
  ProviderConnectionState,
  SyncIntervalMinutes,
  SyncProviderId,
  SyncRulesConfig,
} from '../types/jivanlekh';
import { PROVIDER_CATALOG } from '../lib/providerCatalog';
import {
  MIN_SYNC_PASSPHRASE_LENGTH,
  SYNC_PASSPHRASE_TOO_SHORT_MESSAGE,
  getSyncPassphraseStrength,
  isSyncKeyVerified,
} from '../lib/cryptoBackup';
import { ProviderLogo } from './ProviderLogos';
import { SwipeableSheet } from './ui/SwipeableSheet';

export type SyncRulesSaveAction =
  | 'save_rules'
  | 'enable_encryption'
  | 'unlock_sync'
  | 'change_passphrase'
  | 'disable_encryption'
  | 'reset_sync_encryption';

export interface SyncRulesSaveRequest {
  action: SyncRulesSaveAction;
  nextRules: SyncRulesConfig;
  passphrase: string;
  oldPassphrase?: string;
  replaceConfirmWord?: string;
}

export interface SyncRulesSaveResult {
  status: 'saved' | 'error';
  message?: string;
}

interface Props {
  open: boolean;
  rules: SyncRulesConfig;
  runtimePassphrase?: string;
  localNoteCount: number;
  providers: Record<ConcreteProviderId, ProviderConnectionState>;
  onClose: () => void;
  onSave: (request: SyncRulesSaveRequest) => Promise<SyncRulesSaveResult>;
}

const INTERVAL_OPTIONS: { value: SyncIntervalMinutes; label: string }[] = [
  { value: 1, label: 'Every 1 min' },
  { value: 2, label: 'Every 2 min' },
  { value: 5, label: 'Every 5 min' },
  { value: 15, label: 'Every 15 min' },
  { value: 30, label: 'Every 30 min' },
  { value: 60, label: 'Every 60 min' },
];

type PendingConfirmState =
  | null
  | {
      kind: 'disable_encryption';
      request: SyncRulesSaveRequest;
    };

type ForgotPassphraseStep = null | 'confirm_replace' | 'choose_recovery';

export function SyncRulesModal({
  open,
  rules,
  runtimePassphrase = '',
  localNoteCount,
  providers,
  onClose,
  onSave,
}: Props) {
  const [draft, setDraft] = useState<SyncRulesConfig>(rules);
  // Flow (a): Unlock sync (when encryption is on and no key is in memory after restart)
  const [unlockPassphrase, setUnlockPassphrase] = useState('');
  // Flow (b): Change passphrase (requires old passphrase + new passphrase)
  const [showChangePassphraseFlow, setShowChangePassphraseFlow] =
    useState(false);
  const [oldPassphrase, setOldPassphrase] = useState('');
  const [newPassphrase, setNewPassphrase] = useState('');
  // Turning encryption ON from off
  const [enablePassphrase, setEnablePassphrase] = useState('');
  // Forgot passphrase -> typed REPLACE confirmation -> new passphrase or disable encryption
  const [forgotStep, setForgotStep] = useState<ForgotPassphraseStep>(null);
  const [replaceConfirmText, setReplaceConfirmText] = useState('');
  const [recoveryMode, setRecoveryMode] = useState<'new_passphrase' | 'turn_off'>(
    'new_passphrase'
  );
  const [recoveryNewPassphrase, setRecoveryNewPassphrase] = useState('');
  const [passphraseError, setPassphraseError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [pendingConfirm, setPendingConfirm] =
    useState<PendingConfirmState>(null);

  if (!open) return null;

  const connectedList = PROVIDER_CATALOG.filter(
    (p) => !p.secondaryBackupOnly && !p.comingSoon && providers[p.id]?.connected
  );

  const hasSessionKey = isSyncKeyVerified(rules.syncSalt ?? draft.syncSalt);
  const wasEncrypted = Boolean(rules.syncEncryptionEnabled);
  const hasUnlockedSession = hasSessionKey;
  const isDisableUnlockStep =
    wasEncrypted && !draft.syncEncryptionEnabled && !hasUnlockedSession;
  const isUnlockFlow =
    wasEncrypted &&
    Boolean(draft.syncEncryptionEnabled) &&
    !hasUnlockedSession &&
    !showChangePassphraseFlow;
  const isChangeFlow =
    wasEncrypted &&
    Boolean(draft.syncEncryptionEnabled) &&
    showChangePassphraseFlow;
  const isEnableFlow = !wasEncrypted && Boolean(draft.syncEncryptionEnabled);

  const runSaveRequest = async (
    request: SyncRulesSaveRequest,
    options?: { openDisableConfirmAfterUnlock?: boolean }
  ) => {
    setIsSaving(true);
    setPassphraseError(null);
    try {
      const result = await onSave(request);
      if (result.status === 'saved') {
        if (options?.openDisableConfirmAfterUnlock) {
          setUnlockPassphrase('');
          setPendingConfirm({
            kind: 'disable_encryption',
            request: {
              action: 'disable_encryption',
              nextRules: draft,
              passphrase: '',
              oldPassphrase: request.passphrase,
            },
          });
          return;
        }
        setPendingConfirm(null);
        setForgotStep(null);
        setReplaceConfirmText('');
        onClose();
      } else {
        setPassphraseError(
          result.message || 'Unable to save sync encryption rules.'
        );
      }
    } catch (err) {
      setPassphraseError(
        err instanceof Error
          ? err.message
          : 'Unable to save sync encryption rules.'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const openForgotPassphraseDialog = (
    preferredMode: 'new_passphrase' | 'turn_off' = 'new_passphrase'
  ) => {
    setPassphraseError(null);
    setPendingConfirm(null);
    setReplaceConfirmText('');
    setRecoveryNewPassphrase('');
    setRecoveryMode(preferredMode);
    setForgotStep('confirm_replace');
  };

  const handleConfirmForgotReplace = () => {
    if (localNoteCount === 0 || replaceConfirmText.trim() !== 'REPLACE') return;
    setPassphraseError(null);
    setReplaceConfirmText('');
    setForgotStep('choose_recovery');
  };

  const handleResetEncryptionSubmit = async () => {
    if (forgotStep !== 'choose_recovery') return;
    if (recoveryMode === 'new_passphrase') {
      const trimmedNew = recoveryNewPassphrase.trim();
      if (!trimmedNew) {
        setPassphraseError('Enter a new Sync Passphrase.');
        return;
      }
      if (trimmedNew.length < MIN_SYNC_PASSPHRASE_LENGTH) {
        setPassphraseError(SYNC_PASSPHRASE_TOO_SHORT_MESSAGE);
        return;
      }
      await runSaveRequest({
        action: 'reset_sync_encryption',
        nextRules: { ...draft, syncEncryptionEnabled: true },
        passphrase: trimmedNew,
        replaceConfirmWord: 'REPLACE',
      });
      return;
    }

    await runSaveRequest({
      action: 'reset_sync_encryption',
      nextRules: { ...draft, syncEncryptionEnabled: false },
      passphrase: '',
      replaceConfirmWord: 'REPLACE',
    });
  };

  // Flow (a): Unlock sync — takes only current passphrase, never creates a salt, never reaches Replace
  const handleUnlockSyncSubmit = async (openDisableConfirmAfterUnlock = false) => {
    const trimmed = unlockPassphrase.trim();
    if (!trimmed) {
      setPassphraseError('Enter your current Sync Passphrase to unlock sync.');
      return;
    }
    await runSaveRequest(
      {
        action: 'unlock_sync',
        nextRules: openDisableConfirmAfterUnlock
          ? { ...draft, syncEncryptionEnabled: true }
          : draft,
        passphrase: trimmed,
      },
      { openDisableConfirmAfterUnlock }
    );
  };

  // Flow (b): Change passphrase — requires old passphrase and new passphrase
  const handleChangePassphraseSubmit = async () => {
    const trimmedOld = oldPassphrase.trim();
    const trimmedNew = newPassphrase.trim();
    if (!trimmedOld) {
      setPassphraseError(
        'Enter your current (old) Sync Passphrase to change it.'
      );
      return;
    }
    if (!trimmedNew) {
      setPassphraseError('Enter a new Sync Passphrase.');
      return;
    }
    if (trimmedNew.length < MIN_SYNC_PASSPHRASE_LENGTH) {
      setPassphraseError(SYNC_PASSPHRASE_TOO_SHORT_MESSAGE);
      return;
    }
    if (trimmedOld === trimmedNew) {
      setPassphraseError(
        'New Sync Passphrase must be different from your current passphrase.'
      );
      return;
    }
    await runSaveRequest({
      action: 'change_passphrase',
      nextRules: draft,
      oldPassphrase: trimmedOld,
      passphrase: trimmedNew,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    if (forgotStep === 'confirm_replace') {
      return;
    }

    if (forgotStep === 'choose_recovery') {
      await handleResetEncryptionSubmit();
      return;
    }

    // Turning encryption OFF -> require Unlock verification first if no key is unlocked in this session
    if (isDisableUnlockStep) {
      await handleUnlockSyncSubmit(true);
      return;
    }

    // Turning encryption OFF (session key already unlocked/verified) -> confirm unencrypted upload
    if (wasEncrypted && !draft.syncEncryptionEnabled) {
      setPassphraseError(null);
      setPendingConfirm({
        kind: 'disable_encryption',
        request: {
          action: 'disable_encryption',
          nextRules: draft,
          passphrase: '',
          oldPassphrase: (runtimePassphrase || unlockPassphrase).trim(),
        },
      });
      return;
    }

    // Flow (a): Unlock sync after restart
    if (isUnlockFlow) {
      await handleUnlockSyncSubmit(false);
      return;
    }

    // Flow (b): Change passphrase
    if (isChangeFlow) {
      await handleChangePassphraseSubmit();
      return;
    }

    // Enabling encryption from off
    if (isEnableFlow) {
      const trimmedEnable = enablePassphrase.trim();
      if (!trimmedEnable) {
        setPassphraseError(
          'Enter a Sync Passphrase to enable AES-256-GCM client-side encryption.'
        );
        return;
      }
      if (trimmedEnable.length < MIN_SYNC_PASSPHRASE_LENGTH) {
        setPassphraseError(SYNC_PASSPHRASE_TOO_SHORT_MESSAGE);
        return;
      }
      await runSaveRequest({
        action: 'enable_encryption',
        nextRules: draft,
        passphrase: trimmedEnable,
      });
      return;
    }

    // Saving non-passphrase rules (encryption stays off, or already unlocked without changing passphrase)
    await runSaveRequest({
      action: 'save_rules',
      nextRules: draft,
      passphrase: '',
    });
  };

  return (
    <SwipeableSheet
      open={true}
      onClose={() => {
        if (!isSaving) onClose();
      }}
      sheetClassName="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl max-h-[90vh] flex flex-col"
    >
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Silent Auto-Sync Rules
            </h3>
          </div>
          <button
            type="button"
            disabled={isSaving}
            onClick={onClose}
            aria-label="Close Sync Rules"
            className="w-7.5 h-7.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="p-4 sm:p-5 space-y-5 overflow-y-auto flex-1"
        >
          {/* Active Auto-Sync Provider */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Active Auto-Sync Provider
              </label>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Only 1 runs live at a time
              </span>
            </div>

            <div className="space-y-1.5">
              <label
                className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition-colors ${
                  draft.activeProvider === 'none'
                    ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/30'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <input
                    type="radio"
                    name="activeProvider"
                    disabled={isSaving}
                    checked={draft.activeProvider === 'none'}
                    onChange={() =>
                      setDraft((d) => ({
                        ...d,
                        activeProvider: 'none' as SyncProviderId,
                      }))
                    }
                    className="accent-emerald-600"
                  />
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Off (Manual Sync Only)
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Local storage only until you press Sync on a provider
                    </p>
                  </div>
                </div>
              </label>

              {connectedList.map((p) => {
                const state = providers[p.id];
                const selected = draft.activeProvider === p.id;
                return (
                  <label
                    key={p.id}
                    className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition-colors ${
                      selected
                        ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/30'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="radio"
                        name="activeProvider"
                        disabled={isSaving}
                        checked={selected}
                        onChange={() =>
                          setDraft((d) => ({ ...d, activeProvider: p.id }))
                        }
                        className="accent-emerald-600 shrink-0"
                      />
                      <ProviderLogo id={p.id} className="w-7 h-7" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {p.name}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {state?.accountLabel || 'Connected'}
                        </p>
                      </div>
                    </div>
                  </label>
                );
              })}

              {connectedList.length === 0 && (
                <p className="text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 rounded-lg px-3 py-2">
                  Connect a primary provider below to enable live auto-sync. MEGA and S3/MinIO are secondary backup only.
                </p>
              )}
            </div>
          </div>

          {/* Auto-sync on edit */}
          <label className="flex items-start justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Auto-sync on every edit (~3s debounce)
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Silently pushes note, notebook, tag, and Bin changes 3 seconds after typing stops.
              </p>
            </div>
            <input
              type="checkbox"
              disabled={isSaving}
              checked={draft.autoSyncOnEdit}
              onChange={(e) =>
                setDraft((d) => ({ ...d, autoSyncOnEdit: e.target.checked }))
              }
              className="mt-0.5 h-4 w-4 accent-emerald-600 shrink-0"
            />
          </label>

          {/* Interval + Network */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Check interval
              </label>
              <select
                disabled={isSaving}
                value={draft.intervalMinutes}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    intervalMinutes: Number(e.target.value) as SyncIntervalMinutes,
                  }))
                }
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {INTERVAL_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Sync network
              </label>
              <select
                disabled={isSaving}
                value={draft.network}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    network: e.target.value as NetworkPreference,
                  }))
                }
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                <option value="any">Wi-Fi or Mobile Data</option>
                <option value="wifi_only">Wi-Fi Only</option>
              </select>
            </div>
          </div>

          {/* Client-Side AES-256-GCM Sync Encryption */}
          <div className="space-y-2.5">
            <label className="flex items-start justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
              <div className="flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mt-0.5 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Client-Side AES-256-GCM Sync Encryption
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Encrypts payloads locally (PBKDF2-SHA256 600,000 iterations + AES-GCM 256-bit) with a fresh 12-byte IV on every push.
                  </p>
                </div>
              </div>
              <input
                type="checkbox"
                disabled={isSaving}
                checked={Boolean(draft.syncEncryptionEnabled)}
                onChange={(e) => {
                  setPassphraseError(null);
                  setPendingConfirm(null);
                  setForgotStep(null);
                  setReplaceConfirmText('');
                  setShowChangePassphraseFlow(false);
                  setDraft((d) => ({
                    ...d,
                    syncEncryptionEnabled: e.target.checked,
                  }));
                }}
                className="mt-0.5 h-4 w-4 accent-emerald-600 shrink-0"
              />
            </label>

            {isDisableUnlockStep && !forgotStep && (
              <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Unlock Sync — Enter Current Passphrase Before Turning Encryption Off
                  </label>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => openForgotPassphraseDialog('turn_off')}
                    className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline shrink-0 disabled:opacity-50"
                  >
                    Forgot passphrase?
                  </button>
                </div>
                <input
                  type="password"
                  disabled={isSaving}
                  value={unlockPassphrase}
                  onChange={(e) => {
                    setPassphraseError(null);
                    setUnlockPassphrase(e.target.value);
                  }}
                  placeholder="Enter your current Sync Passphrase"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  No sync key is unlocked in this session. Verify your current passphrase first before turning off encryption.
                </p>
              </div>
            )}

            {draft.syncEncryptionEnabled && !forgotStep && (
              <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2.5">
                {/* Flow (a): Unlock sync (encryption ON, no key in memory after restart) */}
                {isUnlockFlow && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Unlock Sync — Current Passphrase
                      </label>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() =>
                            openForgotPassphraseDialog('new_passphrase')
                          }
                          className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline disabled:opacity-50"
                        >
                          Forgot passphrase?
                        </button>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => {
                            setPassphraseError(null);
                            setPendingConfirm(null);
                            setShowChangePassphraseFlow(true);
                          }}
                          className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline disabled:opacity-50"
                        >
                          Change passphrase
                        </button>
                      </div>
                    </div>
                    <input
                      type="password"
                      disabled={isSaving}
                      value={unlockPassphrase}
                      onChange={(e) => {
                        setPassphraseError(null);
                        setUnlockPassphrase(e.target.value);
                      }}
                      placeholder="Re-enter your current Sync Passphrase"
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                )}

                {/* Unlocked session (not changing passphrase yet) */}
                {wasEncrypted && hasUnlockedSession && !isChangeFlow && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
                      Sync key is unlocked for this session.
                    </span>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => {
                        setPassphraseError(null);
                        setPendingConfirm(null);
                        setOldPassphrase('');
                        setNewPassphrase('');
                        setShowChangePassphraseFlow(true);
                      }}
                      className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline shrink-0 disabled:opacity-50"
                    >
                      Change passphrase
                    </button>
                  </div>
                )}

                {/* Flow (b): Change passphrase (requires old passphrase + new passphrase) */}
                {isChangeFlow && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Change Sync Passphrase
                      </span>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() =>
                            openForgotPassphraseDialog('new_passphrase')
                          }
                          className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline disabled:opacity-50"
                        >
                          Forgot passphrase?
                        </button>
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => {
                            setPassphraseError(null);
                            setPendingConfirm(null);
                            setShowChangePassphraseFlow(false);
                          }}
                          className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:underline disabled:opacity-50"
                        >
                          {hasUnlockedSession
                            ? 'Keep current passphrase'
                            : 'Back to unlock'}
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Current (Old) Sync Passphrase
                      </label>
                      <input
                        type="password"
                        disabled={isSaving}
                        value={oldPassphrase}
                        onChange={(e) => {
                          setPassphraseError(null);
                          setOldPassphrase(e.target.value);
                        }}
                        placeholder="Enter current passphrase to verify"
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                        New Sync Passphrase
                      </label>
                      <input
                        type="password"
                        disabled={isSaving}
                        value={newPassphrase}
                        onChange={(e) => {
                          setPassphraseError(null);
                          setNewPassphrase(e.target.value);
                        }}
                        placeholder="Enter new Sync Passphrase (min 8 chars)"
                        className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                      {(() => {
                        const strength = getSyncPassphraseStrength(newPassphrase);
                        return (
                          <p
                            className={`text-[11px] font-medium ${
                              strength.level === 'strong'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : strength.level === 'okay'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            Passphrase strength: {strength.label} (min {MIN_SYNC_PASSPHRASE_LENGTH} chars)
                          </p>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {/* Turning encryption ON from off */}
                {isEnableFlow && (
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Sync Passphrase
                    </label>
                    <input
                      type="password"
                      disabled={isSaving}
                      value={enablePassphrase}
                      onChange={(e) => {
                        setPassphraseError(null);
                        setEnablePassphrase(e.target.value);
                      }}
                      placeholder="Enter Sync Passphrase (min 8 chars, same on all devices)"
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    {(() => {
                      const strength = getSyncPassphraseStrength(enablePassphrase);
                      return (
                        <p
                          className={`text-[11px] font-medium ${
                            strength.level === 'strong'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : strength.level === 'okay'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          Passphrase strength: {strength.label} (min {MIN_SYNC_PASSPHRASE_LENGTH} chars)
                        </p>
                      );
                    })()}
                  </div>
                )}

                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Optional Passphrase Hint
                  </label>
                  <input
                    type="text"
                    disabled={isSaving}
                    value={draft.syncPassphraseHint || ''}
                    onChange={(e) =>
                      setDraft((d) => ({
                        ...d,
                        syncPassphraseHint: e.target.value,
                      }))
                    }
                    placeholder="e.g. Favorite childhood street"
                    className="w-full h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  Your passphrase is never stored on disk. The encryption key is derived once per session using a shared sync salt and kept only as a non-extractable in-memory key.
                </p>
              </div>
            )}

            {forgotStep === 'confirm_replace' && !isSaving && (
              <div
                role="alertdialog"
                aria-modal="false"
                className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 p-3.5 space-y-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-amber-950 dark:text-amber-100 leading-relaxed">
                      Your cloud copy will be replaced by this device&apos;s notes. Changes that exist only in the cloud or on other devices will be lost. Notes on this device are not affected.
                    </p>
                    <p className="text-[11px] font-medium text-amber-900 dark:text-amber-200 leading-relaxed">
                      This device has {localNoteCount} notes (not counting the Bin). The current cloud file will be kept as an archive.
                    </p>
                  </div>
                </div>
                {localNoteCount === 0 ? (
                  <p className="text-xs font-semibold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-lg px-3 py-2">
                    This device has no notes, so replacing the cloud copy would leave it empty.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold text-amber-900 dark:text-amber-200">
                      Type REPLACE to confirm
                    </label>
                    <input
                      type="text"
                      value={replaceConfirmText}
                      onChange={(e) => setReplaceConfirmText(e.target.value)}
                      placeholder="REPLACE"
                      autoComplete="off"
                      className="w-full h-9 px-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>
                )}
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setForgotStep(null);
                      setReplaceConfirmText('');
                    }}
                    className="h-8 px-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={
                      localNoteCount === 0 ||
                      replaceConfirmText.trim() !== 'REPLACE'
                    }
                    onClick={handleConfirmForgotReplace}
                    className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-45 text-white text-xs font-semibold"
                  >
                    Replace cloud copy
                  </button>
                </div>
              </div>
            )}

            {forgotStep === 'choose_recovery' && !isSaving && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Reset Sync Encryption &amp; Push Local Notes
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotStep(null);
                      setRecoveryNewPassphrase('');
                      setPassphraseError(null);
                    }}
                    className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:underline"
                  >
                    Cancel reset
                  </button>
                </div>

                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="radio"
                      name="forgotRecoveryMode"
                      checked={recoveryMode === 'new_passphrase'}
                      onChange={() => {
                        setPassphraseError(null);
                        setRecoveryMode('new_passphrase');
                      }}
                      className="accent-emerald-600"
                    />
                    <span>Set a new Sync Passphrase</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="radio"
                      name="forgotRecoveryMode"
                      checked={recoveryMode === 'turn_off'}
                      onChange={() => {
                        setPassphraseError(null);
                        setRecoveryMode('turn_off');
                      }}
                      className="accent-emerald-600"
                    />
                    <span>Turn sync encryption off (upload unencrypted)</span>
                  </label>
                </div>

                {recoveryMode === 'new_passphrase' ? (
                  <div className="space-y-2">
                    <input
                      type="password"
                      value={recoveryNewPassphrase}
                      onChange={(e) => {
                        setPassphraseError(null);
                        setRecoveryNewPassphrase(e.target.value);
                      }}
                      placeholder="Enter new Sync Passphrase (min 8 chars)"
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                    {(() => {
                      const strength = getSyncPassphraseStrength(
                        recoveryNewPassphrase
                      );
                      return (
                        <p
                          className={`text-[11px] font-medium ${
                            strength.level === 'strong'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : strength.level === 'okay'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          Passphrase strength: {strength.label} (min {MIN_SYNC_PASSPHRASE_LENGTH} chars)
                        </p>
                      );
                    })()}
                    <input
                      type="text"
                      value={draft.syncPassphraseHint || ''}
                      onChange={(e) =>
                        setDraft((d) => ({
                          ...d,
                          syncPassphraseHint: e.target.value,
                        }))
                      }
                      placeholder="Optional passphrase hint"
                      className="w-full h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                ) : (
                  <p className="text-[11px] text-amber-800 dark:text-amber-300">
                    Your cloud sync file will be replaced with an unencrypted copy of this device&apos;s workspace.
                  </p>
                )}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => void handleResetEncryptionSubmit()}
                    className="h-8.5 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    {recoveryMode === 'new_passphrase'
                      ? 'Replace & Set Passphrase'
                      : 'Replace & Turn Encryption Off'}
                  </button>
                </div>
              </div>
            )}

            {isSaving && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2.5 text-xs font-semibold text-emerald-800 dark:text-emerald-200"
              >
                <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                <span>Preparing encryption…</span>
              </div>
            )}

            {pendingConfirm && !isSaving && !forgotStep && (
              <div
                role="alertdialog"
                aria-modal="false"
                className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 p-3.5 space-y-3"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <p className="text-xs font-semibold text-amber-950 dark:text-amber-100 leading-relaxed">
                    Your notes will be uploaded unencrypted
                  </p>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPendingConfirm(null)}
                    className="h-8 px-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-amber-50 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const req = pendingConfirm.request;
                      setPendingConfirm(null);
                      void runSaveRequest(req);
                    }}
                    className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                  >
                    Confirm &amp; upload unencrypted
                  </button>
                </div>
              </div>
            )}

            {passphraseError && (
              <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                {passphraseError}
              </p>
            )}
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Silent LWW merge automatically resolves cross-device edits by timestamp with zero blocking popups. Concurrent edits within 60s are preserved as a non-blocking [Conflict Copy] note.
          </p>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              disabled={isSaving}
              onClick={onClose}
              className="h-8.5 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                isSaving ||
                Boolean(pendingConfirm) ||
                forgotStep === 'confirm_replace'
              }
              className="h-8.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {isSaving
                ? 'Preparing encryption…'
                : forgotStep === 'choose_recovery'
                  ? 'Replace & Save'
                  : isUnlockFlow || isDisableUnlockStep
                    ? 'Unlock Sync'
                    : isChangeFlow
                      ? 'Change Passphrase'
                      : 'Save Sync Rules'}
            </button>
          </div>
        </form>
    </SwipeableSheet>
  );
}
