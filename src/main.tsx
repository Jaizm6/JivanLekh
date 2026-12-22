import '@fontsource/caveat/500.css';
import '@fontsource/caveat/600.css';
import '@fontsource/caveat/700.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/400-italic.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import '@fontsource/dm-sans/700-italic.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/600.css';
import '@fontsource/plus-jakarta-sans/500.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/roboto-condensed/700.css';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { APP_VERSION } from './lib/appConfig';
import { appLog, installGlobalAppLogHooks, logAppStart } from './lib/appLog';
import { triggerSelfHeal } from './lib/selfHeal';
import './index.css';

if (typeof window !== 'undefined') {
  installGlobalAppLogHooks();
  void logAppStart(APP_VERSION);
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault?.();
    appLog.warn('app', 'PRELOAD_ERROR', 'Asset preload failed; running recovery');
    void triggerSelfHeal('stale_sw_or_asset');
  });
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const hostname = window.location.hostname;
  const isDevEnvironment =
    import.meta.env.DEV ||
    window.location.protocol === 'file:' ||
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname.startsWith('ais-dev-');

  window.addEventListener('load', () => {
    if (isDevEnvironment) {
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => Promise.all(registrations.map((reg) => reg.unregister())))
        .catch((err) => {
          appLog.debug('sw', 'SW_DEV_UNREGISTER_FAIL', err instanceof Error ? err.message : 'SW unregister skipped');
        });
      if ('caches' in window) {
        caches
          .keys()
          .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
          .catch((err) => {
            appLog.debug('sw', 'SW_CACHE_CLEAR_FAIL', err instanceof Error ? err.message : 'Cache clear skipped');
          });
      }
      return;
    }

    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        appLog.info('sw', 'SW_REGISTERED', 'Service worker registered');
        registration.update().catch((err) => {
          appLog.debug('sw', 'SW_UPDATE_FAIL', err instanceof Error ? err.message : 'SW update skipped');
        });
      })
      .catch((err) => {
        appLog.warn('sw', 'SW_REGISTER_FAIL', err instanceof Error ? err.message : 'Service worker registration failed');
      });
  });
}

