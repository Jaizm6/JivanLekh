import React, { useState } from 'react';
import { FolderOpen, Loader2, X } from 'lucide-react';
import type {
  ConcreteProviderId,
  ProviderCredentials,
} from '../types/jivanlekh';
import { getProviderName, isProviderComingSoon } from '../lib/providerCatalog';
import {
  loadLocalDirectoryHandle,
  saveLocalDirectoryHandle,
} from '../lib/localFolderStore';
import { ProviderLogo } from './ProviderLogos';

interface Props {
  providerId: ConcreteProviderId | null;
  onClose: () => void;
  onConfirmConnect: (
    providerId: ConcreteProviderId,
    accountLabel: string,
    credentials: ProviderCredentials
  ) => void;
}

export function ProviderConnectModal({
  providerId,
  onClose,
  onConfirmConnect,
}: Props) {
  const [accountLabel, setAccountLabel] = useState('');
  const [webdavUrl, setWebdavUrl] = useState('https://cloud.example.com/remote.php/dav/files/user/Jivanlekh');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [folderName, setFolderName] = useState('Syncthing/JivanlekhVault');
  const [endpoint, setEndpoint] = useState('https://s3.amazonaws.com');
  const [bucket, setBucket] = useState('jivanlekh-vault');
  const [region, setRegion] = useState('ap-south-1');
  const [accessKeyId, setAccessKeyId] = useState('');
  const [secretAccessKey, setSecretAccessKey] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!providerId) return null;

  const providerName = getProviderName(providerId);

  const isComingSoon = isProviderComingSoon(providerId);

  const handlePickFolder = async () => {
    setErrorMsg(null);
    try {
      const picker = (
        window as unknown as {
          showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
        }
      ).showDirectoryPicker;
      if (!picker) {
        setErrorMsg('Directory picker is not supported in this browser.');
        return;
      }
      const dir = await picker();
      if (dir?.name) {
        const saved = await saveLocalDirectoryHandle('sync_local_folder', dir);
        if (!saved) {
          setErrorMsg('Failed to store folder permission in IndexedDB.');
          return;
        }
        setFolderName(dir.name);
      }
    } catch {
      // User dismissed picker
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (isComingSoon) {
      setErrorMsg(`${providerName} uploads are coming soon and not yet available.`);
      return;
    }
    let label = accountLabel.trim();
    const creds: ProviderCredentials = {};

    try {
      if (providerId === 'webdav') {
        creds.webdavUrl = webdavUrl.trim();
        creds.username = username.trim();
        creds.password = password;
        label = label || username.trim() || webdavUrl.trim();
      } else if (providerId === 'dropbox') {
        setVerifying(true);
        const { verifyDropboxToken } = await import('../lib/providers');
        const info = await verifyDropboxToken(accessToken);
        creds.accessToken = accessToken.trim();
        label = label || info.email || info.name || 'Dropbox App Folder';
      } else if (providerId === 'local_folder') {
        const handle = await loadLocalDirectoryHandle('sync_local_folder');
        if (!handle) {
          setErrorMsg(
            'Click Browse and choose a real folder on this device before connecting.'
          );
          return;
        }
        creds.folderName = handle.name || folderName.trim();
        label = label || handle.name || folderName.trim() || 'Syncthing Folder';
      } else if (providerId === 'mega') {
        creds.username = username.trim();
        creds.password = password;
        label = label || username.trim() || 'MEGA Drive';
      } else if (providerId === 's3') {
        creds.endpoint = endpoint.trim();
        creds.bucket = bucket.trim();
        creds.region = region.trim();
        creds.accessKeyId = accessKeyId.trim();
        creds.secretAccessKey = secretAccessKey;
        label = label || `${bucket.trim()} (${region.trim()})`;
      }

      creds.accountLabel = label;
      onConfirmConnect(providerId, label, creds);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : `Failed to verify ${providerName} credentials.`
      );
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl max-h-[90vh] flex flex-col">
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <ProviderLogo id={providerId} className="w-7 h-7" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Connect {providerName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Connect Modal"
            className="w-7.5 h-7.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="p-4 sm:p-5 space-y-3.5 overflow-y-auto flex-1"
        >
          {providerId === 'dropbox' && (
            <>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Dropbox App Folder Access Token
                </label>
                <input
                  type="password"
                  required
                  value={accessToken}
                  onChange={(e) => setAccessToken(e.target.value)}
                  placeholder="sl.B..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Account Display Label (optional)
                </label>
                <input
                  type="text"
                  value={accountLabel}
                  onChange={(e) => setAccountLabel(e.target.value)}
                  placeholder="Auto-detected from Dropbox"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </>
          )}

          {providerId === 'webdav' && (
            <>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  WebDAV / Nextcloud Server URL
                </label>
                <input
                  type="url"
                  required
                  value={webdavUrl}
                  onChange={(e) => setWebdavUrl(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Username
                  </label>
                  <input
                    type="text"
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    App Password
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </>
          )}

          {providerId === 'local_folder' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Sync Folder Path / Syncthing Directory
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  required
                  value={folderName}
                  onChange={(e) => setFolderName(e.target.value)}
                  className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => void handlePickFolder()}
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Browse
                </button>
              </div>
            </div>
          )}

          {providerId === 'mega' && (
            <>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  MEGA Account Email
                </label>
                <input
                  type="email"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="you@mega.nz"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Recovery / Session Key
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </>
          )}

          {providerId === 's3' && (
            <>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  S3 / MinIO Endpoint URL
                </label>
                <input
                  type="url"
                  required
                  value={endpoint}
                  onChange={(e) => setEndpoint(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Bucket Name
                  </label>
                  <input
                    type="text"
                    required
                    value={bucket}
                    onChange={(e) => setBucket(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Region
                  </label>
                  <input
                    type="text"
                    required
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Access Key ID
                  </label>
                  <input
                    type="text"
                    required
                    value={accessKeyId}
                    onChange={(e) => setAccessKeyId(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Secret Access Key
                  </label>
                  <input
                    type="password"
                    required
                    value={secretAccessKey}
                    onChange={(e) => setSecretAccessKey(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            </>
          )}

          {errorMsg && (
            <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="h-8.5 px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={verifying || isComingSoon}
              className="h-8.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {verifying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {isComingSoon
                ? 'Coming soon'
                : verifying
                  ? 'Verifying…'
                  : `Connect ${providerName}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
