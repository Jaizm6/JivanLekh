import React from 'react';
import type { ConcreteProviderId } from '../types/jivanlekh';
import {
  Cloud,
  CloudUpload,
  Database,
  FolderSync,
  HardDrive,
  Server,
  Shield,
} from 'lucide-react';

export const PROVIDER_PLAIN_NAMES: Record<ConcreteProviderId, string> = {
  gdrive: 'Google Drive',
  dropbox: 'Dropbox',
  webdav: 'WebDAV',
  local_folder: 'Local Folder',
  mega: 'MEGA',
  s3: 'S3 Storage',
};

export function ProviderLogo({
  id,
  className = '',
  showName = false,
}: {
  id: ConcreteProviderId;
  className?: string;
  showName?: boolean;
}) {
  const label = PROVIDER_PLAIN_NAMES[id] ?? 'Storage';
  const baseClass = `w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 ${className}`.trim();

  let icon: React.ReactNode;
  switch (id) {
    case 'gdrive':
      icon = <Cloud className="w-4 h-4" aria-hidden="true" />;
      break;
    case 'dropbox':
      icon = <CloudUpload className="w-4 h-4" aria-hidden="true" />;
      break;
    case 'webdav':
      icon = <Server className="w-4 h-4" aria-hidden="true" />;
      break;
    case 'local_folder':
      icon = <FolderSync className="w-4 h-4" aria-hidden="true" />;
      break;
    case 'mega':
      icon = <Shield className="w-4 h-4" aria-hidden="true" />;
      break;
    case 's3':
      icon = <Database className="w-4 h-4" aria-hidden="true" />;
      break;
    default:
      icon = <HardDrive className="w-4 h-4" aria-hidden="true" />;
      break;
  }

  const badge = (
    <div className={baseClass} title={label} aria-label={label}>
      {icon}
    </div>
  );

  if (!showName) {
    return badge;
  }

  return (
    <span className="inline-flex items-center gap-2 min-w-0">
      {badge}
      <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
        {label}
      </span>
    </span>
  );
}
