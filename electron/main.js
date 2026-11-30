/* ASCII Garden desktop shell.
   One simulation runs here; every monitor gets a borderless window that renders its slice of
   the shared pond, so fish swim seamlessly from one screen to the next.
   Modes: "wallpaper" (behind desktop icons, ignores input) and "interact" (on top, toolbar). */
const { app, BrowserWindow, screen, ipcMain, Tray, Menu, nativeImage, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const { createSim } = require('../web/js/sim.js');
const winWallpaper = require('./winwallpaper.js');
const Keys = require('../web/js/keys.js');
const ASSETS = path.join(__dirname, '..', 'assets');

const STATE_FILE = path.join(app.getPath('userData'), 'pond.json');
const CONFIG_FILE = path.join(app.getPath('userData'), 'config.json');
const START_INTERACT = process.argv.includes('--interact');

let sim, tray, windows = [], mode = START_INTERACT ? 'interact' : 'wallpaper', paused = false;
let uiState = { tool: 'feed', plant: 'lily', fish: 'kohaku', wild: 'greenfrog', selected: null, brush: 'water', brushSize: 80, netMode: 'skim', gear: 'aerator' };
let saveTimer = null, menuWin = null, capturing = false, failedKeys = [];
let config = loadConfig();

function loadConfig() {
  const d = Keys.defaults();
  try {
    const c = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    for (const scope of ['global', 'local']) for (const k of Object.keys(d[scope])) if (c.hotkeys && c.hotkeys[scope] && typeof c.hotkeys[scope][k] === 'string') d[scope][k] = c.hotkeys[scope][k];
  } catch (e) { /* first run */ }
  return { hotkeys: d };
}
function saveConfig() {
  try { fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true }); fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2)); } catch (e) { console.error('config save failed', e); }
}

// `electron . --quit` asks a running instance to save and exit (used by run.bat before updating)
const QUIT_REQUEST = process.argv.includes('--quit');
const gotLock = app.requestSingleInstanceLock();
if (!gotLock || QUIT_REQUEST) app.quit();
app.on('second-instance', (_e, argv) => {
  if (argv.includes('--quit')) app.quit();
  else showMenu();
});

// ASCII_GARDEN_DISPLAYS="x,y,w,h;x,y,w,h" fakes a monitor layout (development / testing).
function getDisplays() {
  const fake = process.env.ASCII_GARDEN_DISPLAYS;
  if (fake) return fake.split(';').map((r, i) => { const [x, y, width, height] = r.split(',').map(Number); return { id: i + 1, bounds: { x, y, width, height } }; });
  return screen.getAllDisplays();
}
function primaryId() { return process.env.ASCII_GARDEN_DISPLAYS ? 1 : screen.getPrimaryDisplay().id; }

function displayRects() {
  return getDisplays().map((d) => ({ x: d.bounds.x, y: d.bounds.y, w: d.bounds.width, h: d.bounds.height }));
}

function loadState() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); } catch (e) { return null; }
}
function saveState() {
  if (!sim) return;
  try {
    fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
    const tmp = STATE_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(sim.serialize()));
    fs.renameSync(tmp, STATE_FILE);
  } catch (e) { console.error('save failed', e); }
}
function scheduleSave() { clearTimeout(saveTimer); saveTimer = setTimeout(saveState, 1500); }

function broadcast(ch, data) {
  for (const w of windows) if (!w.isDestroyed() && w.webContents && !w.webContents.isLoading()) w.webContents.send(ch, data);
}

// ------------------------------------------------------------------ windows
function closeWindows() {
  const old = windows; windows = [];
  for (const w of old) if (!w.isDestroyed()) w.destroy();
}

