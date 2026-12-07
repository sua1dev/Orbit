'use strict';

const path = require('node:path');
const { BrowserWindow, ipcMain, nativeTheme } = require('electron');

const active = new Map();
const decisions = new Map();
ipcMain.on('orbit:site-decision', (event, choice) => {
  if (event.senderFrame !== event.sender.mainFrame || typeof choice !== 'boolean') return;
  decisions.get(event.sender.id)?.(choice);
});

function askToLeave(parent, { url, theme, color, signal } = {}) {
  if (!parent || parent.isDestroyed() || active.has(parent.id)) return Promise.resolve(false);
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise(resolve => {
    const channels = /^#[0-9a-f]{6}$/i.test(color || '') ? color.slice(1).match(/../g).map(hex => parseInt(hex, 16)) : [200, 216, 203];
    const spaceDark = channels[0] * .299 + channels[1] * .587 + channels[2] * .114 < 130;
    const dark = theme === 'dark' || (theme === 'system' ? nativeTheme.shouldUseDarkColors : theme !== 'light' && spaceDark);
    const child = new BrowserWindow({
      ...parent.getBounds(), parent, modal: true, frame: false, transparent: true, backgroundColor: '#00000000',
      show: false, skipTaskbar: true, resizable: false, minimizable: false, maximizable: false,
      webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true,
        preload: path.join(__dirname, '..', 'renderer', 'site-confirm-preload.cjs') },
    });
    const contentsId = child.webContents.id;
    let finished = false;
    const align = () => { if (!parent.isDestroyed() && !child.isDestroyed()) child.setBounds(parent.getBounds()); };
    const finish = choice => {
      if (finished) return;
      finished = true;
      active.delete(parent.id);
      decisions.delete(contentsId);
      signal?.removeEventListener('abort', cancel);
      parent.removeListener('move', align);
      parent.removeListener('resize', align);
      parent.removeListener('closed', cancel);
      if (!child.isDestroyed()) child.destroy();
      resolve(choice);
    };
    const cancel = () => finish(false);
    active.set(parent.id, child);
    decisions.set(contentsId, finish);
    signal?.addEventListener('abort', cancel, { once: true });
    child.once('closed', cancel);
    parent.once('closed', cancel);
    parent.on('move', align);
    parent.on('resize', align);
    child.webContents.on('will-navigate', event => event.preventDefault());
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    let host = '';
    try { host = new URL(url).host; } catch {}
    child.loadFile(path.join(__dirname, '..', 'renderer', 'site-confirm.html'),
      { query: { host, theme: dark ? 'dark' : 'light' } }).then(() => {
      if (!finished && !child.isDestroyed()) { child.show(); child.focus(); }
    }).catch(cancel);
  });
}

module.exports = { askToLeave };
