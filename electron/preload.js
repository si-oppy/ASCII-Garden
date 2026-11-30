const { contextBridge, ipcRenderer } = require('electron');

const plain = (s) => ({ t: s.t, v: s.v, fish: Array.from(s.fish), food: Array.from(s.food), rip: Array.from(s.rip), crit: Array.from(s.crit || []), deb: Array.from(s.deb || []), eco: s.eco, status: s.status, shk: Array.from(s.shk || []) });

// pond windows
contextBridge.exposeInMainWorld('pondHost', {
  cmd: (c) => ipcRenderer.send('pond:cmd', c),
  shareUi: (p) => ipcRenderer.send('pond:ui', p),
  done: () => ipcRenderer.send('pond:done'),
  ready: () => ipcRenderer.send('pond:ready'),
  openMenu: () => ipcRenderer.send('pond:openMenu'),
  onWorld: (fn) => ipcRenderer.on('pond:world', (_e, w) => fn(w)),
  onSnap: (fn) => ipcRenderer.on('pond:snap', (_e, s) => fn(plain(s))),
  onUi: (fn) => ipcRenderer.on('pond:ui', (_e, s) => fn(s)),
  onKeys: (fn) => ipcRenderer.on('pond:keys', (_e, k) => fn(k)),
});

// settings menu window
contextBridge.exposeInMainWorld('menuHost', {
  ready: () => ipcRenderer.send('menu:ready'),
  close: () => ipcRenderer.send('menu:close'),
  set: (patch) => ipcRenderer.send('menu:set', patch),
  action: (id) => ipcRenderer.send('menu:action', id),
  capture: (on) => ipcRenderer.send('menu:capture', on),
  setHotkey: (scope, id, combo) => ipcRenderer.invoke('menu:hotkey', scope, id, combo),
  onState: (fn) => ipcRenderer.on('menu:state', (_e, s) => fn(s)),
  onShow: (fn) => ipcRenderer.on('menu:show', () => fn()),
});
