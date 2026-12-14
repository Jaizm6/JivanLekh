import React, { useState } from 'react';
import { FolderOpen, Lock, ShieldCheck, X } from 'lucide-react';
import type {
  BackupDestinationId,
  BackupIntervalId,
  BackupRulesConfig,
  ConcreteProviderId,
  NetworkPreference,
  ProviderConnectionState,
} from '../types/jivanlekh';
import {
  hasConnectedPrimaryProvider,
  isProviderComingSoon,
  isSecondaryBackupOnlyProvider,
  PROVIDER_CATALOG,
} from '../lib/providerCatalog';
import { saveLocalDirectoryHandle } from '../lib/localFolderStore';
import { computeNextBackupAt } from '../lib/storage';
import { normalizeBackupPassword } from '../lib/cryptoBackup';
import { ProviderLogo } from './ProviderLogos';

interface Props {
  open: boolean;
  rules: BackupRulesConfig;
  runtimePassword: string;
  providers: Record<ConcreteProviderId, ProviderConnectionState>;
  onClose: () => void;
  onSave: (next: BackupRulesConfig, nextPassword: string) => void;
}

const SCHEDULE_OPTIONS: { value: BackupIntervalId; label: string }[] = [
  { value: '6h', label: 'Every 6 hours' },
  { value: '12h', label: 'Every 12 hours' },
  { value: '24h', label: 'Daily (24 hours)' },
  { value: '48h', label: 'Every 48 hours' },
  { value: '7d', label: 'Every 7 days' },
  { value: 'manual', label: 'Manual only' },
];

