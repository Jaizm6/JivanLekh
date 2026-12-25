/**
 * JivanOS Native Bridge Preload Script for Windows, Linux, and macOS Desktop Apps
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('JivanOSBridge', {
  isNativeDesktop: true,
  platform: process.platform,
  pinNoteNotification: (payload) => ipcRenderer.invoke('jivanos:pin-note', payload),
  unpinNoteNotification: (noteId) => ipcRenderer.invoke('jivanos:unpin-note', noteId),
  openExternalPdf: (payload) => ipcRenderer.invoke('jivanos:open-external-pdf', payload),
  openExternalUrl: (url) => ipcRenderer.invoke('jivanos:open-external-url', url),
  consumeIncomingLink: () => ipcRenderer.invoke('jivanos:consume-incoming-link'),
  onIncomingLink: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, url) => callback(url);
    ipcRenderer.on('jivanos:incoming-link', handler);
    return () => {
      ipcRenderer.removeListener('jivanos:incoming-link', handler);
    };
  },
  getPlatformInfo: () => ipcRenderer.invoke('jivanos:get-platform-info'),
  startGoogleOAuth: (payload) => ipcRenderer.invoke('jivanos:google-oauth', payload),
  onBeforeQuit: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = () => callback();
    ipcRenderer.on('jivanos:before-quit', handler);
    return () => {
      ipcRenderer.removeListener('jivanos:before-quit', handler);
    };
  },
});
