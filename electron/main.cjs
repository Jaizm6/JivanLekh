/**
 * JivanLekh Native Desktop Shell (Windows, Linux, macOS)
 * Powered by Electron + JivanOS Native Bridge
 */
const { app, BrowserWindow, ipcMain, Notification, shell, Menu, Tray, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

let mainWindow = null;
let tray = null;
const activePinnedNotifications = new Map();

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
      sandbox: false,
    },
  });

  // Open external links in the user's default OS browser / handler
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('mailto:')) {
      shell.openExternal(url);
      return { action: 'deny' };
    }
    return { action: 'allow' };
  });

  const devServerUrl = process.env.ELECTRON_START_URL;
  if (devServerUrl) {
    mainWindow.loadURL(devServerUrl);
  } else {
    const indexHtml = path.join(__dirname, '../dist/index.html');
    mainWindow.loadFile(indexHtml);
  }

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
    if (url.startsWith('http://') || url.startsWith('https://')) {
      await shell.openExternal(url);
      return true;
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

app.whenReady().then(() => {
  createMainWindow();
  setupSystemTray();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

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