export function BackupRulesModal({
  open,
  rules,
  runtimePassword,
  providers,
  onClose,
  onSave,
}: Props) {
  const [draft, setDraft] = useState<BackupRulesConfig>(rules);
  const [password, setPassword] = useState(runtimePassword);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  if (!open) return null;

  const hasPrimary = hasConnectedPrimaryProvider(providers);

  const toggleDestination = (dest: BackupDestinationId) => {
    if (isProviderComingSoon(dest)) return;
    if (isSecondaryBackupOnlyProvider(dest) && !hasPrimary) return;
    setDraft((prev) => {
      const exists = prev.enabledDestinations.includes(dest);
      const nextList = exists
        ? prev.enabledDestinations.filter((d) => d !== dest)
        : [...prev.enabledDestinations, dest];
      return { ...prev, enabledDestinations: nextList };
    });
  };

  const handlePickLocalFolder = async () => {
    setFolderError(null);
    try {
      const picker = (
        window as unknown as {
          showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
        }
      ).showDirectoryPicker;
      if (!picker) {
        setFolderError('Folder picker is not supported in this browser.');
        return;
      }
      const handle = await picker();
      if (handle?.name) {
        const ok = await saveLocalDirectoryHandle('backup_local_device', handle);
        if (!ok) {
          setFolderError('Failed to store folder permission in IndexedDB.');
          return;
        }
        setDraft((prev) => ({
          ...prev,
          localFolderPath: `${handle.name}/Jivanlekh/Backups`,
        }));
      }
    } catch {
      // User dismissed directory picker
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedPassword = draft.encryptionEnabled
      ? normalizeBackupPassword(password)
      : '';
    if (draft.encryptionEnabled && !normalizedPassword) {
      setPasswordError('Enter your backup password to continue');
      return;
    }
    setPasswordError(null);
    const validDestinations = draft.enabledDestinations.filter((dest) => {
      if (isProviderComingSoon(dest)) return false;
      if (isSecondaryBackupOnlyProvider(dest) && !hasPrimary) return false;
      return true;
    });
    const scheduleChanged =
      draft.schedule !== rules.schedule ||
      draft.dailyTime !== rules.dailyTime ||
      !rules.nextScheduledBackupAt;
    const nextRules: BackupRulesConfig = {
      ...draft,
      enabledDestinations: validDestinations,
      nextScheduledBackupAt: scheduleChanged
        ? computeNextBackupAt(draft.schedule, draft.dailyTime)
        : rules.nextScheduledBackupAt,
    };
    onSave(nextRules, normalizedPassword);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Multi-Destination Backup Rules
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Backup Rules"
            className="w-7.5 h-7.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1"
        >
          {/* Destinations */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Scheduled Snapshot Destinations
              </label>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Keeps last 5 snapshots each
              </span>
            </div>

            <div className="space-y-1.5">
              {/* Local device destination */}
              <label
                className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition-colors ${
                  draft.enabledDestinations.includes('local_device')
                    ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={draft.enabledDestinations.includes('local_device')}
                    onChange={() => toggleDestination('local_device')}
                    className="h-4 w-4 accent-emerald-600"
                  />
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Local Device Folder
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {draft.localFolderPath}
                    </p>
                  </div>
                </div>
              </label>

              {/* Cloud / Drive destinations */}
              {PROVIDER_CATALOG.map((p) => {
                const connected = Boolean(providers[p.id]?.connected);
                const isSecondaryOnly = Boolean(p.secondaryBackupOnly);
                const isComingSoon = Boolean(p.comingSoon);
                const canEnable =
                  connected && !isComingSoon && (!isSecondaryOnly || hasPrimary);
                const checked =
                  canEnable && draft.enabledDestinations.includes(p.id);
                const statusHint = isSecondaryOnly
                  ? !hasPrimary
                    ? 'Connect a primary backup first · Coming soon'
                    : 'Secondary backup only · Coming soon'
                  : connected
                    ? providers[p.id]?.accountLabel || 'Connected'
                    : 'Connect provider first to include in schedule';

                return (
                  <label
                    key={p.id}
                    className={`flex items-center justify-between p-2.5 rounded-xl border transition-colors ${
                      canEnable
                        ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60'
                        : 'opacity-55 cursor-not-allowed'
                    } ${
                      checked
                        ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        disabled={!canEnable}
                        checked={checked}
                        onChange={() => toggleDestination(p.id)}
                        className="h-4 w-4 accent-emerald-600 shrink-0"
                      />
                      <ProviderLogo id={p.id} className="w-7 h-7" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {p.name}
                          </p>
                          {isComingSoon && (
                            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                              · Coming soon
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {statusHint}
                        </p>
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Local Backup Folder */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Local Backup Directory
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={draft.localFolderPath}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, localFolderPath: e.target.value }))
                }
                className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                placeholder="Documents/Jivanlekh/Backups"
              />
              <button
                type="button"
                onClick={() => void handlePickLocalFolder()}
                className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                Pick Folder
              </button>
            </div>
            {folderError && (
              <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                {folderError}
              </p>
            )}
          </div>

          {/* Schedule & Daily Time */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Backup Schedule
              </label>
              <select
                value={draft.schedule}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    schedule: e.target.value as BackupIntervalId,
                  }))
                }
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              >
                {SCHEDULE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Daily Run Time {draft.schedule !== '24h' ? '(for Daily)' : ''}
              </label>
              <input
                type="time"
                value={draft.dailyTime}
                disabled={draft.schedule !== '24h'}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, dailyTime: e.target.value }))
                }
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100 disabled:opacity-50"
              />
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-2">
            <label className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Only if something changed
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Compares SHA-256 content hash before writing a new snapshot.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.onlyIfChanged}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, onlyIfChanged: e.target.checked }))
                }
                className="h-4 w-4 accent-emerald-600 shrink-0"
              />
            </label>

            <label className="flex items-center justify-between p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Only while charging
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Defers scheduled backups until device power is plugged in.
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.onlyWhileCharging}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    onlyWhileCharging: e.target.checked,
                  }))
                }
                className="h-4 w-4 accent-emerald-600 shrink-0"
              />
            </label>
          </div>

          {/* Network + Encryption */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Backup Network
              </label>
              <select
                value={draft.network}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    network: e.target.value as NetworkPreference,
                  }))
                }
                className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-900 dark:text-slate-100"
              >
                <option value="wifi_only">Wi-Fi Only</option>
                <option value="any">Wi-Fi or Mobile Data</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <Lock className="w-3.5 h-3.5 text-emerald-600" />
                XChaCha20-Poly1305 Encryption
              </label>
              <label className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-between cursor-pointer">
                <span className="text-xs text-slate-700 dark:text-slate-300">
                  Encrypt snapshots
                </span>
                <input
                  type="checkbox"
                  checked={draft.encryptionEnabled}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      encryptionEnabled: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-emerald-600"
                />
              </label>
            </div>
          </div>

          {draft.encryptionEnabled && (
            <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 space-y-2.5">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Backup Encryption Passphrase
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => {
                    setPasswordError(null);
                    setPassword(e.target.value);
                  }}
                  placeholder="Enter strong encryption passphrase"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
                {passwordError && (
                  <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    {passwordError}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Optional Password Hint
                </label>
                <input
                  type="text"
                  value={draft.encryptionPasswordHint || ''}
                  onChange={(e) =>
                    setDraft((d) => ({
                      ...d,
                      encryptionPasswordHint: e.target.value,
                    }))
                  }
                  placeholder="e.g. Favorite childhood street"
                  className="w-full h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          )}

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
              Save Backup Rules
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
