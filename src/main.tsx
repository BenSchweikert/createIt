import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { bootstrap } from './app/bootstrap';
import { ModuleContext } from './core/moduleContext';
import { AppProvider } from './shell/context';
import { Shell } from './shell/Shell';
import './shell/styles.css';

const root = createRoot(document.getElementById('root')!);

bootstrap()
  .then((app) => {
    root.render(
      <StrictMode>
        <I18nextProvider i18n={app.i18n}>
          <AppProvider value={app}>
            <ModuleContext.Provider value={app.commandContext}>
              <Shell />
            </ModuleContext.Provider>
          </AppProvider>
        </I18nextProvider>
      </StrictMode>,
    );
  })
  .catch((error: unknown) => {
    console.error(error);
    root.render(<pre className="fatal">{String(error)}</pre>);
  });

// Installable app that works offline (PWA): the service worker exists only in production builds
// served over http(s); the desktop app (app://) has its files locally and needs none.
if (import.meta.env.PROD && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((error: unknown) => console.warn('createIt: offline mode unavailable', error));
  });
}
