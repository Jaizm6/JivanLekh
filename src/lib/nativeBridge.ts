/**
 * JivanOS Native Bridge & External 3rd-Party PDF / System Notification Helpers
 * - When compiled inside JivanOS Android / PC native shells, calls window.JivanOSBridge directly.
 * - In Web / PWA runtime, uses Web Notifications API, Web Share API, or clean external intent URLs
 *   without bundling any heavy internal PDF reader.
 */

export interface JivanOSNativeBridge {
  isNativeDesktop?: boolean;
  platform?: string;
  pinNoteNotification?: (payload: {
    noteId: string;
    title: string;
    body: string;
    pinnedAt: string;
  }) => Promise<boolean> | boolean;
  unpinNoteNotification?: (noteId: string) => Promise<boolean> | boolean;
  openExternalPdf?: (payload: {
    title: string;
    url?: string;
    mimeType?: string;
    mode?: string;
  }) => Promise<boolean> | boolean;
  openExternalUrl?: (url: string) => Promise<boolean> | boolean;
  consumeIncomingLink?: () => Promise<string | null>;
  onIncomingLink?: (cb: (url: string) => void) => () => void;
  getPlatformInfo?: () => Promise<{
    shell: string;
    platform: string;
    arch: string;
    version: string;
  }>;
  startGoogleOAuth?: (payload: {
    clientId: string;
    scopes: string[];
    loginHint?: string;
  }) => Promise<{ accessToken: string; expiresInSec?: number }>;
  onBeforeQuit?: (cb: () => void) => () => void;
}

declare global {
  interface Window {
    JivanOSBridge?: JivanOSNativeBridge;
  }
}

export async function pinNoteToSystemNotification(note: {
  id: string;
  title: string;
  plainPreview: string;
}): Promise<{ ok: boolean; channel: 'jivanos_native' | 'web_notification' | 'unsupported'; message: string }> {
  const cleanTitle = (note.title || 'Untitled Note').trim();
  const cleanBody =
    note.plainPreview.trim().slice(0, 180) || 'Pinned from JivanLekh';

  // 1. Check JivanOS Native Android/PC Bridge first
  if (typeof window !== 'undefined' && window.JivanOSBridge?.pinNoteNotification) {
    try {
      await window.JivanOSBridge.pinNoteNotification({
        noteId: note.id,
        title: cleanTitle,
        body: cleanBody,
        pinnedAt: new Date().toISOString(),
      });
      return {
        ok: true,
        channel: 'jivanos_native',
        message: 'Pinned to JivanOS persistent notification bar',
      };
    } catch {
      // fall through to Web Notification API
    }
  }

  // 2. Standard Web / PWA Notification API
  if (typeof window !== 'undefined' && 'Notification' in window) {
    try {
      let perm = Notification.permission;
      if (perm === 'default') {
        perm = await Notification.requestPermission();
      }
      if (perm === 'granted') {
        new Notification(`📌 ${cleanTitle}`, {
          body: cleanBody,
          tag: `jivanlekh-pin-${note.id}`,
          requireInteraction: true,
        });
        return {
          ok: true,
          channel: 'web_notification',
          message: 'Pinned to system notification tray',
        };
      }
      return {
        ok: false,
        channel: 'web_notification',
        message: 'Enable notification permission in browser/OS to pin notes',
      };
    } catch {
      return {
        ok: false,
        channel: 'unsupported',
        message: 'System notification pinning is blocked in this preview frame',
      };
    }
  }

  return {
    ok: false,
    channel: 'unsupported',
    message: 'Notifications are not supported in this environment',
  };
}

export type ExternalPdfReaderOptionId =
  | 'system_default'
  | 'android_intent'
  | 'google_viewer'
  | 'share_sheet'
  | 'download_copy';

export function launchExternalPdfTarget(params: {
  title: string;
  url?: string;
  file?: File;
  option: ExternalPdfReaderOptionId;
}): { ok: boolean; message: string } {
  const { title, url, file, option } = params;

  if (typeof window !== 'undefined' && window.JivanOSBridge?.openExternalPdf) {
    try {
      window.JivanOSBridge.openExternalPdf({
        title,
        url,
        mimeType: 'application/pdf',
        mode: option,
      });
      return { ok: true, message: 'Opened in JivanOS external PDF reader' };
    } catch {
      // fallback below
    }
  }

  const resolvedUrl =
    url || (file ? URL.createObjectURL(file) : '');

  if (option === 'share_sheet' && file && typeof navigator !== 'undefined' && navigator.share) {
    try {
      void navigator.share({
        title,
        files: [file],
      });
      return { ok: true, message: 'Opened OS 3rd-party app chooser' };
    } catch {
      // fallback
    }
  }

  if (!resolvedUrl) {
    return {
      ok: false,
      message: 'Attach or paste a PDF link/file first to open in a 3rd-party reader',
    };
  }

  let href = resolvedUrl;
  if (option === 'google_viewer' && /^https?:\/\//i.test(resolvedUrl)) {
    href = `https://docs.google.com/viewer?url=${encodeURIComponent(resolvedUrl)}&embedded=false`;
  } else if (option === 'android_intent' && /^https?:\/\//i.test(resolvedUrl)) {
    const stripped = resolvedUrl.replace(/^https?:\/\//i, '');
    const scheme = resolvedUrl.startsWith('https') ? 'https' : 'http';
    href = `intent://${stripped}#Intent;scheme=${scheme};type=application/pdf;action=android.intent.action.VIEW;end`;
  }

  const a = document.createElement('a');
  a.href = href;
  if (option === 'download_copy') {
    a.download = title.toLowerCase().endsWith('.pdf') ? title : `${title}.pdf`;
  } else {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);

  return {
    ok: true,
    message:
      option === 'download_copy'
        ? 'Downloaded PDF for your local 3rd-party PDF app'
        : 'Handed off to external PDF reader',
  };
}
