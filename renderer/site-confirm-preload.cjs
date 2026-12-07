const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('siteDecision', Object.freeze({
  choose: choice => ipcRenderer.send('orbit:site-decision', choice === true),
}));
