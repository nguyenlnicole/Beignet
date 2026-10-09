'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desk', {
  start: config => ipcRenderer.invoke('start', config),
  signal: (token,payload) => ipcRenderer.invoke('signal', token,payload),
  connected: token => ipcRenderer.invoke('connected',token),
  input: (token,payload) => ipcRenderer.send('input',token,payload),
  peerFailed: (token,reason) => ipcRenderer.invoke('peer-failed',token,reason),
  revoke: () => ipcRenderer.invoke('revoke'),
  readClipboard: token => ipcRenderer.invoke('clipboard-read',token),
  writeClipboard: (token,text) => ipcRenderer.invoke('clipboard-write',token,text),
  stop: () => ipcRenderer.invoke('stop'),
  copy: () => ipcRenderer.invoke('copy'),
  window: action => ipcRenderer.invoke('window', action),
  events: listener => ipcRenderer.on('event', (_event, message) => listener(message)),
  smokeResult: result => ipcRenderer.invoke('smoke-result', result)
  ,smokeStorage:()=>ipcRenderer.invoke('smoke-secure-storage')
  ,smokeType:()=>ipcRenderer.invoke('smoke-native-typing')
});
