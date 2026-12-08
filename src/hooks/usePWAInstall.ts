import { useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type JivanRuntimeShell =
  | 'jivanos_desktop'
  | 'capacitor_android'
  | 'pwa_standalone'
  | 'web_browser';

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [runtimeShell, setRuntimeShell] = useState<JivanRuntimeShell>('web_browser');

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const isNativeDesktop = Boolean(
      (window as unknown as { JivanOSBridge?: { isNativeDesktop?: boolean } }).JivanOSBridge
        ?.isNativeDesktop
    );
    const isCapacitorNative = Boolean(
      window.Capacitor?.isNativePlatform?.() || window.Capacitor?.getPlatform?.() === 'android'
    );
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    if (isNativeDesktop) {
      setRuntimeShell('jivanos_desktop');
      setIsInstalled(true);
    } else if (isCapacitorNative) {
      setRuntimeShell('capacitor_android');
      setIsInstalled(true);
    } else if (isStandalone) {
      setRuntimeShell('pwa_standalone');
      setIsInstalled(true);
    } else {
      setRuntimeShell('web_browser');
      setIsInstalled(false);
    }

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setRuntimeShell('pwa_standalone');
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async (): Promise<boolean> => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setRuntimeShell('pwa_standalone');
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    runtimeShell,
    install,
  };
}
