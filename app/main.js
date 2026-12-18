'use strict';
const { app, BrowserWindow, ipcMain, desktopCapturer, session, screen, globalShortcut, clipboard, safeStorage, Menu } = require('electron');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { parseCode, validateServer, validateIce } = require('./security');
const { PairingStore } = require('./pairing-store');
const { SessionClient } = require('./session-client');
const { validClipboard } = require('./clipboard-policy');
const { ExitGesture } = require('./gesture');
const { createInput } = require('./input');
const { createHostIndicator } = require('./host-indicator');
app.setName('BeignetRCD');
app.setAppUserModelId('com.beignetrcd.desktop');
const smoke = process.argv.includes('--self-test');
const preview = process.argv.includes('--ui-preview') && !app.isPackaged;
if ((smoke || preview) && !app.isPackaged) {
  app.setPath('userData', path.join(__dirname, '..', '.smoke-profile'));
  app.setPath('crashDumps', path.join(__dirname, '..', '.smoke-profile', 'crashes'));
}
let win, state = null, native, keyTimer, watchdog, pairingStore, indicator, starting = false;
const gesture = new ExitGesture();
function tell(type, payload) { if (win && !win.isDestroyed()) win.webContents.send('event', { type, payload }); }
function trusted(e) { if (!win || e.sender !== win.webContents || e.senderFrame !== win.webContents.mainFrame) throw new Error('Untrusted caller.'); }
function validPeer(token){
  if(!state || token!==state.client?.peerToken || !state.client?.codec?.ready)return false;
  if(Date.now()>=state.client.expiresAt){stop('The pairing code expired.');return false;}
  return true;
}
function stop(reason = 'Disconnected.') {
  const old = state; state = null;
  indicator?.hide();
  if (old?.client) { old.client.removeAllListeners(); old.client.close(); }
  if (native) native.release();
  globalShortcut.unregisterAll(); gesture.reset();
  clearInterval(keyTimer); clearInterval(watchdog);
  if (win && !win.isDestroyed()) { win.setFullScreen(false); win.setSkipTaskbar(false); tell('ended', reason); }
}
function exitPressed() {
  if (!state || state.role !== 'viewer' || !state.connected || !win.isFocused()) return;
  if (gesture.press(performance.now())) stop('Disconnected with double Ctrl + Esc.');
  else tell('release');
}
function registerExit() {
  if (!state || state.role !== 'viewer' || !state.connected) return;
  clearInterval(keyTimer);
  globalShortcut.unregister('Control+Escape');
  if (!globalShortcut.register('Control+Escape', exitPressed)) { stop('Ctrl + Esc could not be reserved. Close the application using that shortcut and reconnect.'); return; }
  globalShortcut.unregister('Control+Alt+L');
  globalShortcut.register('Control+Alt+L',()=>{if(state?.role==='viewer' && state.connected && win.isFocused())tell('confirm-lock');});
  keyTimer = setInterval(() => { if (!native.isDown(27)) gesture.release(); }, 15);
}
app.whenReady().then(async () => {
  pairingStore = new PairingStore(path.join(app.getPath('userData'),'host-pairing.bin'), {
    encrypt: async value => {
      if (!await safeStorage.isAsyncEncryptionAvailable()) throw new Error('Windows secure storage is unavailable. The pairing code cannot be saved.');
      return await safeStorage.encryptStringAsync(value);
    },
    decrypt: async value => (await safeStorage.decryptStringAsync(value)).result
  });
  native = createInput();
  indicator = createHostIndicator({ BrowserWindow, screen, Menu, ipcMain, onDisconnect: () => {
    stop('Remote control stopped on the host.');
    if (win && !win.isDestroyed()) { win.restore(); win.show(); }
  }});
  win = new BrowserWindow({ width: 1030, height: 810, minWidth: 780, minHeight: 660, frame: smoke, show: !preview,
    backgroundColor: '#0b1018', autoHideMenuBar: true, title: 'BeignetRCD', icon: path.join(__dirname, 'assets', 'app.ico'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false, devTools: false, autoplayPolicy:'no-user-gesture-required' }
  });
  win.removeMenu();
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  session.defaultSession.setPermissionRequestHandler(
  (wc, permission, callback, details) => {
    const screenCapture =
      permission === 'display-capture' ||
      (permission === 'media' &&
        Array.isArray(details?.mediaTypes) &&
        details.mediaTypes.length === 0);

    callback(
      wc === win.webContents &&
      state?.role === 'host' &&
      screenCapture
    );
  }
);
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      if (request.frame !== win.webContents.mainFrame || state?.role !== 'host') return callback({});
      const primary = String(screen.getPrimaryDisplay().id);
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
      const source = sources.find(s => s.display_id === primary);
      if (!source) throw new Error('Primary display unavailable.');
      callback({ video: source, ...(request.audioRequested && state.audio ? {audio:'loopback'} : {}) });
    } catch { callback({}); }
  });
  win.on('closed', () => { stop(); win = null; });
  win.on('blur', () => { tell('release'); globalShortcut.unregisterAll(); clearInterval(keyTimer); gesture.reset(); });
  win.on('focus', registerExit);
  win.webContents.on('render-process-gone', () => stop('The viewer stopped unexpectedly.'));
  win.webContents.on('before-input-event', (event, input) => {
    if (state?.role !== 'viewer' || !state.connected) return;
    if (input.key === 'Escape' && input.control) { event.preventDefault(); if (input.type === 'keyDown' && !input.isAutoRepeat) exitPressed(); return; }
    if (['keyDown', 'keyUp'].includes(input.type)) { event.preventDefault(); tell('key', { type: 'key', code: input.code, down: input.type === 'keyDown' }); }
  });
  ipcMain.handle('start', async (e, config) => {
    trusted(e);
    if (state || starting) throw new Error('Stop the current session first.');
    if (!config || !['host', 'viewer'].includes(config.role)) throw new Error('Choose host or viewer.');
    const url = validateServer(config.server), iceServers = validateIce(config.ice);
    starting = true;
    try {
      const grant = config.role === 'host' ? await pairingStore.get() : null;
      const code = grant ? grant.code : String(config.code).trim();
      const client = new SessionClient({url,role:config.role,key:parseCode(code),expiresAt:grant?.expiresAt});
      const current = {role:config.role,code,client,audio:config.audio===true,clipboard:config.clipboard===true,connected:false,lastInput:Date.now(),rateStart:Date.now(),inputCount:0};
      state = current;
      client.on('reset',()=>{
        if(state!==current)return;
        current.connected=false; indicator.hide(); native.release();clearInterval(watchdog);tell('reset-peer');
      });
      client.on('waiting',message=>{if(state===current)tell('waiting',message);});
      client.on('ready',payload=>{if(state===current)tell('ready',payload);});
      client.on('signal',payload=>{if(state===current)tell('signal',payload);});
      client.on('ended',message=>{if(state===current)stop(message);});
      await client.start();
      return {code,role:config.role,iceServers,expiresAt:grant?.expiresAt};
    } catch(error) { stop(error.message);throw error; }
    finally { starting=false; }
  });
  ipcMain.handle('signal', (e, token, payload) => {
    trusted(e); if (!state) return false;
    if (JSON.stringify(payload).length > 180000) throw new Error('Signal too large.');
    return state.client.signal(token,payload);
  });
  ipcMain.handle('connected', async (e, token) => {
    trusted(e); if (!validPeer(token) || state.connected) return false;
    if (state.connecting) return false;
    const current = state;
    current.connecting = true;
    if (state.role === 'host') {
      try {
        if (!await indicator.show() || state !== current || !validPeer(token)) return false;
      } catch { if (state === current) stop('The host indicator could not open.'); return false; }
      finally { current.connecting = false; }
    } else current.connecting = false;
    state.connected = true; state.lastInput = Date.now();
    if (state.role === 'viewer') { if(win.isMinimized()) win.restore(); win.setSkipTaskbar(false); win.show(); win.setFullScreen(true); win.focus(); registerExit(); }
    else {
      win.minimize();
      watchdog = setInterval(() => {
        if (!state) return;
        if (Date.now() - state.lastInput > 2000) native.release();
        if (Date.now() - state.lastInput > 10000) state.client.dropPeer('The viewer stopped responding.');
      }, 500);
    }
    return true;
  });
  ipcMain.on('input', (e, token, data) => {
    trusted(e); if (!validPeer(token) || state.role !== 'host' || !state.connected) return;
    if (Date.now() - state.rateStart > 1000) { state.rateStart = Date.now(); state.inputCount = 0; }
    if (++state.inputCount > 1500) return state.client.dropPeer('Remote input exceeded the session limit.');
    state.lastInput = Date.now();
    if(data?.type==='lock') {
      native.release();
      try { native.lock();state.client.dropPeer('The host was locked. Unlock it locally before reconnecting.'); } catch(error) { state.client.dropPeer(error.message); }
      return;
    }
    try { native.apply(data); } catch (err) { state.client.dropPeer(err.message); }
  });
  ipcMain.handle('clipboard-read',(e,token)=>{
    trusted(e);if(!validPeer(token) || !state.connected || !state.clipboard)return null;
    const text=clipboard.readText();return validClipboard(text)?text:null;
  });
  ipcMain.handle('clipboard-write',(e,token,text)=>{
    trusted(e);if(!validPeer(token) || !state.connected || !state.clipboard || !validClipboard(text))return false;
    clipboard.writeText(text);return true;
  });
  ipcMain.handle('peer-failed',(e,token,reason)=>{trusted(e);if(state && token===state.client.peerToken)state.client.dropPeer(String(reason).slice(0,250));});
  ipcMain.handle('revoke',async e=>{trusted(e);if(state?.role==='viewer')throw Error('Only the host can revoke its code.');stop();await pairingStore.revoke();tell('ended','Pairing code revoked. Start sharing to create a new one.');});
  ipcMain.handle('stop', e => { trusted(e); stop(); });
  ipcMain.handle('copy', e => { trusted(e); if (state?.role === 'host') clipboard.writeText(state.code); });
  ipcMain.handle('window', (e, action) => { trusted(e); if (action === 'close') win.close(); else if (action === 'minimize') win.minimize(); });
  if (smoke) {
    console.log('Windows input bridge loaded; Escape state:', native.isDown(27));
    const shortcutAvailable = globalShortcut.register('Control+Escape', () => {});
    console.log('Ctrl+Escape reservation:', shortcutAvailable);
    globalShortcut.unregisterAll();
    if (!shortcutAvailable) throw new Error('Ctrl+Escape could not be reserved on this Windows session.');
    state = { role: 'host', audio:true };
    ipcMain.handle('smoke-secure-storage',async e=>{
      trusted(e);const message='BeignetRCD secure-storage diagnostic';
      const encrypted=await safeStorage.encryptStringAsync(message);
      if((await safeStorage.decryptStringAsync(encrypted)).result!==message)throw Error('Windows secure-storage round trip failed.');
      return true;
    });
    ipcMain.handle('smoke-native-typing',e=>{
      trusted(e);if(!native.isForeground(win.getNativeWindowHandle()))throw Error('Keep the diagnostic window focused for the typing check.');
      native.apply({type:'text',text:'BeignetRCD typing test'});return true;
    });
    ipcMain.handle('smoke-result', async (e, result) => {
      trusted(e);
      console.log(JSON.stringify(result));
      const destination=path.join(app.getPath('userData'),'diagnostics.json');
      require('node:fs').mkdirSync(path.dirname(destination),{recursive:true});
      require('node:fs').writeFileSync(destination,JSON.stringify({...result,version:app.getVersion(),recordedAt:new Date().toISOString()},null,2));
      return destination;
    });
    await win.loadFile(path.join(__dirname, 'smoke.html'));
  } else {
    await win.loadFile(path.join(__dirname, 'index.html'));
    if (preview) {
      await win.webContents.executeJavaScript('document.fonts.ready');
      await new Promise(resolve => setTimeout(resolve, 350));
      const image = await win.webContents.capturePage();
      require('node:fs').writeFileSync(path.join(__dirname, '..', 'preview.png'), image.toPNG());
      app.exit(0);
    }
  }
}).catch(error => { console.error(error); app.exit(1); });
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => { if (native) native.release(); globalShortcut.unregisterAll(); });