function createWindows() {
  closeWindows();
  const wallpaper = mode === 'wallpaper';
  for (const d of getDisplays()) {
    const b = d.bounds;
    const opts = {
      x: b.x, y: b.y, width: b.width, height: b.height, show: false, frame: false, backgroundColor: '#03141c',
      skipTaskbar: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
      hasShadow: false, enableLargerThanScreen: true, title: 'ASCII Garden', focusable: !wallpaper, alwaysOnTop: !wallpaper,
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false },
    };
    if (wallpaper && process.platform !== 'win32') opts.type = 'desktop';
    const win = new BrowserWindow(opts);
    const search = new URLSearchParams({ x: b.x, y: b.y, w: b.width, h: b.height, mode }).toString();
    win.loadFile(path.join(__dirname, '..', 'web', 'index.html'), { search });
    win.once('ready-to-show', () => {
      if (win.isDestroyed()) return;
      win.setBounds(b);
      if (wallpaper) {
        if (process.platform === 'win32' && !winWallpaper.attach(win, d)) win.setAlwaysOnTop(false);
        if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(true);
        win.showInactive();
      } else {
        win.setAlwaysOnTop(true, 'screen-saver');
        win.show();
        if (d.id === primaryId()) win.focus();
      }
    });
    win.on('closed', () => { windows = windows.filter((w) => w !== win); });
    windows.push(win);
  }
}

function setMode(m) {
  if (m === mode && windows.length) return;
  mode = m;
  createWindows();
  buildTray();
}

let displayTimer = null;
function onDisplaysChanged() {
  clearTimeout(displayTimer);
  displayTimer = setTimeout(() => { sim.setRects(displayRects()); createWindows(); }, 600);
}

// ------------------------------------------------------------------ tray & settings menu
function buildTray() {
  if (!tray) {
    tray = new Tray(nativeImage.createFromPath(path.join(ASSETS, 'tray.png'))); // tray@2x.png is picked up automatically
    tray.setToolTip('ASCII Garden - click for settings');
    tray.on('click', () => toggleMenu());
    tray.on('right-click', () => tray.popUpContextMenu(Menu.buildFromTemplate([
      { label: 'Settings...', click: () => showMenu() },
      { label: mode === 'interact' ? 'Return to wallpaper' : 'Interact with pond', click: () => toggleInteract() },
      { label: 'Pause animation', type: 'checkbox', checked: paused, click: () => togglePause() },
      { type: 'separator' },
      { label: 'Quit ASCII Garden', click: () => app.quit() },
    ])));
  }
}

function menuState() {
  const snap = sim.snapshot(), w = sim.worldInfo();
  return {
    settings: { ...sim.settings }, hotkeys: config.hotkeys, failed: failedKeys, mode, paused, version: app.getVersion(), platform: process.platform,
    login: process.platform === 'linux' ? false : app.getLoginItemSettings().openAtLogin,
    stats: { fish: w.fish.length, plants: w.plants.length, animals: snap.crit.length / 11 },
    eco: snap.eco, tutorial: w.tutorial,
  };
}
function pushMenuState() { if (menuWin && !menuWin.isDestroyed() && menuWin.isVisible()) menuWin.webContents.send('menu:state', menuState()); }

