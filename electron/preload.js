const { contextBridge, ipcRenderer } = require('electron');

const plain = (s) => ({ t: s.t, v: s.v, fish: Array.from(s.fish), food: Array.from(s.food), rip: Array.from(s.rip), crit: Array.from(s.crit || []) });

contextBridge.exposeInMainWorld('pondHost', {
  cmd: (c) => ipcRenderer.send('pond:cmd', c),
  shareUi: (p) => ipcRenderer.send('pond:ui', p),
  done: () => ipcRenderer.send('pond:done'),
  ready: () => ipcRenderer.send('pond:ready'),
  onWorld: (fn) => ipcRenderer.on('pond:world', (_e, w) => fn(w)),
  onSnap: (fn) => ipcRenderer.on('pond:snap', (_e, s) => fn(plain(s))),
  onUi: (fn) => ipcRenderer.on('pond:ui', (_e, s) => fn(s)),
});
