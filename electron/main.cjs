/**
 * JivanLekh Native Desktop Shell (Windows, Linux, macOS)
 * Powered by Electron + JivanOS Native Bridge
 */
const { app, BrowserWindow, ipcMain, Notification, shell, Menu, Tray, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const {
  extractDeepLinkFromArgv,
  isAllowedExternalHandoffUrl,
} = require('./deepLinkHelpers.cjs');

let mainWindow = null;
let tray = null;
const activePinnedNotifications = new Map();
let cancelActiveOAuth = null;
let pendingIncomingUrl = extractDeepLinkFromArgv(process.argv);

if (process.defaultApp && process.argv.length >= 2) {
  app.setAsDefaultProtocolClient('jivanlekh', process.execPath, [
    path.resolve(process.argv[1]),
  ]);
} else {
  app.setAsDefaultProtocolClient('jivanlekh');
}

function dispatchIncomingDeepLink(rawUrl) {
  const safeUrl = extractDeepLinkFromArgv([rawUrl]);
  if (!safeUrl) return false;
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    if (!mainWindow.webContents.isLoadingMainFrame()) {
      mainWindow.webContents.send('jivanos:incoming-link', safeUrl);
      return true;
    }
  }
  pendingIncomingUrl = safeUrl;
  return true;
}