function createMenu() {
  menuWin = new BrowserWindow({
    width: 660, height: 640, show: false, frame: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false,
    skipTaskbar: true, alwaysOnTop: true, backgroundColor: '#020c0f', title: 'ASCII Garden settings', icon: path.join(ASSETS, 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  menuWin.loadFile(path.join(__dirname, '..', 'web', 'menu.html'));
  menuWin.on('blur', () => { if (!capturing && menuWin && !menuWin.webContents.isDevToolsOpened()) menuWin.hide(); });
  menuWin.on('closed', () => { menuWin = null; });
}
function showMenu() {
  if (!menuWin) createMenu();
  const pt = screen.getCursorScreenPoint(), wa = screen.getDisplayNearestPoint(pt).workArea, [w, h] = menuWin.getSize();
  menuWin.setPosition(Math.round(wa.x + (wa.width - w) / 2), Math.round(wa.y + (wa.height - h) / 2));
  menuWin.setAlwaysOnTop(true, 'screen-saver');
  menuWin.show(); menuWin.moveTop(); menuWin.focus();
  menuWin.webContents.send('menu:show');
  pushMenuState();
}
function toggleMenu() { if (menuWin && menuWin.isVisible()) menuWin.hide(); else showMenu(); }

// ------------------------------------------------------------------ hotkeys & actions
function toggleInteract() { setMode(mode === 'wallpaper' ? 'interact' : 'wallpaper'); pushMenuState(); }
function togglePause() { paused = !paused; pushMenuState(); }
function feedCentre() { const r = getDisplays().find((d) => d.id === primaryId()).bounds; sim.command({ type: 'feed', x: r.x + r.width / 2, y: r.y + r.height / 2, count: 10 }); }
function cycleTheme() { const T = ['auto', 'day', 'dusk', 'night']; sim.command({ type: 'settings', patch: { theme: T[(T.indexOf(sim.settings.theme) + 1) % T.length] } }); }
const GLOBAL_ACTIONS = { menu: toggleMenu, interact: toggleInteract, pause: togglePause, feed: feedCentre, theme: cycleTheme };

function registerGlobals() {
  globalShortcut.unregisterAll();
  failedKeys = [];
  if (capturing) return;
  for (const [id, combo] of Object.entries(config.hotkeys.global)) {
    if (!combo || !GLOBAL_ACTIONS[id]) continue;
    let ok = false;
    try { ok = globalShortcut.register(combo, GLOBAL_ACTIONS[id]); } catch (e) { ok = false; }
    if (!ok) failedKeys.push(id);
  }
}
function sendKeys(target) { (target ? [target] : windows.map((w) => w.webContents)).forEach((wc) => { if (wc && !wc.isDestroyed()) wc.send('pond:keys', config.hotkeys.local); }); }

// ------------------------------------------------------------------ simulation loop
function startLoop() {
  const DT = 1 / 60;
  let last = process.hrtime.bigint(), acc = 0, lastVersion = -1, lastSaveT = 0, lastTerrain = -1;
  setInterval(() => {
    const now = process.hrtime.bigint();
    const speed = sim.settings.simSpeed || 1;
    acc = Math.min(acc + Math.min(0.25, Number(now - last) / 1e9) * speed, DT * speed * 12); last = now;
    if (paused) { acc = 0; return; }
    while (acc >= DT) { sim.step(DT); acc -= DT; }
    if (sim.version !== lastVersion) {
      lastVersion = sim.version;
      const withT = sim.terrainVersion !== lastTerrain; lastTerrain = sim.terrainVersion;
      broadcast('pond:world', sim.worldInfo(withT)); scheduleSave(); pushMenuState();
    }
    broadcast('pond:snap', sim.snapshot());
    if (sim.time - lastSaveT > 60) { lastSaveT = sim.time; saveState(); }
  }, 1000 / 60);
}

// ------------------------------------------------------------------ ipc
const TOOLS = ['feed', 'touch', 'plant', 'fish', 'wild', 'select', 'remove', 'shape', 'net', 'gear'];
ipcMain.on('pond:ready', (e) => { e.sender.send('pond:world', sim.worldInfo(true)); e.sender.send('pond:ui', uiState); sendKeys(e.sender); });
ipcMain.on('pond:openMenu', () => showMenu());
// settings menu
ipcMain.on('menu:ready', (e) => e.sender.send('menu:state', menuState()));
ipcMain.on('menu:close', () => menuWin && menuWin.hide());
ipcMain.on('menu:set', (_e, patch) => sim.command({ type: 'settings', patch }));
ipcMain.on('menu:capture', (_e, on) => { capturing = !!on; registerGlobals(); });
ipcMain.on('menu:action', (_e, id) => {
  if (id === 'interact') { if (menuWin) menuWin.hide(); toggleInteract(); }
  else if (id === 'paused') togglePause();
  else if (id === 'feed') feedCentre();
  else if (id === 'login' && process.platform !== 'linux') app.setLoginItemSettings({ openAtLogin: !app.getLoginItemSettings().openAtLogin });
  else if (id === 'clearPlants') sim.command({ type: 'clearPlants' });
  else if (id === 'guide') { sim.command({ type: 'tutorial', action: 'start' }); if (mode !== 'interact') { if (menuWin) menuWin.hide(); toggleInteract(); } }
  else if (/^scenario:(neglected|established)(-(pond|stream|mixed))?$/.test(id)) { const [sc, hb] = id.slice(9).split('-'); sim.command({ type: 'reset', scenario: sc, habitat: hb }); }
  else if (/^preset:(small|medium|large|full)$/.test(id)) sim.command({ type: 'terrainPreset', size: id.slice(7) });
  else if (id === 'clearStreams') sim.command({ type: 'clearStreams' });
  else if (id === 'reset') sim.command({ type: 'reset' });
  else if (id === 'resetKeys') { config.hotkeys = Keys.defaults(); saveConfig(); registerGlobals(); sendKeys(); }
  else if (id === 'quit') app.quit();
  pushMenuState();
});
ipcMain.handle('menu:hotkey', (_e, scope, id, combo) => {
  if (!['global', 'local'].includes(scope) || !(id in config.hotkeys[scope]) || typeof combo !== 'string') return { error: 'invalid hotkey' };
  if (combo) { // one action per combo within a scope
    for (const k of Object.keys(config.hotkeys[scope])) if (k !== id && config.hotkeys[scope][k] === combo) config.hotkeys[scope][k] = '';
  }
  config.hotkeys[scope][id] = combo;
  saveConfig();
  if (scope === 'global') registerGlobals(); else sendKeys();
  pushMenuState();
  return scope === 'global' && failedKeys.includes(id) ? { error: combo + ' is already used by another app' } : { ok: true };
});
ipcMain.on('pond:cmd', (_e, c) => sim.command(c));
ipcMain.on('pond:done', () => setMode('wallpaper'));
ipcMain.on('pond:ui', (_e, p) => {
  if (!p || typeof p !== 'object') return;
  if (TOOLS.includes(p.tool)) uiState.tool = p.tool;
  if (typeof p.plant === 'string') uiState.plant = p.plant;
  if (typeof p.fish === 'string') uiState.fish = p.fish;
  if (typeof p.wild === 'string') uiState.wild = p.wild;
  if (typeof p.brush === 'string') uiState.brush = p.brush;
  if (p.netMode === 'skim' || p.netMode === 'vacuum') uiState.netMode = p.netMode;
  if (['aerator', 'filter', 'uv', 'drift'].includes(p.gear)) uiState.gear = p.gear;
  if (typeof p.brushSize === 'number' && p.brushSize >= 16 && p.brushSize <= 600) uiState.brushSize = p.brushSize;
  if ('selected' in p) uiState.selected = typeof p.selected === 'number' ? p.selected : null;
  broadcast('pond:ui', uiState);
});

app.whenReady().then(() => {
  if (!gotLock || QUIT_REQUEST) return;
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  const saved = loadState();
  sim = createSim({ rects: displayRects(), state: saved });
  if (!saved || sim._state.firstRun) mode = 'interact'; // first start: show the stream / pond chooser
  startLoop();
  createWindows();
  buildTray();
  registerGlobals();
  setInterval(pushMenuState, 1000);
  if (process.env.ASCII_GARDEN_CAPTURE) setTimeout(() => { showMenu(); capturing = true; }, 3000); // keep it open for the capture
  if (process.env.ASCII_GARDEN_CAPTURE) setTimeout(async () => { // test hook: screenshot every window, then quit
    for (const [i, w] of windows.entries()) fs.writeFileSync(path.join(process.env.ASCII_GARDEN_CAPTURE, `win${i}.png`), (await w.webContents.capturePage()).toPNG());
    if (menuWin) fs.writeFileSync(path.join(process.env.ASCII_GARDEN_CAPTURE, 'menu.png'), (await menuWin.webContents.capturePage()).toPNG());
    app.quit();
  }, 5000);
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, onDisplaysChanged);
});

app.on('window-all-closed', () => { /* keep running in the tray; windows are recreated on mode changes */ });
app.on('will-quit', () => { if (!sim) return; globalShortcut.unregisterAll(); saveState(); closeWindows(); winWallpaper.refreshDesktop(); });
