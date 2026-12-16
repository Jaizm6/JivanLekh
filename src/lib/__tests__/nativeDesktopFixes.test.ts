import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getAppLogoOption,
  resolvePublicAssetUrl,
} from '../appLogos';
import {
  clearGoogleAccessToken,
  connectGoogleAccount,
  getGoogleAccessToken,
} from '../googleAuth';

describe('Windows native desktop (Electron) title, asset path, and Google OAuth bridge fixes', () => {
  afterEach(() => {
    clearGoogleAccessToken();
    vi.restoreAllMocks();
    delete (window as unknown as { JivanOSBridge?: unknown }).JivanOSBridge;
  });

  it('index.html uses JivanLekh title and relative ./ asset paths for Electron file://', () => {
    const html = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
    expect(html).toContain('<title>JivanLekh</title>');
    expect(html).not.toContain('<title>JivanLekh-Next</title>');
    expect(html).toContain('href="./assets/aistudio/JivanLekh-Orange-Cream_27525b69.png"');
    expect(html).not.toContain('href="/assets/aistudio/');
  });

  it('resolvePublicAssetUrl resolves relative ./assets/... under file:// protocol', () => {
    const originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...originalLocation, protocol: 'file:' },
    });

    try {
      expect(
        resolvePublicAssetUrl('/assets/aistudio/JivanLekh-Orange-Cream_27525b69.png')
      ).toBe('./assets/aistudio/JivanLekh-Orange-Cream_27525b69.png');
      expect(getAppLogoOption('orange-cream').src).toBe(
        './assets/aistudio/JivanLekh-Orange-Cream_27525b69.png'
      );
    } finally {
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    }
  });

  it('uses Electron desktop loopback OAuth bridge when JivanOSBridge.startGoogleOAuth is present', async () => {
    const startGoogleOAuth = vi.fn().mockResolvedValue({
      accessToken: 'ya29.desktop-test-token',
      expiresInSec: 3600,
    });
    (window as unknown as { JivanOSBridge?: unknown }).JivanOSBridge = {
      isNativeDesktop: true,
      platform: 'win32',
      startGoogleOAuth,
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        email: 'user@example.com',
        name: 'Desktop User',
      }),
    } as Response);

    vi.stubEnv('VITE_GOOGLE_WEB_CLIENT_ID', 'test-client-id.apps.googleusercontent.com');
    const session = await connectGoogleAccount();

    expect(startGoogleOAuth).toHaveBeenCalledTimes(1);
    expect(startGoogleOAuth.mock.calls[0]?.[0]?.clientId).toBe(
      'test-client-id.apps.googleusercontent.com'
    );
    expect(session.accessToken).toBe('ya29.desktop-test-token');
    expect(session.email).toBe('user@example.com');
    expect(getGoogleAccessToken()).toBe('ya29.desktop-test-token');

    vi.unstubAllEnvs();
    fetchSpy.mockRestore();
  });
});
