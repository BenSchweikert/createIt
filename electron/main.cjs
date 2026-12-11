// Electron shell for createIt: serves the production web build from the bundled `web/` folder
// over a privileged `app://` scheme (module workers, WebAssembly and IndexedDB need a real origin;
// file:// would break them) and opens it in a single window.
'use strict';

const { app, BrowserWindow, Menu, net, protocol, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const SCHEME = 'app';
const HOST = 'createit';
const ROOT = path.join(__dirname, 'web');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

async function serve(request) {
  const { pathname } = new URL(request.url);
  const relative = decodeURIComponent(pathname).replace(/^\/+/, '') || 'index.html';
  const file = path.normalize(path.join(ROOT, relative));
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return new Response('Forbidden', { status: 403 });
  const response = await net.fetch(pathToFileURL(file).toString()).catch(() => null);
  if (!response || !response.ok) return new Response('Not found', { status: 404 });
  const type = TYPES[path.extname(file).toLowerCase()];
  const headers = new Headers(response.headers);
  if (type) headers.set('Content-Type', type);
  return new Response(response.body, { status: 200, headers });
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'createIt',
    backgroundColor: '#1f2933',
    icon: path.join(ROOT, 'icon-512.png'),
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });

  // Links to other sites open in the system browser, never inside the app window.
  // Own pages (the licence notice) open in a plain app window.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(`${SCHEME}://${HOST}/`)) return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true } };
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith(`${SCHEME}://${HOST}/`)) {
      event.preventDefault();
      if (/^https?:/i.test(url)) shell.openExternal(url);
    }
  });
  window.webContents.on('before-input-event', (_event, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') window.webContents.toggleDevTools();
  });

  window.loadURL(`${SCHEME}://${HOST}/index.html`);
  return window;
}

// The app handles Ctrl+Z, Ctrl+S, ... itself, so no menu accelerators may swallow them. macOS
// still needs an app menu (Quit) and the clipboard roles for text fields.
function menu() {
  if (process.platform !== 'darwin') return null;
  return Menu.buildFromTemplate([
    { role: 'appMenu' },
    { label: 'Edit', submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { role: 'windowMenu' },
  ]);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [window] = BrowserWindow.getAllWindows();
    if (window) {
      if (window.isMinimized()) window.restore();
      window.focus();
    }
  });

  app.whenReady().then(() => {
    protocol.handle(SCHEME, serve);
    Menu.setApplicationMenu(menu());
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
