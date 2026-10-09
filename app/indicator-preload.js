'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('hostIndicator', { openMenu: () => ipcRenderer.invoke('indicator-menu') });
