/**
 * Direct User-Owned Google OAuth Adapter (No Firebase SDK)
 * - Web / PWA: Google Identity Services (https://accounts.google.com/gsi/client)
 * - Android Native (Capacitor): @codetrix-studio/capacitor-google-auth / GoogleAuth plugin
 * - Stores OAuth access tokens strictly in memory (never localStorage/sessionStorage).
 */

import type { JivanOSNativeBridge } from './nativeBridge';

export const GOOGLE_DRIVE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.file',
] as const;

export interface GoogleAccountSession {
  email: string;
  displayName: string;
  accessToken: string;
  expiresAtMs: number;
}

interface GisTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
  scope?: string;
}

interface GisTokenClient {
  requestAccessToken: (overrideConfig?: {
    prompt?: '' | 'none' | 'consent' | 'select_account';
    hint?: string;
  }) => void;
}

interface CapacitorGoogleAuthPlugin {
  initialize?: (options?: {
    clientId?: string;
    scopes?: string[];
    grantOfflineAccess?: boolean;
  }) => Promise<void>;
  signIn: () => Promise<{
    email?: string;
    displayName?: string;
    name?: string;
    authentication?: {
      accessToken?: string;
      idToken?: string;
    };
  }>;
  refresh?: () => Promise<{
    accessToken?: string;
  }>;
  signOut?: () => Promise<void>;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: GisTokenResponse) => void;
            error_callback?: (err: { type?: string; message?: string }) => void;
            include_granted_scopes?: boolean;
          }) => GisTokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
      Plugins?: {
        GoogleAuth?: CapacitorGoogleAuthPlugin;
      };
    };
  }
}

export type { JivanOSNativeBridge };

export function getGoogleWebClientId(): string {
  return (import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID || '').trim();
}

export function getGoogleAndroidClientId(): string {
  return (import.meta.env.VITE_GOOGLE_ANDROID_CLIENT_ID || '').trim();
}

// In-memory only OAuth token cache
let cachedSession: GoogleAccountSession | null = null;
let gisLoadPromise: Promise<void> | null = null;
let capacitorInitialized = false;

export function getGoogleAccessToken(): string | null {
  if (!cachedSession) return null;
  if (Date.now() >= cachedSession.expiresAtMs - 30_000) {
    return null;
  }
  return cachedSession.accessToken;
}

export function getCachedGoogleSession(): GoogleAccountSession | null {
  if (!cachedSession) return null;
  if (Date.now() >= cachedSession.expiresAtMs - 30_000) {
    return null;
  }
  return cachedSession;
}

export function clearGoogleAccessToken(): void {
  cachedSession = null;
}

function isCapacitorAndroidNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = window.Capacitor;
  if (!cap?.Plugins?.GoogleAuth) return false;
  if (typeof cap.isNativePlatform === 'function') {
    return cap.isNativePlatform();
  }
  return cap.getPlatform?.() === 'android';
}

function isElectronDesktopNative(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    window.JivanOSBridge?.isNativeDesktop &&
      typeof window.JivanOSBridge.startGoogleOAuth === 'function'
  );
}

