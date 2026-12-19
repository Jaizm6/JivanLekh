import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  MoreHorizontal,
  RefreshCw,
} from 'lucide-react';
import type {
  ConcreteProviderId,
  ProviderConnectionState,
} from '../types/jivanlekh';
import type { ProviderMeta } from '../lib/providerCatalog';
import { ProviderLogo } from './ProviderLogos';

interface Props {
  meta: ProviderMeta;
  state: ProviderConnectionState;
  isActiveAutoSync: boolean;
  isSyncingProvider: boolean;
  isBackingUpProvider: boolean;
  hasConnectedPrimary?: boolean;
  onConnect: (id: ConcreteProviderId) => void;
  onSyncProvider: (id: ConcreteProviderId) => void;
  onBackupProvider: (id: ConcreteProviderId) => void;
  onOpenSyncRules: () => void;
  onOpenBackupRules: () => void;
  onOpenRestore: (id: ConcreteProviderId) => void;
  onDisconnect: (id: ConcreteProviderId) => void;
}

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return 'Not synced yet';
  const diff = Math.max(0, Date.now() - Date.parse(iso));
  if (diff < 60_000) return 'Synced just now';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `Synced ${mins} min ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Synced ${hrs} hr ago`;
  return `Synced ${Math.floor(hrs / 24)} d ago`;
}

function formatBackupTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  const hhmm = `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  const now = new Date();
  const sameDay =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  if (sameDay) return hhmm;
  const datePart = dt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
  return `${datePart}, ${hhmm}`;
}

function needsSignIn(state: ProviderConnectionState): boolean {
  return Boolean(
    state.connected &&
      state.lastError &&
      /expired|reconnect|401|re-authorize|sign[- ]?in|auth/i.test(state.lastError)
  );
}

export function SyncProviderRow({
  meta,
  state,
  isActiveAutoSync,
  isSyncingProvider,
  isBackingUpProvider,
  hasConnectedPrimary = false,
  onConnect,
  onSyncProvider,
  onBackupProvider,
  onOpenSyncRules,
  onOpenBackupRules,
  onOpenRestore,
  onDisconnect,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [menuOpen]);

  const isDisabledSecondary = Boolean(meta.secondaryBackupOnly || meta.comingSoon);

  // EXTRA BACKUP COPIES / COMING SOON (MEGA, S3 / MinIO / Cloudflare R2)
  if (isDisabledSecondary) {
    const reasonText = !hasConnectedPrimary
      ? 'Connect a primary backup first · Coming soon'
      : 'Extra backup copy · Coming soon';
    return (
      <div className="p-3.5 rounded-2xl border jl-panel-card opacity-80 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <ProviderLogo id={meta.id} />
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[13.5px] font-bold text-[var(--jl-heading)] leading-snug">
                {meta.name}
              </span>
              <span className="px-2 py-0.5 rounded-full border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-[10.5px] font-semibold text-[var(--jl-muted)] whitespace-nowrap">
                Extra copy
              </span>
            </div>
            <p className="text-[12px] text-[var(--jl-muted)] break-words">
              {meta.subtitle}
            </p>
            <p
              style={{ color: 'var(--jl-warning)' }}
              className="text-[11px] font-semibold break-words"
            >
              {reasonText}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled
          className="min-h-[44px] px-4 rounded-xl border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-[var(--jl-muted)] text-xs font-bold whitespace-nowrap shrink-0 cursor-not-allowed self-start sm:self-center"
        >
          Coming soon
        </button>
      </div>
    );
  }

  // DISCONNECTED ROW
  if (!state.connected) {
    return (
      <div className="p-3.5 rounded-2xl border jl-panel-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <ProviderLogo id={meta.id} />
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[13.5px] font-bold text-[var(--jl-heading)] leading-snug">
                {meta.name}
              </span>
              <span className="px-2 py-0.5 rounded-full border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-[10.5px] font-semibold text-[var(--jl-muted)] whitespace-nowrap">
                Not connected
              </span>
              <span className="px-2 py-0.5 rounded-full border border-[var(--jl-outline-variant)] text-[10.5px] font-semibold text-[var(--jl-muted)] whitespace-nowrap">
                Sync + Backup
              </span>
            </div>
            <p className="text-[12px] text-[var(--jl-muted)] break-words">
              {meta.subtitle}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onConnect(meta.id)}
          className="min-h-[44px] px-4 rounded-xl border border-[var(--jl-outline)] jl-panel-bg text-[var(--jl-heading)] text-xs font-bold whitespace-nowrap shrink-0 self-start sm:self-center"
        >
          Connect
        </button>
      </div>
    );
  }

  // CONNECTED / NEEDS SIGN-IN ROW (one primary action + overflow menu keeping Backup, Sync rules, Backup rules, Restore, Disconnect)
  const authIssue = needsSignIn(state);
  const roleLabel = isActiveAutoSync ? 'Auto-sync + Backup' : 'Sync + Backup';

  return (
    <div className="p-3.5 rounded-2xl border jl-panel-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
      <div className="flex items-start gap-3 min-w-0 flex-1">
        <ProviderLogo id={meta.id} />
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[13.5px] font-bold text-[var(--jl-heading)] leading-snug">
              {meta.name}
            </span>
            <span
              data-testid={`provider-status-${meta.id}`}
              style={
                authIssue
                  ? {
                      color: 'var(--jl-warning)',
                      borderColor: 'color-mix(in srgb, var(--jl-warning) 35%, var(--jl-outline-variant))',
                      backgroundColor: 'color-mix(in srgb, var(--jl-warning) 10%, var(--jl-surface-card))',
                    }
                  : {
                      color: 'var(--jl-success)',
                      borderColor: 'color-mix(in srgb, var(--jl-success) 35%, var(--jl-outline-variant))',
                      backgroundColor: 'color-mix(in srgb, var(--jl-success) 10%, var(--jl-surface-card))',
                    }
              }
              className="px-2 py-0.5 rounded-full border text-[10.5px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
            >
              {!authIssue && <Check className="w-3 h-3 shrink-0" />}
              {authIssue ? 'Needs sign-in' : 'Connected'}
            </span>
            <span className="px-2 py-0.5 rounded-full border border-[var(--jl-outline-variant)] bg-[var(--jl-surface-container)] text-[10.5px] font-semibold text-[var(--jl-on-surface)] whitespace-nowrap">
              {roleLabel}
            </span>
          </div>

          <p className="text-[12px] text-[var(--jl-muted)] break-words">
            {state.accountLabel ? `${state.accountLabel} · ` : ''}
            {formatRelativeTime(state.lastSyncedAt)}
          </p>

          {state.lastBackupAt && (
            <p className="text-[11px] text-[var(--jl-muted)] break-words tabular-nums">
              Last backup: {formatBackupTime(state.lastBackupAt)}
              {state.lastBackupFilename ? (
                <span className="font-mono text-[var(--jl-on-surface)]">
                  {' '}
                  · {state.lastBackupFilename}
                </span>
              ) : null}
            </p>
          )}

          {state.lastError && (
            <p
              style={{ color: authIssue ? 'var(--jl-warning)' : 'var(--jl-danger)' }}
              className="text-[11px] font-semibold break-words"
            >
              {state.lastError}
            </p>
          )}
        </div>
      </div>

      {/* One primary action + overflow menu */}
      <div className="pl-12 sm:pl-0 flex items-center gap-2 shrink-0">
        {authIssue ? (
          <button
            type="button"
            onClick={() => onConnect(meta.id)}
            className="min-h-[44px] px-4 rounded-xl jl-primary-btn text-xs font-bold whitespace-nowrap"
          >
            Tap to reconnect
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onSyncProvider(meta.id)}
            disabled={isSyncingProvider}
            className="min-h-[44px] px-4 rounded-xl jl-primary-btn text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
          >
            {isSyncingProvider ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Sync
          </button>
        )}

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            aria-label="Provider options"
            onClick={() => setMenuOpen((o) => !o)}
            className="min-w-[44px] min-h-[44px] rounded-xl border border-[var(--jl-outline-variant)] jl-panel-bg text-[var(--jl-heading)] flex items-center justify-center"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-1.5 w-48 rounded-2xl border jl-panel-card shadow-lg py-1 z-40">
              <button
                type="button"
                disabled={isBackingUpProvider}
                onClick={() => {
                  setMenuOpen(false);
                  onBackupProvider(meta.id);
                }}
                className="w-full min-h-[44px] text-left px-3.5 text-xs font-semibold text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)] disabled:opacity-60"
              >
                {isBackingUpProvider ? 'Backing up…' : 'Back up now'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSyncRules();
                }}
                className="w-full min-h-[44px] text-left px-3.5 text-xs font-semibold text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]"
              >
                Sync rules…
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenBackupRules();
                }}
                className="w-full min-h-[44px] text-left px-3.5 text-xs font-semibold text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]"
              >
                Backup rules…
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenRestore(meta.id);
                }}
                className="w-full min-h-[44px] text-left px-3.5 text-xs font-semibold text-[var(--jl-on-surface)] hover:bg-[var(--jl-surface-container)]"
              >
                Restore from cloud
              </button>
              <div className="my-1 border-t border-[var(--jl-outline-variant)]" />
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onDisconnect(meta.id);
                }}
                style={{ color: 'var(--jl-danger)' }}
                className="w-full min-h-[44px] text-left px-3.5 text-xs font-semibold hover:bg-[var(--jl-surface-container)]"
              >
                Disconnect
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
