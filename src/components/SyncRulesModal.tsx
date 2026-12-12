import React, { useState } from 'react';
import { Lock, RefreshCw, X } from 'lucide-react';
import type {
  ConcreteProviderId,
  NetworkPreference,
  ProviderConnectionState,
  SyncIntervalMinutes,
  SyncProviderId,
  SyncRulesConfig,
} from '../types/jivanlekh';
import { PROVIDER_CATALOG } from '../lib/providerCatalog';
import { hasCachedSyncKey } from '../lib/cryptoBackup';
import { ProviderLogo } from './ProviderLogos';

interface Props {
  open: boolean;
  rules: SyncRulesConfig;
  runtimePassphrase?: string;
  providers: Record<ConcreteProviderId, ProviderConnectionState>;
  onClose: () => void;
  onSave: (next: SyncRulesConfig, nextPassphrase?: string) => void;
}

const INTERVAL_OPTIONS: { value: SyncIntervalMinutes; label: string }[] = [
  { value: 1, label: 'Every 1 min' },
  { value: 2, label: 'Every 2 min' },
  { value: 5, label: 'Every 5 min' },
  { value: 15, label: 'Every 15 min' },
  { value: 30, label: 'Every 30 min' },
  { value: 60, label: 'Every 60 min' },
];

export function SyncRulesModal({
  open,
  rules,
  runtimePassphrase = '',
  providers,
  onClose,
  onSave,
}: Props) {
  const [draft, setDraft] = useState<SyncRulesConfig>(rules);
  const [passphrase, setPassphrase] = useState(runtimePassphrase);
  const [passphraseError, setPassphraseError] = useState<string | null>(null);

  if (!open) return null;

  const connectedList = PROVIDER_CATALOG.filter(
    (p) => !p.secondaryBackupOnly && !p.comingSoon && providers[p.id]?.connected
  );

  const hasSessionKey = hasCachedSyncKey(draft.syncSalt);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (draft.syncEncryptionEnabled && !passphrase.trim() && !hasSessionKey) {
      setPassphraseError(
        'Enter a Sync Passphrase to enable AES-256-GCM client-side encryption.'
      );
      return;
    }
    setPassphraseError(null);
    onSave(draft, draft.syncEncryptionEnabled ? passphrase.trim() : '');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <RefreshCw className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Silent Auto-Sync Rules
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Sync Rules"
            className="w-7.5 h-7.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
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
                checked={Boolean(draft.syncEncryptionEnabled)}
                onChange={(e) => {
                  setPassphraseError(null);
                  setDraft((d) => ({
                    ...d,
                    syncEncryptionEnabled: e.target.checked,
                  }));
                }}
                className="mt-0.5 h-4 w-4 accent-emerald-600 shrink-0"
              />
            </label>

            {draft.syncEncryptionEnabled && (
              <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Sync Passphrase
                  </label>
                  <input
                    type="password"
                    value={passphrase}
                    onChange={(e) => {
                      setPassphraseError(null);
                      setPassphrase(e.target.value);
                    }}
                    placeholder={
                      hasSessionKey
                        ? 'Key unlocked for this session (enter to change passphrase)'
                        : 'Enter Sync Passphrase (same on all devices)'
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    Optional Passphrase Hint
                  </label>
                  <input
                    type="text"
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
                {passphraseError && (
                  <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    {passphraseError}
                  </p>
                )}
              </div>
            )}
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Silent LWW merge automatically resolves cross-device edits by timestamp with zero blocking popups. Concurrent edits within 60s are preserved as a non-blocking [Conflict Copy] note.
          </p>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="h-8.5 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-8.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors"
            >
              Save Sync Rules
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

