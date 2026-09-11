import React from 'react';
import ReactDOM from 'react-dom/client';
import { ParentApp } from './ParentApp';
import '../index.css';

/**
 * NO ThemeProvider, NO I18nProvider, NO QueryClientProvider — and no service
 * worker registration either (see vite.config.ts).
 *
 * The theme still works: index.css defines the tokens against
 * `prefers-color-scheme`, and the inline script in ph.html applies a stored
 * choice before the first paint. What is missing is only the ABILITY TO
 * CHANGE it, which this page has no setting for.
 */
ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ParentApp />
  </React.StrictMode>,
);
