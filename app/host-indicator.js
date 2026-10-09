'use strict';
const path = require('node:path');

// A separate window keeps the host's status available while setup is minimized.
function createHostIndicator({ BrowserWindow, screen, Menu, ipcMain, onDisconnect }) {
  let window = null;
  function openMenu(current) {
    if (window !== current || !current || current.isDestroyed()) return;
    Menu.buildFromTemplate([
      { label: 'BeignetRCD — Remote control active', enabled: false },
      { type: 'separator' },
      { label: 'Disconnect', click: () => { if (window === current) onDisconnect(); } }
    ]).popup({ window: current });
  }
  ipcMain.handle('indicator-menu', event => {
    if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) {
      throw new Error('Untrusted indicator caller.');
    }
    openMenu(window);
  });
  function hide() {
    const old = window;
    window = null;
    if (old && !old.isDestroyed()) old.destroy();
  }
  function failed(current) {
    if (window !== current) return;
    hide();
    onDisconnect();
  }
  async function show() {
    hide();
    const area = screen.getPrimaryDisplay().workArea;
    const current = new BrowserWindow({
      width: 144, height: 100, x: area.x + area.width - 160, y: area.y + 16,
      title: 'BeignetRCD — Remote control active', icon: path.join(__dirname, 'assets', 'app.ico'),
      frame: false, transparent: true, backgroundColor: '#00000000',
      alwaysOnTop: true, resizable: false, maximizable: false, minimizable: false,
      skipTaskbar: false, show: false, hasShadow: false,
      webPreferences: { preload: path.join(__dirname, 'indicator-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: false }
    });
    window = current;
    current.removeMenu();
    current.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    current.webContents.on('will-navigate', event => event.preventDefault());
    current.webContents.on('context-menu', () => openMenu(current));
    current.webContents.on('render-process-gone', () => failed(current));
    current.on('unresponsive', () => failed(current));
    current.on('closed', () => failed(current));
    try {
      await current.loadFile(path.join(__dirname, 'indicator.html'));
      if (window !== current || current.isDestroyed()) return false;
      current.showInactive();
      return true;
    } catch (error) { failed(current); throw error; }
  }
  return { show, hide };
}
module.exports = { createHostIndicator };