function getIconPath() {
  const candidates = [
    path.join(__dirname, '../dist/assets/aistudio/JivanLekh-Orange-Cream_27525b69.png'),
    path.join(__dirname, '../public/assets/aistudio/JivanLekh-Orange-Cream_27525b69.png'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function createMainWindow() {
  const iconPath = getIconPath();

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 380,
    minHeight: 520,
    title: 'JivanLekh',
    icon: iconPath,
    autoHideMenuBar: true,
    backgroundColor: '#090d16',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const devServerUrl = process.env.ELECTRON_START_URL;
  const allowedOrigin = (() => {
    if (!devServerUrl) return null;
    try {
      return new URL(devServerUrl).origin;
    } catch {
      return null;
    }
  })();
  const distDir = path.resolve(__dirname, '../dist');

  function isHttpsUrl(rawUrl) {
    try {
      return new URL(String(rawUrl)).protocol === 'https:';
    } catch {
      return false;
    }
  }

  function isAllowedAppUrl(rawUrl) {
    try {
      const parsed = new URL(String(rawUrl));
      if (allowedOrigin) {
        return parsed.origin === allowedOrigin;
      }
      if (parsed.protocol === 'file:') {
        const targetPath = path.resolve(decodeURIComponent(parsed.pathname));
        // On Windows file URLs produce leading /C:/...
        const normalizedTarget =
          process.platform === 'win32' && /^\/[A-Za-z]:/.test(targetPath)
            ? path.resolve(targetPath.slice(1))
            : targetPath;
        return (
          normalizedTarget === path.join(distDir, 'index.html') ||
          normalizedTarget.startsWith(distDir + path.sep)
        );
      }
      return false;
    } catch {
      return false;
    }
  }

  // Open only https: external links in the OS browser; deny all other window opens
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isHttpsUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Block any off-origin navigation inside the Electron window
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedAppUrl(url)) {
      event.preventDefault();
      if (isHttpsUrl(url)) {
        shell.openExternal(url);
      }
    }
  });

  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else {
    const indexHtml = path.join(__dirname, '../dist/index.html');
    mainWindow.loadFile(indexHtml);
  }

  mainWindow.on('page-title-updated', (event) => {
    event.preventDefault();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setTitle('JivanLekh');
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function setupSystemTray() {
  try {
    const iconPath = getIconPath();
    if (!iconPath) return;
    const iconImg = nativeImage.createFromPath(iconPath).resize({ width: 18, height: 18 });
    tray = new Tray(iconImg);
    const contextMenu = Menu.buildFromTemplate([
      {
        label: 'Open JivanLekh Workspace',
        click: () => {
          if (!mainWindow) {
            createMainWindow();
          } else {
            mainWindow.show();
            mainWindow.focus();
          }
        },
      },
      { type: 'separator' },
      {
        label: 'Quit JivanLekh',
        click: () => {
          app.quit();
        },
      },
    ]);
    tray.setToolTip('JivanLekh — Local-First Note Workspace');
    tray.setContextMenu(contextMenu);
    tray.on('click', () => {
      if (!mainWindow) {
        createMainWindow();
      } else if (mainWindow.isVisible()) {
        mainWindow.focus();
      } else {
        mainWindow.show();
      }
    });
  } catch {
    // Tray not supported on some minimal Linux WM environments
  }
}

// IPC Handlers for JivanOS Native Bridge (window.JivanOSBridge)
ipcMain.handle('jivanos:pin-note', (_event, payload) => {
  try {
    if (!Notification.isSupported()) return false;
    const noteId = String(payload?.noteId || 'default');
    const title = String(payload?.title || 'Pinned Note');
    const body = String(payload?.body || 'Pinned from JivanLekh');

    const existing = activePinnedNotifications.get(noteId);
    if (existing) {
      existing.close();
    }

    const notif = new Notification({
      title: `📌 ${title}`,
      body,
      icon: getIconPath(),
      urgency: 'normal',
    });

    notif.on('click', () => {
      if (mainWindow) {
        mainWindow.show();
        mainWindow.focus();
      }
    });

    notif.show();
    activePinnedNotifications.set(noteId, notif);
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('jivanos:unpin-note', (_event, noteId) => {
  try {
    const existing = activePinnedNotifications.get(String(noteId));
    if (existing) {
      existing.close();
      activePinnedNotifications.delete(String(noteId));
    }
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('jivanos:open-external-pdf', async (_event, payload) => {
  try {
    const url = String(payload?.url || '');
    if (!url) return false;
    let parsed = null;
    try {
      parsed = new URL(url);
    } catch {
      parsed = null;
    }
    if (parsed && parsed.protocol === 'https:') {
      await shell.openExternal(url);
      return true;
    }
    if (parsed && parsed.protocol === 'http:') {
      return false;
    }
    if (url.startsWith('file://')) {
      await shell.openPath(url.replace(/^file:\/\//, ''));
      return true;
    }
    await shell.openPath(url);
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('jivanos:get-platform-info', () => {
  return {
    shell: 'jivanos-electron',
    platform: process.platform,
    arch: process.arch,
    version: app.getVersion(),
  };
});

ipcMain.handle('jivanos:consume-incoming-link', () => {
  const next = pendingIncomingUrl;
  pendingIncomingUrl = null;
  return next;
});

ipcMain.handle('jivanos:open-external-url', async (_event, rawUrl) => {
  try {
    if (!isAllowedExternalHandoffUrl(rawUrl)) return false;
    await shell.openExternal(String(rawUrl).trim());
    return true;
  } catch {
    return false;
  }
});

function listenLoopbackOnPreferredPort(server, ports) {
  return new Promise((resolve, reject) => {
    let idx = 0;
    const tryNext = () => {
      if (idx >= ports.length) {
        reject(new Error('Could not bind a local loopback port for Google Sign-In.'));
        return;
      }
      const port = ports[idx++];
      const onError = () => {
        server.removeListener('listening', onListening);
        tryNext();
      };
      const onListening = () => {
        server.removeListener('error', onError);
        const addr = server.address();
        resolve(typeof addr === 'object' && addr ? addr.port : port);
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, '127.0.0.1');
    };
    tryNext();
  });
}

function buildDesktopGoogleBridgeHtml(clientId, scopeStr, state, loginHint) {
  const safeClientId = JSON.stringify(String(clientId || ''));
  const safeScope = JSON.stringify(String(scopeStr || ''));
  const safeState = JSON.stringify(String(state || ''));
  const safeHint = JSON.stringify(String(loginHint || ''));

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Sign in to JivanLekh</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background:#f8fafc; color:#0f172a; margin:0; display:flex; align-items:center; justify-content:center; min-height:100vh; }
    .card { background:#fff; border:1px solid #e2e8f0; border-radius:16px; padding:28px; max-width:420px; width:90%; box-shadow:0 12px 32px rgba(15,23,42,.08); text-align:center; }
    h1 { font-size:18px; margin:0 0 8px; }
    p { font-size:13px; color:#475569; margin:0 0 18px; line-height:1.5; }
    button { background:#ea580c; color:#fff; border:0; border-radius:10px; padding:11px 18px; font-size:14px; font-weight:600; cursor:pointer; width:100%; }
    button:hover { background:#c2410c; }
    button:disabled { opacity:.6; cursor:default; }
    .status { font-size:12px; color:#64748b; margin-top:14px; word-break:break-word; }
    .err { color:#dc2626; }
    .ok { color:#059669; font-weight:600; }
  </style>
  <script src="https://accounts.google.com/gsi/client" async defer></script>
</head>
<body>
  <div class="card">
    <h1>Connect Google Drive to JivanLekh</h1>
    <p id="desc">Click below to choose your Google account in this browser. Your token is returned directly to JivanLekh on this PC.</p>
    <button id="btn" type="button">Continue with Google</button>
    <div id="status" class="status"></div>
  </div>
  <script>
    const CLIENT_ID = ${safeClientId};
    const SCOPE = ${safeScope};
    const STATE = ${safeState};
    const LOGIN_HINT = ${safeHint};
    const btn = document.getElementById('btn');
    const statusEl = document.getElementById('status');
    let sent = false;

    async function sendResult(payload) {
      if (sent) return;
      sent = true;
      await fetch('/oauth-finish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: STATE, ...payload })
      });
    }

    function runAuth() {
      const oauth2 = window.google && window.google.accounts && window.google.accounts.oauth2;
      if (!oauth2 || !oauth2.initTokenClient) {
        statusEl.textContent = 'Loading Google Sign-In... please click again in a moment.';
        return;
      }
      btn.disabled = true;
      statusEl.className = 'status';
      statusEl.textContent = 'Waiting for Google authorization popup...';
      try {
        const client = oauth2.initTokenClient({
          client_id: CLIENT_ID,
          scope: SCOPE,
          include_granted_scopes: true,
          callback: async (resp) => {
            if (resp && resp.access_token) {
              await sendResult({
                accessToken: resp.access_token,
                expiresInSec: Number(resp.expires_in) || 3500
              });
              document.getElementById('desc').textContent = 'Connected! You can close this browser tab and return to JivanLekh.';
              statusEl.className = 'status ok';
              statusEl.textContent = 'Google Drive connected.';
              btn.style.display = 'none';
              try { window.close(); } catch (_) {}
            } else {
              const msg = (resp && (resp.error_description || resp.error)) || 'Google authorization failed.';
              statusEl.className = 'status err';
              statusEl.textContent = msg;
              btn.disabled = false;
            }
          },
          error_callback: (err) => {
            btn.disabled = false;
            statusEl.className = 'status err';
            if (err && err.type === 'popup_failed_to_open') {
              statusEl.textContent = 'Popup was blocked — click "Continue with Google" again or allow popups for ' + window.location.origin;
            } else {
              statusEl.textContent = (err && err.message) || 'Authorization popup closed.';
            }
          }
        });
        client.requestAccessToken({
          prompt: 'select_account',
          ...(LOGIN_HINT ? { hint: LOGIN_HINT } : {})
        });
      } catch (e) {
        btn.disabled = false;
        statusEl.className = 'status err';
        statusEl.textContent = (e && e.message) || 'Failed to launch Google Sign-In.';
      }
    }

    btn.addEventListener('click', runAuth);
    window.addEventListener('beforeunload', () => {
      if (!sent && navigator.sendBeacon) {
        navigator.sendBeacon('/oauth-cancel', JSON.stringify({ state: STATE }));
      }
    });
  </script>
</body>
</html>`;
}

ipcMain.handle('jivanos:google-oauth', async (_event, payload) => {
  const clientId = String(payload?.clientId || '').trim();
  const scopes = Array.isArray(payload?.scopes) ? payload.scopes.map(String) : [];
  const loginHint = payload?.loginHint ? String(payload.loginHint) : '';
  if (!clientId) {
    throw new Error('Missing VITE_GOOGLE_WEB_CLIENT_ID in environment configuration.');
  }

  if (typeof cancelActiveOAuth === 'function') {
    cancelActiveOAuth('Replaced by a newer sign-in attempt.');
  }

  const state = crypto.randomBytes(24).toString('hex');
  const scopeStr = scopes.join(' ');

  return new Promise((resolve, reject) => {
    let settled = false;
    let timeoutId = null;

    const cleanup = () => {
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      cancelActiveOAuth = null;
      try {
        server.close();
      } catch {
        // ignore close error
      }
    };

    const finishResolve = (result) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
      }
      resolve(result);
    };

    const finishReject = (message) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(message));
    };

    cancelActiveOAuth = (reason) => finishReject(reason || 'Google sign-in cancelled.');

    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      if (req.method === 'GET' && reqUrl.pathname === '/oauth-bridge') {
        if (reqUrl.searchParams.get('state') !== state) {
          res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Invalid OAuth state.');
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(buildDesktopGoogleBridgeHtml(clientId, scopeStr, state, loginHint));
        return;
      }

      if (req.method === 'POST' && (reqUrl.pathname === '/oauth-finish' || reqUrl.pathname === '/oauth-cancel')) {
        let body = '';
        req.on('data', (chunk) => {
          if (body.length < 32768) body += chunk;
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(body || '{}');
            if (parsed.state !== state) {
              res.writeHead(403, { 'Content-Type': 'application/json' });
              res.end('{"ok":false}');
              return;
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end('{"ok":true}');
            if (reqUrl.pathname === '/oauth-cancel') {
              finishReject('Google sign-in window was closed.');
              return;
            }
            if (parsed.accessToken) {
              finishResolve({
                accessToken: String(parsed.accessToken),
                expiresInSec: Number(parsed.expiresInSec) || 3500,
              });
            } else {
              finishReject(String(parsed.error || 'Google authorization failed.'));
            }
          } catch {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end('{"ok":false}');
          }
        });
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    });

    listenLoopbackOnPreferredPort(server, [3000, 3001, 42813, 0])
      .then((port) => {
        timeoutId = setTimeout(() => {
          finishReject('Google sign-in timed out after 5 minutes.');
        }, 5 * 60 * 1000);
        const bridgeUrl = `http://localhost:${port}/oauth-bridge?state=${encodeURIComponent(state)}`;
        return shell.openExternal(bridgeUrl);
      })
      .catch((err) => {
        finishReject(err?.message || 'Unable to launch system browser for Google Sign-In.');
      });
  });
});

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, commandLine) => {
    const incoming = extractDeepLinkFromArgv(commandLine);
    if (incoming) {
      dispatchIncomingDeepLink(incoming);
    } else if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.on('open-url', (event, url) => {
    event.preventDefault();
    dispatchIncomingDeepLink(url);
  });

  app.whenReady().then(() => {
    createMainWindow();
    setupSystemTray();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });
}

app.on('before-quit', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    try {
      mainWindow.webContents.send('jivanos:before-quit');
    } catch {
      // Ignore if webContents is already torn down
    }
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
