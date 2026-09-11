import React from 'react';
import ReactDOM from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import { I18nProvider } from './lib/i18n';
import { ThemeProvider } from './lib/theme';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Used once a week on a weak connection, so do not refetch opportunistically.
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 5 * 60 * 1000,
    },
  },
});

/**
 * The service worker, registered HERE and only here.
 *
 * vite-plugin-pwa used to inject this automatically. It stopped being allowed
 * to when ph.html appeared, because "automatically" means "into EVERY HTML
 * entry" — and the parent portal must not install an offline app shell onto
 * the phone of somebody who scanned a QR code once.
 *
 * Three lines of plain `navigator.serviceWorker`, not `virtual:pwa-register`:
 * that module pulls in workbox-window, which is a dependency the app does not
 * otherwise have and does not need. What it would buy is update
 * orchestration, and registerType 'prompt' means there is none to orchestrate
 * — a new worker waits and takes over on the next launch, which is the only
 * safe moment on a screen that may be holding unsynced attendance. This is
 * exactly what the injected registerSW.js used to do.
 *
 * PROD only: the worker is generated at build time, so in dev `/sw.js` is a
 * 404 that the browser reports as a registration failure on every reload.
 */
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Failure is not worth surfacing: a private window, a policy that blocks
    // workers, an insecure origin. The app works online regardless — offline
    // attendance is Dexie's job, not the service worker's.
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}

/**
 * Theme and language wrap EVERYTHING, including the install gate and the
 * login screen. Both are read before there is a user — a catechist choosing
 * English or dark mode should not have to sign in first to be understood,
 * and the iOS "add to Home Screen" page is the one screen some people will
 * ever see.
 */
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <I18nProvider>
        <QueryClientProvider client={queryClient}>
          <App />
        </QueryClientProvider>
      </I18nProvider>
    </ThemeProvider>
  </React.StrictMode>,
);