async function loadGoogleIdentityServicesScript(): Promise<void> {
  if (typeof window === 'undefined') {
    throw new Error('Google Sign-In is only available in a browser or app runtime.');
  }
  if (window.google?.accounts?.oauth2?.initTokenClient) {
    return;
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gisLoadPromise = null;
          reject(new Error('Failed to load Google Identity Services script.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(
        new Error(
          'Unable to load Google Identity Services. Check your internet connection.'
        )
      );
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

async function fetchGoogleUserInfo(
  accessToken: string
): Promise<{ email: string; displayName: string }> {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      return { email: 'Google Account', displayName: 'Google User' };
    }
    const json = (await res.json()) as { email?: string; name?: string };
    return {
      email: json.email || 'Google Account',
      displayName: json.name || json.email || 'Google User',
    };
  } catch {
    return { email: 'Google Account', displayName: 'Google User' };
  }
}

async function connectViaCapacitorNative(
  interactive: boolean
): Promise<GoogleAccountSession> {
  const plugin = window.Capacitor?.Plugins?.GoogleAuth;
  if (!plugin) {
    throw new Error('Capacitor GoogleAuth plugin is not available.');
  }
  const webClientId = getGoogleWebClientId();
  if (!webClientId) {
    throw new Error(
      'Missing VITE_GOOGLE_WEB_CLIENT_ID. Configure it in .env.local / CI environment.'
    );
  }

  if (!capacitorInitialized && plugin.initialize) {
    await plugin.initialize({
      clientId: webClientId,
      scopes: [...GOOGLE_DRIVE_SCOPES],
      grantOfflineAccess: true,
    });
    capacitorInitialized = true;
  }

  if (!interactive && plugin.refresh) {
    try {
      const refreshed = await plugin.refresh();
      if (refreshed?.accessToken) {
        const info = await fetchGoogleUserInfo(refreshed.accessToken);
        const session: GoogleAccountSession = {
          email: info.email,
          displayName: info.displayName,
          accessToken: refreshed.accessToken,
          expiresAtMs: Date.now() + 50 * 60 * 1000,
        };
        cachedSession = session;
        return session;
      }
    } catch {
      // Fall through to signIn only if interactive
      if (!interactive) {
        throw new Error('Google Drive authorization expired — tap Sync to reconnect.');
      }
    }
  }

  const user = await plugin.signIn();
  const token = user?.authentication?.accessToken;
  if (!token) {
    throw new Error(
      'Google Sign-In did not return an access token with Drive permissions.'
    );
  }
  const session: GoogleAccountSession = {
    email: user.email || 'Google Account',
    displayName: user.displayName || user.name || user.email || 'Google User',
    accessToken: token,
    expiresAtMs: Date.now() + 50 * 60 * 1000,
  };
  cachedSession = session;
  return session;
}

async function connectViaElectronDesktop(
  loginHint?: string
): Promise<GoogleAccountSession> {
  const startOAuth = window.JivanOSBridge?.startGoogleOAuth;
  if (!startOAuth) {
    throw new Error('Desktop Google OAuth bridge is unavailable.');
  }
  const webClientId = getGoogleWebClientId();
  if (!webClientId) {
    throw new Error(
      'Missing VITE_GOOGLE_WEB_CLIENT_ID in environment configuration.'
    );
  }
  const res = await startOAuth({
    clientId: webClientId,
    scopes: [...GOOGLE_DRIVE_SCOPES],
    loginHint,
  });
  const accessToken = res?.accessToken;
  if (!accessToken) {
    throw new Error('Google Sign-In did not return an access token.');
  }
  const expiresInSec = Number(res.expiresInSec) || 3500;
  const info = await fetchGoogleUserInfo(accessToken);
  const session: GoogleAccountSession = {
    email: info.email,
    displayName: info.displayName,
    accessToken,
    expiresAtMs: Date.now() + expiresInSec * 1000,
  };
  cachedSession = session;
  return session;
}

async function connectViaGoogleIdentityServices(
  interactive: boolean,
  loginHint?: string
): Promise<GoogleAccountSession> {
  const webClientId = getGoogleWebClientId();
  if (!webClientId) {
    throw new Error(
      'Missing VITE_GOOGLE_WEB_CLIENT_ID in environment configuration.'
    );
  }

  await loadGoogleIdentityServicesScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2?.initTokenClient) {
    throw new Error('Google Identity Services OAuth2 client failed to initialize.');
  }

  const tokenResp = await new Promise<GisTokenResponse>((resolve, reject) => {
    let settled = false;
    const client = oauth2.initTokenClient({
      client_id: webClientId,
      scope: GOOGLE_DRIVE_SCOPES.join(' '),
      include_granted_scopes: true,
      callback: (response) => {
        if (settled) return;
        settled = true;
        if (response.error) {
          reject(
            new Error(
              response.error_description ||
                `Google authorization failed (${response.error}).`
            )
          );
          return;
        }
        resolve(response);
      },
      error_callback: (err) => {
        if (settled) return;
        settled = true;
        if (err?.type === 'popup_closed') {
          reject(
            new Error(
              'Google sign-in popup was closed. If Google shows an unverified app notice, click "Continue" on the bottom-left to proceed.'
            )
          );
        } else if (err?.type === 'popup_failed_to_open') {
          reject(
            new Error(
              'Sign-in popup was blocked by your browser — please allow popups and try again.'
            )
          );
        } else {
          reject(new Error(err?.message || 'Google OAuth request cancelled.'));
        }
      },
    });

    client.requestAccessToken({
      prompt: interactive ? 'select_account' : '',
      ...(loginHint ? { hint: loginHint } : {}),
    });
  });

  const accessToken = tokenResp.access_token;
  if (!accessToken) {
    throw new Error(
      'Google did not grant an access token. Please allow Drive permissions.'
    );
  }

  const expiresInSec = Number(tokenResp.expires_in) || 3500;
  const info = await fetchGoogleUserInfo(accessToken);
  const session: GoogleAccountSession = {
    email: info.email,
    displayName: info.displayName,
    accessToken,
    expiresAtMs: Date.now() + expiresInSec * 1000,
  };
  cachedSession = session;
  return session;
}

export async function connectGoogleAccount(
  loginHint?: string
): Promise<GoogleAccountSession> {
  if (isCapacitorAndroidNative()) {
    return connectViaCapacitorNative(true);
  }
  if (isElectronDesktopNative()) {
    return connectViaElectronDesktop(loginHint);
  }
  return connectViaGoogleIdentityServices(true, loginHint);
}

export async function ensureGoogleAccessToken(
  interactive: boolean,
  loginHint?: string
): Promise<string | null> {
  const existing = getGoogleAccessToken();
  if (existing) return existing;

  if (!interactive) {
    return null;
  }

  if (isCapacitorAndroidNative()) {
    const session = await connectViaCapacitorNative(true);
    return session.accessToken;
  }

  if (isElectronDesktopNative()) {
    const session = await connectViaElectronDesktop(loginHint);
    return session.accessToken;
  }

  const session = await connectViaGoogleIdentityServices(true, loginHint);
  return session.accessToken;
}

export async function disconnectGoogleAccount(): Promise<void> {
  const tokenToRevoke = cachedSession?.accessToken;
  cachedSession = null;

  if (isCapacitorAndroidNative()) {
    try {
      await window.Capacitor?.Plugins?.GoogleAuth?.signOut?.();
    } catch {
      // ignore native signOut errors
    }
    return;
  }

  if (tokenToRevoke && typeof window !== 'undefined') {
    try {
      window.google?.accounts?.oauth2?.revoke(tokenToRevoke);
    } catch {
      // ignore revoke errors
    }
  }
}
