import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  ShieldCheck,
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
  // Jivanlekh Cloud special signed-out props
  cloudSignedIn?: boolean;
  trialActivated?: boolean;
  planLabel?: string;
  onConnect: (id: ConcreteProviderId) => void;
  onSyncProvider: (id: ConcreteProviderId) => void;
  onBackupProvider: (id: ConcreteProviderId) => void;
  onOpenSyncRules: () => void;
  onOpenBackupRules: () => void;
  onOpenRestore: (id: ConcreteProviderId) => void;
  onDisconnect: (id: ConcreteProviderId) => void;
  // Cloud-specific actions
  onActivateTrial?: () => void;
  onOpenPaymentModal?: () => void;
}

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return 'Not synced yet';
  const diff = Date.now() - Date.parse(iso);
  if (diff < 60_000) return 'Synced just now';
  const mins = Math.floor(diff / 60_000);
  if (mins < 60) return `Synced ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Synced ${hrs}h ago`;
  return `Synced ${Math.floor(hrs / 24)}d ago`;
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

export function SyncProviderRow({
  meta,
  state,
  isActiveAutoSync,
  isSyncingProvider,
  isBackingUpProvider,
  hasConnectedPrimary = false,
  trialActivated,
  planLabel,
  onConnect,
  onSyncProvider,
  onBackupProvider,
  onOpenSyncRules,
  onOpenBackupRules,
  onOpenRestore,
  onDisconnect,
  onActivateTrial,
  onOpenPaymentModal,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const desktopMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inMobile = mobileMenuRef.current?.contains(target);
      const inDesktop = desktopMenuRef.current?.contains(target);
      if (!inMobile && !inDesktop) {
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

  const isCloud = meta.id === 'jivanlekh_cloud';
  const isSecondaryOnly = Boolean(meta.secondaryBackupOnly);
  const isComingSoon = Boolean(meta.comingSoon);
  const isDisabledSecondary = isSecondaryOnly || isComingSoon;

  // DISABLED SECONDARY / COMING SOON ROW (MEGA, S3/MinIO)
  if (isDisabledSecondary) {
    const hintText = !hasConnectedPrimary
      ? 'Connect a primary backup first · Secondary backup only · Coming soon'
      : 'Secondary backup only · Coming soon';
    return (
      <div className="p-3.5 sm:px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/75 dark:bg-slate-900/75 opacity-75 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <ProviderLogo id={meta.id} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                {meta.name}
              </span>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                · Coming soon
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-words">
              {meta.subtitle}
            </p>
            <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400 mt-0.5 break-words">
              {hintText}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled
          className="h-8 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 text-xs font-semibold whitespace-nowrap shrink-0 cursor-not-allowed"
        >
          Coming soon
        </button>
      </div>
    );
  }

  // DISCONNECTED ROW
  if (!state.connected) {
    if (isCloud) {
      return (
        <div className="p-3.5 sm:px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <ProviderLogo id={meta.id} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                  {meta.name}
                </span>
                {planLabel && (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    · {planLabel}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                {meta.subtitle}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onConnect('jivanlekh_cloud')}
              className="h-8 px-2 sm:px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors whitespace-nowrap flex items-center justify-center"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onActivateTrial?.()}
              disabled={trialActivated}
              className="h-8 px-2 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold transition-colors whitespace-nowrap flex items-center justify-center disabled:opacity-50"
            >
              {trialActivated ? 'Trial Active' : 'Free Trial'}
            </button>
            <button
              type="button"
              onClick={() => onOpenPaymentModal?.()}
              className="h-8 px-2 sm:px-3 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold transition-colors whitespace-nowrap flex items-center justify-center"
            >
              Plans & Pay
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="p-3.5 sm:px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <ProviderLogo id={meta.id} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                {meta.name}
              </span>
              {meta.badge && (
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                  · {meta.badge}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {meta.subtitle}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onConnect(meta.id)}
          className="h-8 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          Connect
        </button>
      </div>
    );
  }

  // CONNECTED ROW (360px mobile safe: top line keeps full width for Logo + Full Name + Badge + Account/Last-Synced; [Sync] & [Backup] inline on sm+ or pl-12 on mobile)
  const badgeText = isActiveAutoSync
    ? 'Auto-sync'
    : isCloud && planLabel
      ? planLabel
      : meta.badge;

  return (
    <div className="p-3.5 sm:px-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        {/* Top line: full width on mobile for logo + full name + subtitle on left, ✓ Connected + [···] on right */}
        <div className="flex items-start justify-between gap-2 min-w-0 flex-1">
          <div className="flex items-start gap-3 min-w-0">
            <ProviderLogo id={meta.id} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                  {meta.name}
                </span>
                {badgeText && (
                  <span
                    className={`text-[11px] font-medium ${
                      isActiveAutoSync
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    · {badgeText}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 break-words">
                {state.accountLabel ? `${state.accountLabel} · ` : ''}
                {formatRelativeTime(state.lastSyncedAt)}
              </p>
              {state.lastBackupAt && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 break-words tabular-nums">
                  Last backup: {formatBackupTime(state.lastBackupAt)}
                  {state.lastBackupFilename ? (
                    <span className="font-mono text-slate-600 dark:text-slate-300">
                      {' '}
                      · {state.lastBackupFilename}
                    </span>
                  ) : null}
                </p>
              )}
              {state.lastError && (
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <p className="text-[11px] text-rose-600 dark:text-rose-400 break-words font-medium">
                    {state.lastError}
                  </p>
                  {(meta.id === 'gdrive' || meta.id === 'jivanlekh_cloud') &&
                    /expired|reconnect|401|re-authorize/i.test(state.lastError) && (
                      <button
                        type="button"
                        onClick={() => onConnect(meta.id)}
                        className="text-[11px] font-semibold text-rose-700 dark:text-rose-300 underline hover:no-underline"
                      >
                        Tap to reconnect
                      </button>
                    )}
                </div>
              )}
            </div>
          </div>

          {/* Right status + overflow on mobile */}
          <div className="flex sm:hidden items-center gap-1.5 shrink-0">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
              <Check className="w-3.5 h-3.5" />
              Connected
            </span>
            <OverflowMenu
              menuRef={mobileMenuRef}
              menuOpen={menuOpen}
              setMenuOpen={setMenuOpen}
              isCloud={isCloud}
              trialActivated={trialActivated}
              onOpenSyncRules={onOpenSyncRules}
              onOpenBackupRules={onOpenBackupRules}
              onOpenRestore={() => onOpenRestore(meta.id)}
              onDisconnect={() => onDisconnect(meta.id)}
              onActivateTrial={onActivateTrial}
              onOpenPaymentModal={onOpenPaymentModal}
            />
          </div>
        </div>

        {/* Action buttons: aligned at pl-12 on mobile (<640px), inline on right on sm+ */}
        <div className="pl-12 sm:pl-0 flex items-center flex-wrap gap-2 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 mr-1 whitespace-nowrap">
            <Check className="w-3.5 h-3.5" />
            Connected
          </span>

          <button
            type="button"
            onClick={() => onSyncProvider(meta.id)}
            disabled={isSyncingProvider}
            className="h-7.5 px-3 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
          >
            {isSyncingProvider ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3" />
            )}
            Sync
          </button>

          <button
            type="button"
            onClick={() => onBackupProvider(meta.id)}
            disabled={isBackingUpProvider}
            className="h-7.5 px-3 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
          >
            {isBackingUpProvider ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ShieldCheck className="w-3 h-3" />
            )}
            Backup
          </button>

          {isCloud && (
            <button
              type="button"
              onClick={() => onOpenPaymentModal?.()}
              className="h-7.5 px-3 rounded-lg text-xs font-semibold border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 transition-colors whitespace-nowrap"
            >
              Plans
            </button>
          )}

          <div className="hidden sm:block">
            <OverflowMenu
              menuRef={desktopMenuRef}
              menuOpen={menuOpen}
              setMenuOpen={setMenuOpen}
              isCloud={isCloud}
              trialActivated={trialActivated}
              onOpenSyncRules={onOpenSyncRules}
              onOpenBackupRules={onOpenBackupRules}
              onOpenRestore={() => onOpenRestore(meta.id)}
              onDisconnect={() => onDisconnect(meta.id)}
              onActivateTrial={onActivateTrial}
              onOpenPaymentModal={onOpenPaymentModal}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

interface OverflowMenuProps {
  menuRef: React.RefObject<HTMLDivElement | null>;
  menuOpen: boolean;
  setMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  isCloud: boolean;
  trialActivated?: boolean;
  onOpenSyncRules: () => void;
  onOpenBackupRules: () => void;
  onOpenRestore: () => void;
  onDisconnect: () => void;
  onActivateTrial?: () => void;
  onOpenPaymentModal?: () => void;
}

function OverflowMenu({
  menuRef,
  menuOpen,
  setMenuOpen,
  isCloud,
  trialActivated,
  onOpenSyncRules,
  onOpenBackupRules,
  onOpenRestore,
  onDisconnect,
  onActivateTrial,
  onOpenPaymentModal,
}: OverflowMenuProps) {
  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        aria-label="Provider options"
        onClick={() => setMenuOpen((o) => !o)}
        className="w-7.5 h-7.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center transition-colors"
      >
        <MoreHorizontal className="w-4 h-4" />
      </button>

      {menuOpen && (
        <div className="absolute right-0 mt-1.5 w-48 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1 z-40">
          {isCloud && !trialActivated && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onActivateTrial?.();
              }}
              className="w-full text-left px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Start 14-Day Free Trial
            </button>
          )}
          {isCloud && (
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onOpenPaymentModal?.();
              }}
              className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              Plans, Billing & License…
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onOpenSyncRules();
            }}
            className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Sync rules…
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onOpenBackupRules();
            }}
            className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Backup rules…
          </button>
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onOpenRestore();
            }}
            className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Restore from cloud
          </button>
          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
          <button
            type="button"
            onClick={() => {
              setMenuOpen(false);
              onDisconnect();
            }}
            className="w-full text-left px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
          >
            Disconnect
          </button>
        </div>
      )}
    </div>
  );
}
