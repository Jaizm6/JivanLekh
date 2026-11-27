import React from 'react';
import type { ConcreteProviderId } from '../types/jivanlekh';
import {
  Cloud,
  Database,
  FolderSync,
  HardDrive,
  Send,
  Server,
} from 'lucide-react';

export function ProviderLogo({
  id,
  className = '',
}: {
  id: ConcreteProviderId;
  className?: string;
}) {
  const baseClass = `w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${className}`.trim();

  switch (id) {
    case 'jivanlekh_cloud':
      return (
        <div
          className={`${baseClass} bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400`}
        >
          <Cloud className="w-4.5 h-4.5" />
        </div>
      );
    case 'gdrive':
      return (
        <div
          className={`${baseClass} bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800`}
        >
          <svg viewBox="0 0 24 24" className="w-4.5 h-4.5" aria-hidden="true">
            <path fill="#4285F4" d="M8.5 3h7l5.5 9.5-3.5 6H6.5L3 12.5 8.5 3z" opacity="0.15" />
            <path fill="#0F9D58" d="M8.5 3L3 12.5l3.5 6L12 9 8.5 3z" />
            <path fill="#4285F4" d="M21 12.5H10l-3.5 6h11l3.5-6z" />
            <path fill="#F4B400" d="M15.5 3h-7L14 12.5h7L15.5 3z" />
          </svg>
        </div>
      );
    case 'dropbox':
      return (
        <div
          className={`${baseClass} bg-sky-50 dark:bg-sky-950/40 border-sky-200 dark:border-sky-800 text-sky-600 dark:text-sky-400`}
        >
          <svg viewBox="0 0 24 24" className="w-4.5 h-4.5 fill-current" aria-hidden="true">
            <path d="M6 2L1 5.5 6 9l5-3.5L6 2zm12 0l-5 3.5L18 9l5-3.5L18 2zM1 12.5L6 16l5-3.5L6 9l-5 3.5zm17-3.5l-5 3.5L18 16l5-3.5L18 9zM6 17.5L11 21l5-3.5-5-3.5-5 3.5z" />
          </svg>
        </div>
      );
    case 'telegram':
      return (
        <div
          className={`${baseClass} bg-cyan-50 dark:bg-cyan-950/40 border-cyan-200 dark:border-cyan-800 text-cyan-600 dark:text-cyan-400`}
        >
          <Send className="w-4 h-4" />
        </div>
      );
    case 'webdav':
      return (
        <div
          className={`${baseClass} bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400`}
        >
          <Server className="w-4 h-4" />
        </div>
      );
    case 'local_folder':
      return (
        <div
          className={`${baseClass} bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400`}
        >
          <FolderSync className="w-4.5 h-4.5" />
        </div>
      );
    case 'mega':
      return (
        <div
          className={`${baseClass} bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 font-display font-bold text-xs`}
        >
          M
        </div>
      );
    case 's3':
      return (
        <div
          className={`${baseClass} bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300`}
        >
          <Database className="w-4 h-4" />
        </div>
      );
    default:
      return (
        <div
          className={`${baseClass} bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600`}
        >
          <HardDrive className="w-4 h-4" />
        </div>
      );
  }
}
