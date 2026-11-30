/* ASCII Garden desktop shell.
   One simulation runs here; every monitor gets a borderless window that renders its slice of
   the shared pond, so fish swim seamlessly from one screen to the next.
   Modes: "wallpaper" (behind desktop icons, ignores input) and "interact" (on top, toolbar). */
const { app, BrowserWindow, screen, ipcMain, Tray, Menu, nativeImage, globalShortcut } = require('electron');
const path = require('path');
const fs = require('fs');
const { createSim } = require('../web/js/sim.js');
const winWallpaper = require('./winwallpaper.js');

const HOTKEY = 'Alt+X';
const HOTKEY_FALLBACK = 'CommandOrControl+Alt+P'; // used only if another app already owns Alt+X
const STATE_FILE = path.join(app.getPath('userData'), 'pond.json');
const START_INTERACT = process.argv.includes('--interact');

let sim, tray, windows = [], mode = START_INTERACT ? 'interact' : 'wallpaper', paused = false;
let uiState = { tool: 'feed', plant: 'lily', fish: 'kohaku', wild: 'greenfrog', selected: null };
let saveTimer = null;

// `electron . --quit` asks a running instance to save and exit (used by run.bat before updating)
const QUIT_REQUEST = process.argv.includes('--quit');
const gotLock = app.requestSingleInstanceLock();
if (!gotLock || QUIT_REQUEST) app.quit();
app.on('second-instance', (_e, argv) => {
  if (argv.includes('--quit')) app.quit();
  else setMode(mode === 'wallpaper' ? 'interact' : 'wallpaper');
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

// ------------------------------------------------------------------ tray
function trayIcon() {
  const W = 16, buf = Buffer.alloc(W * W * 4);
  const art = [
    '................', '................', '................', '.....####.......', '...#######....##', '..#########..###',
    '.##.#####WW#####', '.##########W####', '.########WWW####', '..#########..###', '...#######....##', '.....####.......',
    '................', '................', '................', '................'];
  art.forEach((row, y) => [...row].forEach((c, x) => {
    const o = (y * W + x) * 4; // BGRA
    if (c === '#') { buf[o] = 40; buf[o + 1] = 120; buf[o + 2] = 245; buf[o + 3] = 255; }
    else if (c === 'W') { buf[o] = 235; buf[o + 1] = 240; buf[o + 2] = 245; buf[o + 3] = 255; }
  }));
  return nativeImage.createFromBitmap(buf, { width: W, height: W });
}

function buildTray() {
  if (!tray) { tray = new Tray(trayIcon()); tray.setToolTip('ASCII Garden'); tray.on('click', () => setMode(mode === 'wallpaper' ? 'interact' : 'wallpaper')); }
  const theme = sim.settings.theme;
  const setTheme = (t) => () => { sim.command({ type: 'settings', patch: { theme: t } }); buildTray(); };
  const menu = Menu.buildFromTemplate([
    { label: 'Interact with pond', type: 'checkbox', checked: mode === 'interact', accelerator: HOTKEY, click: () => setMode(mode === 'wallpaper' ? 'interact' : 'wallpaper') },
    { label: 'Pause animation', type: 'checkbox', checked: paused, click: (i) => { paused = i.checked; } },
    { label: 'Time of day', submenu: [
      { label: 'Auto (follow clock)', type: 'radio', checked: theme === 'auto', click: setTheme('auto') },
      { label: 'Day', type: 'radio', checked: theme === 'day', click: setTheme('day') },
      { label: 'Dusk', type: 'radio', checked: theme === 'dusk', click: setTheme('dusk') },
      { label: 'Night', type: 'radio', checked: theme === 'night', click: setTheme('night') }] },
    { label: 'Feed the fish', click: () => { const r = displayRects()[0]; sim.command({ type: 'feed', x: r.x + r.w / 2, y: r.y + r.h / 2, count: 10 }); } },
    ...(process.platform === 'linux' ? [] : [{ label: 'Start with system', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin,
      click: (i) => app.setLoginItemSettings({ openAtLogin: i.checked }) }]),
    { type: 'separator' },
    { label: 'Quit ASCII Garden', click: () => app.quit() },
  ]);
  tray.setContextMenu(menu);
}

// ------------------------------------------------------------------ simulation loop
function startLoop() {
  const DT = 1 / 60;
  let last = process.hrtime.bigint(), acc = 0, lastVersion = -1, lastSaveT = 0;
  setInterval(() => {
    const now = process.hrtime.bigint();
    acc += Math.min(0.25, Number(now - last) / 1e9); last = now;
    if (paused) { acc = 0; return; }
    while (acc >= DT) { sim.step(DT); acc -= DT; }
    if (sim.version !== lastVersion) { lastVersion = sim.version; broadcast('pond:world', sim.worldInfo()); scheduleSave(); }
    broadcast('pond:snap', sim.snapshot());
    if (sim.time - lastSaveT > 60) { lastSaveT = sim.time; saveState(); }
  }, 1000 / 60);
}

// ------------------------------------------------------------------ ipc
const TOOLS = ['feed', 'touch', 'plant', 'fish', 'wild', 'select', 'remove'];
ipcMain.on('pond:ready', (e) => { e.sender.send('pond:world', sim.worldInfo()); e.sender.send('pond:ui', uiState); });
ipcMain.on('pond:cmd', (_e, c) => sim.command(c));
ipcMain.on('pond:done', () => setMode('wallpaper'));
ipcMain.on('pond:ui', (_e, p) => {
  if (!p || typeof p !== 'object') return;
  if (TOOLS.includes(p.tool)) uiState.tool = p.tool;
  if (typeof p.plant === 'string') uiState.plant = p.plant;
  if (typeof p.fish === 'string') uiState.fish = p.fish;
  if (typeof p.wild === 'string') uiState.wild = p.wild;
  if ('selected' in p) uiState.selected = typeof p.selected === 'number' ? p.selected : null;
  broadcast('pond:ui', uiState);
});

app.whenReady().then(() => {
  if (!gotLock || QUIT_REQUEST) return;
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  sim = createSim({ rects: displayRects(), state: loadState() });
  startLoop();
  createWindows();
  buildTray();
  const toggle = () => setMode(mode === 'wallpaper' ? 'interact' : 'wallpaper');
  if (!globalShortcut.register(HOTKEY, toggle)) {
    console.warn(`[ascii-garden] ${HOTKEY} is taken by another app, using ${HOTKEY_FALLBACK}`);
    globalShortcut.register(HOTKEY_FALLBACK, toggle);
  }
  if (process.env.ASCII_GARDEN_CAPTURE) setTimeout(async () => { // test hook: screenshot every window, then quit
    for (const [i, w] of windows.entries()) fs.writeFileSync(path.join(process.env.ASCII_GARDEN_CAPTURE, `win${i}.png`), (await w.webContents.capturePage()).toPNG());
    app.quit();
  }, 5000);
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, onDisplaysChanged);
});

app.on('window-all-closed', () => { /* keep running in the tray; windows are recreated on mode changes */ });
app.on('will-quit', () => { if (!sim) return; globalShortcut.unregisterAll(); saveState(); closeWindows(); winWallpaper.refreshDesktop(); });
