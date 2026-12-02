/* Regenerates README previews, interactive UI screenshots, and animated interaction GIFs in docs/.
   Uses Electron directly + docs/gif-encode.js (zero external dependencies).
   Usage:
     node_modules\.bin\electron docs/make-previews.js          (all PNGs + GIFs)
     node_modules\.bin\electron docs/make-previews.js scenes   (terrain & decor PNGs only)
     node_modules\.bin\electron docs/make-previews.js gifs     (new interaction GIFs + UI screens only) */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');
const { encodeGif } = require('./gif-encode.js');

const OUT = __dirname + '/';
const PAGE = path.join(__dirname, '..', 'web', 'index.html');
const MENU_PAGE = path.join(__dirname, '..', 'web', 'menu.html');
const ARG = process.argv[2] || 'all';

app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.commandLine.appendSwitch('disable-gpu-vsync');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Electron NativeImage.toBitmap() returns BGRA on Windows/little-endian -> convert to RGBA
function toRgba(img, targetW, targetH) {
  const im = targetW && targetH ? img.resize({ width: targetW, height: targetH, quality: 'good' }) : img;
  const sz = im.getSize();
  const bgra = im.toBitmap();
  const rgba = Buffer.allocUnsafe(bgra.length);
  for (let i = 0; i < bgra.length; i += 4) {
    rgba[i] = bgra[i + 2];     // R
    rgba[i + 1] = bgra[i + 1]; // G
    rgba[i + 2] = bgra[i];     // B
    rgba[i + 3] = 255;
  }
  return { width: sz.width, height: sz.height, rgba };
}

async function waitRaf(win) {
  await win.webContents.executeJavaScript('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
}

async function createWin(w, h) {
  const win = new BrowserWindow({
    x: -2600, y: 0, width: w, height: h, useContentSize: true,
    show: true, frame: false, skipTaskbar: true, focusable: false, enableLargerThanScreen: true,
    backgroundColor: '#03141c',
    webPreferences: { backgroundThrottling: false, contextIsolation: false, nodeIntegration: false },
  });
  win.setContentSize(w, h);
  await win.loadFile(PAGE);
  await win.webContents.executeJavaScript('localStorage.clear()');
  await win.reload();
  await sleep(500);
  win.webContents.on('console-message', (_e, lvl, m) => { if (lvl >= 3) console.error('WINERR:', m); });
  return win;
}

async function setupPond(win, mode, theme, opts = {}) {
  await win.webContents.executeJavaScript(`(() => {
    const P = window.__pond, s = P.sim, r = P.renderer;
    P.realTick = P.realTick || s.tick;
    s.tick = () => {};
    s.command({ type: 'chooseHabitat', habitat: ${JSON.stringify(opts.habitat || 'pond')} });
    s.command({ type: 'reset', scenario: ${JSON.stringify(opts.scenario || 'established')}, habitat: ${JSON.stringify(opts.habitat || 'pond')} });
    s.command({ type: 'settings', patch: { theme: ${JSON.stringify(theme)}, renderMode: ${JSON.stringify(mode)}, pixelSize: ${opts.pixelSize || 4}, fontSize: ${opts.fontSize || 12}, shadows: true, wakes: true, fireflies: true } });
    if (${!!opts.streams}) {
      s.command({ type: 'stream', pts: [30, Math.round(r.view.h * 0.65), Math.round(r.view.w * 0.28), Math.round(r.view.h * 0.58), Math.round(r.view.w * 0.55), Math.round(r.view.h * 0.62), Math.round(r.view.w * 0.8), Math.round(r.view.h * 0.55), r.view.w - 30, Math.round(r.view.h * 0.6)], w: 44 });
      for (const frac of [0.35, 0.58, 0.78]) s.command({ type: 'terrain', op: 'rock', x: Math.round(r.view.w * frac), y: Math.round(r.view.h * 0.59), r: 24 });
    }
    const warm = ${opts.warm != null ? opts.warm : 15};
    for (let i = 0; i < 60 * warm; i++) s.step(1 / 60);
    r.resetZoom && r.resetZoom(true);
    r.snaps = []; r.pushSnap(s.snapshot(), performance.now() / 1000);
    r.setWorld(s.worldInfo(true));
    document.getElementById('ui').classList.toggle('hidden', ${!opts.ui});
    const tu = document.getElementById('tutorial'); if (tu && ${!opts.ui}) tu.classList.add('hidden');
    const tc = document.getElementById('tool-cursor'); if (tc && ${!opts.ui}) tc.classList.add('hidden');
  })()`);
  await waitRaf(win);
}

async function setLabel(win, text) {
  await win.webContents.executeJavaScript(`(() => {
    let el = document.getElementById('demo-pill');
    if (!el) {
      el = document.createElement('div');
      el.id = 'demo-pill';
      el.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:80;padding:3px 9px;font:12px/1.3 "Cascadia Mono",Consolas,monospace;color:#ecfff8;background:rgba(4,18,24,0.88);border:2px solid #4fa096;box-shadow:0 2px 6px rgba(0,0,0,0.55);pointer-events:none;';
      document.body.appendChild(el);
    }
    if (${JSON.stringify(text)}) { el.textContent = ${JSON.stringify(text)}; el.style.display = 'block'; }
    else { el.style.display = 'none'; }
  })()`);
}

async function captureGifFrames(win, count, stepPerFrame, delayCs, clip, eachFrameJs, opts) {
  const frames = [];
  const outW = (opts && opts.outW) || (clip ? clip.width : null);
  const outH = (opts && opts.outH) || (clip ? clip.height : null);
  for (let i = 0; i < count; i++) {
    if (eachFrameJs) {
      await win.webContents.executeJavaScript(`((i) => { ${eachFrameJs} })(${i})`);
    }
    await win.webContents.executeJavaScript(`(() => {
      const P = window.__pond, s = P.sim, r = P.renderer;
      for (let k = 0; k < ${stepPerFrame}; k++) s.step(1 / 60);
      r.pushSnap(s.snapshot(), performance.now() / 1000);
      if (s.version !== window.__lastV) { window.__lastV = s.version; r.setWorld(s.worldInfo(true)); }
      r.snaps = [r.snaps[r.snaps.length - 1]];
      r.render(performance.now() / 1000);
    })()`);
    await waitRaf(win);
    const img = clip ? await win.webContents.capturePage(clip) : await win.webContents.capturePage();
    frames.push({ ...toRgba(img, outW, outH), delayCs });
  }
  return frames;
}

function writeGif(name, frames) {
  const buf = encodeGif(frames, frames[0].width, frames[0].height, { loop: 0 });
  fs.writeFileSync(OUT + name + '.gif', buf);
  console.log('gif', name + '.gif', Math.round(buf.length / 1024) + 'KB');
}

async function capturePng(win, name) {
  await win.webContents.executeJavaScript(`(() => {
    const P = window.__pond; P.renderer.render(performance.now() / 1000);
  })()`);
  await waitRaf(win);
  const img = await win.webContents.capturePage();
  fs.writeFileSync(OUT + name + '.png', img.toPNG());
  console.log('png', name + '.png');
}

async function run() {
  // 1. Standard 1400x800 PNGs & Hero GIFs
  if (ARG === 'all' || ARG === 'scenes') {
    const win = await createWin(1400, 800);
    for (const [mode, sfx] of [['ascii', ''], ['pixel', '-pixel']]) {
      // terrain example
      await setupPond(win, mode, 'day', { habitat: 'stream', scenario: 'established', warm: 2 });
      await win.webContents.executeJavaScript(`(() => {
        const s = window.__pond.sim, st = s._state, T = st.terrain;
        const dig = (op, x, y, r, n) => { for (let i = 0; i < (n || 1); i++) s.command({ type: 'terrain', op, x, y, r }); };
        let yc = 0; for (let y = 0; y < 800; y += 4) if (T.depthAt(900, y) > T.depthAt(900, yc)) yc = y;
        const up = yc > 400 ? -1 : 1, cy = yc + up * 360;
        for (let a = 0; a < 6.3; a += 0.12) dig('water', 900 + Math.cos(a) * 230, cy + Math.sin(a) * 110, 62, 3);
        for (let y = yc; up * (cy - y) > 0; y += up * 12) dig('water', 760, y, 50, 3);
        dig('deepen', 900, cy + 90 * up, 70, 6);
        for (let i = 0; i < 95; i++) s.step(1 / 60);
        for (const sp of ['dace', 'dace', 'chub', 'minnow', 'minnow']) s.command({ type: 'addFish', species: sp, x: 760, y: yc + up * 60 });
        window.__pond.renderer.setWorld(s.worldInfo(true));
        window.__pond.renderer.pushSnap(s.snapshot(), performance.now() / 1000);
      })()`);
      await capturePng(win, 'terrain' + sfx);

      // decor example
      await setupPond(win, mode, 'day', { habitat: 'pond', scenario: 'established', warm: 1 });
      await win.webContents.executeJavaScript(`(() => {
        const s = window.__pond.sim, st = s._state, T = st.terrain;
        s.command({ type: 'clearAll' }); s.command({ type: 'terrainPreset', size: 'large' });
        T.streams = []; T.rock.fill(0); T.recomputeFlow();
        const put = (species, x, y, size) => s.command({ type: 'plant', species, x, y, size });
        put('fallentree', 260, 160, 420); put('roots', 1250, 200, 160); put('brush', 980, 600, 140);
        put('boulder', 640, 430, 110); put('boulder', 720, 470, 80); put('limb', 420, 560, 180);
        for (const [x, y, z] of [[560, 300, 44], [600, 280, 34], [850, 340, 50], [880, 380, 30], [300, 420, 40]]) put('stone', x, y, z);
        for (const [x, y] of [[1050, 330], [1095, 360], [1140, 385]]) put('flagstone', x, y, 56);
        put('pebbles', 780, 250, 100); put('pebbles', 500, 660, 90);
        put('shrub', 90, 720, 120); put('shrub', 1330, 650, 110); put('shrub', 1340, 90, 100);
        put('lily', 870, 520, 70); put('lily', 920, 470, 60); put('cattail', 160, 600, 70); put('reed', 1200, 640, 80);
        s.command({ type: 'addCritter', species: 'slider', x: 640, y: 430 }); s.command({ type: 'addCritter', species: 'painted', x: 400, y: 200 });
        for (let k = 0; k < 3; k++) s.command({ type: 'addCritter', species: 'crawfish', x: 560 + k * 140, y: 330 });
        for (const sp of ['kohaku', 'shubunkin', 'ogon', 'chub', 'dace', 'dace', 'pumpkinseed']) s.command({ type: 'addFish', species: sp, x: 500 + Math.random() * 500, y: 380 + Math.random() * 180 });
        for (let i = 0; i < 60 * 20; i++) s.step(1 / 60);
        window.__pond.renderer.setWorld(s.worldInfo(true));
        window.__pond.renderer.pushSnap(s.snapshot(), performance.now() / 1000);
      })()`);
      await capturePng(win, 'decor' + sfx);

      if (ARG === 'all') {
        await setupPond(win, mode, 'day', { warm: 20 });
        await capturePng(win, 'day' + sfx);
        const clip = await win.webContents.executeJavaScript(`(() => {
          const f = window.__pond.renderer.lastFish;
          let x = 700, y = 400;
          if (f && f.length) { x = f[0].Q[0]; y = f[0].Q[1]; }
          return { x: Math.max(0, Math.min(1400 - 640, Math.round(x - 320))), y: Math.max(0, Math.min(800 - 360, Math.round(y - 180))), width: 640, height: 360 };
        })()`);
        const heroFrames = await captureGifFrames(win, 40, 5, 9, clip, null, { outW: 560, outH: 315 });
        writeGif('pond' + sfx, heroFrames);

        await setupPond(win, mode, 'night', { warm: 25 });
        await capturePng(win, 'night' + sfx);

        await setupPond(win, mode, 'day', { streams: true, warm: 20 });
        await capturePng(win, 'streams' + sfx);

        await setupPond(win, mode, 'day', { warm: 20 });
        await win.webContents.executeJavaScript(`(() => {
          const s = window.__pond.sim, st = s._state;
          for (let k = 0; k < 14; k++) s.command({ type: 'addDebris', kind: k % 5 ? 'leaf' : 'twig', x: 250 + k * 65, y: 250 + (k % 4) * 45 });
          s.command({ type: 'addDebris', kind: 'drift', x: 760, y: 560 });
          const log = st.debris[st.debris.length - 1]; log.size = 120;
          const t = st.critters.find((c) => c.code === 1); if (t) { t.x = log.x; t.y = log.y; t.state = 2; t.timer = 999; t.target = { x: log.x, y: log.y, did: log.id }; }
          const f = st.fish.find((q) => q.species === 'kohaku'); if (f) { f.health = 0.0001; st.eco.DO = 1; }
          for (let i = 0; i < 180; i++) { if (i < 60) st.eco.DO = 1; s.step(1 / 60); }
          st.eco.DO = 8.5;
          window.__pond.renderer.setWorld(s.worldInfo(true));
          window.__pond.renderer.pushSnap(s.snapshot(), performance.now() / 1000);
        })()`);
        await capturePng(win, 'care' + sfx);
      }
    }
    win.close();
  }

  // 2. UI Screenshots (new Top Toolbar, Pickers, Custom Cursor, Setup Guide, Mode-Aware Menu)
  if (ARG === 'all' || ARG === 'gifs') {
    const uwin = await createWin(1280, 720);

    // Pixel interact + fish picker + custom Fish cursor
    await setupPond(uwin, 'pixel', 'day', { ui: true, warm: 20 });
    await uwin.webContents.executeJavaScript(`(() => {
      document.querySelector('#toolbar [data-tool="fish"]').click();
      window.__pond.renderer.canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: 1030, clientY: 420, bubbles: true }));
    })()`);
    await sleep(200);
    await capturePng(uwin, 'interact');

    // ASCII interact + wild picker + ASCII cursor
    await setupPond(uwin, 'ascii', 'dusk', { ui: true, warm: 20 });
    await uwin.webContents.executeJavaScript(`(() => {
      document.querySelector('#toolbar [data-tool="wild"]').click();
      window.__pond.renderer.canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: 1030, clientY: 420, bubbles: true }));
    })()`);
    await sleep(200);
    await capturePng(uwin, 'interact-ascii');

    // Setup guide with Water panel + top toolbar
    await setupPond(uwin, 'pixel', 'day', { scenario: 'neglected', ui: true, warm: 5 });
    await uwin.webContents.executeJavaScript(`(() => {
      document.querySelector('#toolbar [data-panel="water"]').click();
      document.getElementById('tutorial').classList.remove('hidden');
      window.__pond.renderer.canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: 1040, clientY: 500, bubbles: true }));
    })()`);
    await sleep(250);
    await capturePng(uwin, 'setup-guide');
    uwin.close();

    // Redesigned Mode-Aware Settings Menu (Pixel & ASCII)
    const os = require('os');
    const mockPreload = path.join(os.tmpdir(), 'ag-menu-mock-preload.js');
    fs.writeFileSync(mockPreload, `
      const q = new URLSearchParams(location.search);
      const mMode = q.get('mode') || 'pixel';
      let cb = null;
      window.menuHost = {
        ready() {
          const st = {
            settings: { fontSize: 12, fps: 60, theme: 'auto', shadows: true, waterActivity: 1, fishSpeed: 1, wakes: true, fireflies: true, ecosystem: true, renderMode: mMode, pixelSize: 4, simSpeed: 1, erosion: true },
            hotkeys: { global: { menu: 'Alt+X', interact: 'Alt+Shift+X', pause: 'Ctrl+P', feed: '', theme: '' }, local: { feed: '1', touch: '2', plant: '3', fish: '4', wild: '5', select: '6', remove: '7', shape: '8', net: '9', gear: '0', water: 'W', guide: 'G', settings: 'S', help: 'Shift+/', hide: 'H', back: 'Escape' } },
            failed: [], mode: 'interact', paused: false, version: '1.0.0', platform: 'win32', login: true,
            stats: { fish: 24, plants: 63, animals: 16 },
            eco: { r: { DO: 8.4, TAN: 0.03, NO2: 0.05, NO3: 18, pH: 7.5, KH: 5.2, temp: 19.5, algae: 9, level: 98, bact: 94 } },
          };
          setTimeout(() => cb && cb(st), 20);
        },
        close() {}, set() {}, action() {}, capture() {}, setHotkey: async () => ({ ok: true }),
        onState(f) { cb = f; }, onShow() {},
      };
    `);
    const mwin = new BrowserWindow({
      x: -2600, y: 0, width: 720, height: 660, useContentSize: true,
      show: true, frame: false, skipTaskbar: true, focusable: false,
      backgroundColor: '#031117',
      webPreferences: { backgroundThrottling: false, preload: mockPreload, contextIsolation: false, nodeIntegration: false },
    });
    mwin.setContentSize(720, 660);
    for (const [mMode, outName] of [['pixel', 'settings-menu-pixel'], ['ascii', 'settings-menu-ascii']]) {
      await mwin.loadFile(MENU_PAGE, { search: 'mode=' + mMode });
      await sleep(250);
      await waitRaf(mwin);
      const img = await mwin.webContents.capturePage();
      fs.writeFileSync(OUT + outName + '.png', img.toPNG());
      if (mMode === 'pixel') fs.writeFileSync(OUT + 'settings-menu.png', img.toPNG());
      console.log('png', outName + '.png');
    }
    mwin.close();
    try { fs.unlinkSync(mockPreload); } catch (e) {}

    // 3. Dedicated Interaction & Showcase GIFs (520x292 sharp pixel art viewport!)
    const W = 520, H = 292;
    const gwin = await createWin(W, H);

    // A. Swimming
    await setupPond(gwin, 'pixel', 'day', { warm: 4, pixelSize: 3 });
    await gwin.webContents.executeJavaScript(`(() => {
      const s = window.__pond.sim, st = s._state;
      s.command({ type: 'clearAll' }); s.command({ type: 'terrainPreset', size: 'full' });
      st.terrain.streams = []; st.terrain.rock.fill(0); st.terrain.recomputeFlow();
      s.command({ type: 'plant', species: 'lily', x: 115, y: 80, size: 68 });
      s.command({ type: 'plant', species: 'lily', x: 160, y: 105, size: 50 });
      s.command({ type: 'plant', species: 'stone', x: 420, y: 215, size: 46 });
      s.command({ type: 'plant', species: 'eelgrass', x: 350, y: 120, size: 75 });
      st.plants.forEach((p) => (p.flower = true));
      for (const [sp, x, y, h, sz] of [['kohaku', 180, 175, -0.15, 165], ['ogon', 290, 95, 0.35, 155], ['shubunkin', 370, 210, -2.5, 125], ['orfe', 240, 145, 0.1, 105], ['orfe', 210, 165, 0.15, 100]]) {
        s.command({ type: 'addFish', species: sp, x, y, size: sz });
        const f = st.fish[st.fish.length - 1]; f.fleeT = 0; f.depth = 0.12; f.heading = h;
      }
      for (let i = 0; i < 60; i++) s.step(1 / 60);
    })()`);
    await setLabel(gwin, 'Swimming & Wakes');
    writeGif('gif-swimming', await captureGifFrames(gwin, 40, 4, 9));

    // B. Eating
    await setupPond(gwin, 'pixel', 'day', { warm: 2, pixelSize: 3 });
    await gwin.webContents.executeJavaScript(`(() => {
      const s = window.__pond.sim, st = s._state;
      s.command({ type: 'clearAll' }); s.command({ type: 'terrainPreset', size: 'full' });
      st.terrain.streams = []; st.terrain.rock.fill(0); st.terrain.recomputeFlow();
      s.command({ type: 'plant', species: 'lily', x: 95, y: 75, size: 58 });
      for (const [sp, x, y, h, sz] of [['kohaku', 110, 165, -0.1, 170], ['goldfish', 400, 195, -2.7, 105], ['comet', 385, 95, 2.5, 125]]) {
        s.command({ type: 'addFish', species: sp, x, y, size: sz });
        const f = st.fish[st.fish.length - 1]; f.fleeT = 0; f.hunger = 0.92; f.depth = 0.08; f.heading = h;
      }
      s.command({ type: 'addCritter', species: 'slider', x: 250, y: 245 });
      const tu = st.critters[0]; tu.state = 0; tu.timer = 999; tu.heading = -1.5; tu.a = 0.05;
      s.command({ type: 'feed', x: 265, y: 145, count: 10 });
    })()`);
    await setLabel(gwin, 'Feeding & Eating');
    writeGif('gif-eating', await captureGifFrames(gwin, 44, 4, 9, null,
      `if (i === 18) window.__pond.sim.command({ type: 'feed', x: 295, y: 165, count: 6 });`));

    // C. Jumping
    await setupPond(gwin, 'pixel', 'day', { warm: 2, pixelSize: 3 });
    await gwin.webContents.executeJavaScript(`(() => {
      const s = window.__pond.sim, st = s._state;
      s.command({ type: 'clearAll' }); s.command({ type: 'terrainPreset', size: 'full' });
      s.command({ type: 'stream', pts: [20, 180, 180, 165, 360, 180, 500, 165], w: 46 });
      s.command({ type: 'plant', species: 'cattail', x: 90, y: 70, size: 58 });
      s.command({ type: 'plant', species: 'stone', x: 430, y: 225, size: 42 });
      s.command({ type: 'addFish', species: 'rainbowtrout', x: 140, y: 165, size: 155 });
      const t = st.fish[0]; t.fleeT = 0; t.depth = 0.1; t.heading = -0.18;
      s.command({ type: 'addFish', species: 'orfe', x: 350, y: 120, size: 115 });
      st.fish[1].fleeT = 0; st.fish[1].depth = 0.12; st.fish[1].heading = -2.8;
      s.command({ type: 'addCritter', species: 'dragonfly', x: 255, y: 145 });
      const df = st.critters[0]; df.state = 0; df.a = 0.5; df.hover = 2; df.vx = 0; df.vy = 0;
    })()`);
    await setLabel(gwin, 'Leaping & Hunting');
    writeGif('gif-jumping', await captureGifFrames(gwin, 42, 4, 9, null, `
      const st = window.__pond.sim._state;
      if (i === 3 && st.fish[0] && !st.fish[0].jump) {
        const f = st.fish[0], df = st.critters[0];
        const tx = df ? df.x : 265, ty = df ? df.y : 145;
        const dx = tx - f.x, dy = ty - f.y, d = Math.hypot(dx, dy);
        f.jump = { x0: f.x, y0: f.y, tx, ty, t: 0, dur: 0.72, h: 36, prey: df ? df.id : null };
        f.heading = Math.atan2(dy, dx);
        window.__pond.sim.command({ type: 'touch', x: f.x, y: f.y });
      }
      if (i === 20 && st.fish[1] && !st.fish[1].jump) {
        const f = st.fish[1];
        f.jump = { x0: f.x, y0: f.y, tx: f.x - 105, ty: f.y + 35, t: 0, dur: 0.65, h: 30, prey: null };
        f.heading = Math.atan2(35, -105);
      }
    `));

    // D. Breeding & Life Cycle
    await setupPond(gwin, 'pixel', 'day', { warm: 2, pixelSize: 3 });
    await gwin.webContents.executeJavaScript(`(() => {
      const s = window.__pond.sim, st = s._state;
      s.command({ type: 'clearAll' }); s.command({ type: 'terrainPreset', size: 'full' });
      st.terrain.streams = []; st.terrain.rock.fill(0); st.terrain.recomputeFlow();
      s.command({ type: 'plant', species: 'lily', x: 385, y: 120, size: 76 });
      s.command({ type: 'plant', species: 'lily', x: 430, y: 185, size: 64 });
      st.plants.forEach((p) => (p.flower = true));
      s.command({ type: 'addCritter', species: 'greenfrog', x: 385, y: 120 });
      st.critters[0].perch = st.plants[0]; st.critters[0].state = 2; st.critters[0].size = 86;
      s.command({ type: 'addCritter', species: 'spawn', x: 325, y: 165 });
      for (let k = 0; k < 4; k++) s.command({ type: 'addCritter', species: 'tadpole', x: 320 + k * 14, y: 180 + (k % 2) * 14 });
      s.command({ type: 'addFish', species: 'kohaku', x: 145, y: 145, size: 175 });
      const kf = st.fish[0]; kf.fleeT = 0; kf.depth = 0.1; kf.hunger = 0.05; kf.heading = 0.08;
      s.command({ type: 'addFish', species: 'sanke', x: 120, y: 195, size: 165 });
      st.fish[1].fleeT = 0; st.fish[1].depth = 0.14; st.fish[1].hunger = 0.05; st.fish[1].heading = -0.15;
    })()`);
    await setLabel(gwin, 'Breeding & Life Cycle');
    writeGif('gif-breeding', await captureGifFrames(gwin, 44, 4, 10, null, `
      const s = window.__pond.sim, st = s._state;
      if (i === 10 || i === 22) {
        const p = st.fish[0];
        if (p) {
          s.command({ type: 'addFish', species: i === 10 ? 'kohaku' : 'sanke', x: p.x - Math.cos(p.heading) * 60, y: p.y - Math.sin(p.heading) * 60, size: 42 });
          const fry = st.fish[st.fish.length - 1]; fry.fleeT = 0; fry.heading = p.heading + (i === 10 ? 0.35 : -0.35); fry.depth = 0.12;
        }
      }
      if (i === 16) {
        s.command({ type: 'addCritter', species: 'tadpole', x: 335, y: 165 });
        const gf = st.critters.find((c) => c.code === 2);
        if (gf && st.plants[1]) { gf.jump = { x0: gf.x, y0: gf.y, x1: st.plants[1].x, y1: st.plants[1].y, t: 0, dur: 0.45, perch: st.plants[1] }; gf.state = 1; }
      }
    `));

    // E. Health, Dying & Skimming Out
    await setupPond(gwin, 'pixel', 'day', { warm: 2, pixelSize: 3 });
    await gwin.webContents.executeJavaScript(`(() => {
      const s = window.__pond.sim, st = s._state;
      s.command({ type: 'clearAll' }); s.command({ type: 'terrainPreset', size: 'full' });
      st.terrain.streams = []; st.terrain.rock.fill(0); st.terrain.recomputeFlow();
      s.command({ type: 'plant', species: 'stone', x: 140, y: 210, size: 48 });
      s.command({ type: 'addCritter', species: 'crawfish', x: 175, y: 185 });
      s.command({ type: 'addFish', species: 'goldfish', x: 250, y: 150, size: 145 });
      const gf = st.fish[0]; gf.fleeT = 0; gf.depth = 0.08; gf.health = 0.25; gf.heading = 0.12;
      s.command({ type: 'addFish', species: 'shiner', x: 340, y: 220, size: 95 });
      st.fish[1].fleeT = 0; st.fish[1].depth = 0.16;
      const tc = document.getElementById('tool-cursor'); if (tc) { tc.classList.remove('hidden'); window.__netCursor = tc; }
    })()`);
    await setLabel(gwin, 'Stress, Death & Netting');
    writeGif('gif-dying', await captureGifFrames(gwin, 44, 4, 10, null, `
      const s = window.__pond.sim, st = s._state, IC = window.PondIcons;
      const f = st.fish.find((q) => q.species === 'goldfish');
      if (f && !f.dead && i >= 6) {
        f.health = Math.max(0.01, 0.25 - (i - 5) * 0.045);
        if (i === 12) { st.eco.DO = 1.1; f.health = 0.0001; }
      }
      if (i > 12) st.eco.DO = 8.4;
      const tc = document.getElementById('tool-cursor');
      if (tc && i >= 26) {
        tc.classList.remove('hidden');
        const target = f || { x: 280, y: 150 };
        const u = Math.min(1, (i - 26) / 10);
        const cx = Math.round(470 + (target.x - 470) * u), cy = Math.round(45 + (target.y - 45) * u);
        tc.style.transform = 'translate3d(' + cx + 'px,' + cy + 'px,0)';
        tc.innerHTML = '<span class="reticle"></span><span class="held"><img class="px-ic" src="' + IC.url('net-skim') + '"><span class="tag">Skim Net</span></span>';
        if (i === 35 && f) { s.command({ type: 'net', x: f.x, y: f.y, r: 44 }); }
      } else if (tc) { tc.classList.add('hidden'); }
    `));

    // F. Same Swimming Fish Cycling Color Varieties
    const morphList = [
      ['kohaku', 'Kohaku Koi'], ['sanke', 'Sanke Koi'], ['showa', 'Showa Koi'], ['tancho', 'Tancho Koi'],
      ['ogon', 'Ogon Koi'], ['asagi', 'Asagi Koi'], ['chagoi', 'Chagoi Koi'], ['goldfish', 'Goldfish'],
      ['comet', 'Comet'], ['shubunkin', 'Shubunkin'], ['orfe', 'Golden Orfe'], ['browntrout', 'Brown Trout'],
      ['rainbowtrout', 'Rainbow Trout'], ['pumpkinseed', 'Pumpkinseed'],
    ];
    await setupPond(gwin, 'pixel', 'day', { warm: 2, pixelSize: 3 });
    await gwin.webContents.executeJavaScript(`(() => {
      const s = window.__pond.sim, st = s._state;
      s.command({ type: 'clearAll' }); s.command({ type: 'terrainPreset', size: 'full' });
      st.terrain.streams = []; st.terrain.rock.fill(0); st.terrain.recomputeFlow();
      s.command({ type: 'plant', species: 'lily', x: 80, y: 70, size: 50 });
      s.command({ type: 'plant', species: 'lily', x: 440, y: 225, size: 54 });
      s.command({ type: 'addFish', species: 'kohaku', x: 115, y: 148, size: 175 });
      const f = st.fish[0]; f.fleeT = 0; f.depth = 0.08; f.heading = 0; f.speedMul = 1.0; f.seed = 42;
      window.__fishMorphs = ${JSON.stringify(morphList)};
    })()`);
    writeGif('gif-fish-morphs', await captureGifFrames(gwin, 56, 3, 10, null, `
      const s = window.__pond.sim, st = s._state, list = window.__fishMorphs;
      const f = st.fish[0], idx = Math.floor(i / 4) % list.length, [sp, name] = list[idx];
      if (f) {
        if (f.species !== sp) { f.species = sp; s.command({ type: 'updateFish', id: f.id, patch: { species: sp } }); }
        // Gentle figure-8 path keeping the single fish centered and continuously swimming
        const ang = (i / 56) * Math.PI * 2;
        const tx = 260 + Math.cos(ang) * 125, ty = 148 + Math.sin(ang * 2) * 42;
        f.heading = Math.atan2(ty - f.y, tx - f.x);
      }
      const el = document.getElementById('demo-pill');
      if (el) { el.textContent = 'Fish Variety: ' + name; el.style.display = 'block'; }
    `));

    // G. Same Animals Cycling Morphs/Variants
    await setupPond(gwin, 'pixel', 'day', { warm: 2, pixelSize: 3 });
    await gwin.webContents.executeJavaScript(`(() => {
      const s = window.__pond.sim, st = s._state;
      s.command({ type: 'clearAll' }); s.command({ type: 'terrainPreset', size: 'full' });
      st.terrain.streams = []; st.terrain.rock.fill(0); st.terrain.recomputeFlow();
      s.command({ type: 'plant', species: 'lily', x: 355, y: 170, size: 80 });
      s.command({ type: 'plant', species: 'lily', x: 430, y: 115, size: 70 });
      st.plants.forEach((p) => (p.flower = true));
      s.command({ type: 'addCritter', species: 'slider', x: 140, y: 165 });
      const tu = st.critters[0]; tu.size = tu.adult = 115; tu.a = 0.04; tu.state = 0; tu.timer = 999; tu.heading = -0.35;
      s.command({ type: 'addCritter', species: 'greenfrog', x: 355, y: 170 });
      const fr = st.critters[1]; fr.size = fr.adult = 88; fr.perch = st.plants[0]; fr.state = 2; fr.heading = -2.2;
      s.command({ type: 'addCritter', species: 'dragonfly', x: 255, y: 85 });
      const df = st.critters[2]; df.size = 44; df.a = 0.4; df.v = 0; df.state = 0; df.hover = 99;
    })()`);
    writeGif('gif-animal-morphs', await captureGifFrames(gwin, 54, 4, 10, null, `
      const s = window.__pond.sim, st = s._state;
      const ph = Math.floor(i / 18) % 3;
      const tu = st.critters[0], fr = st.critters[1], df = st.critters[2];
      if (tu) {
        tu.kind = ph === 1 ? 'painted' : 'slider';
        tu.v = ph === 1 ? 1 : 0;
        const a = (i / 54) * Math.PI * 2;
        const tx = 140 + Math.cos(a) * 55, ty = 155 + Math.sin(a) * 55;
        tu.heading = Math.atan2(ty - tu.y, tx - tu.x);
      }
      if (fr) {
        const fKinds = ['greenfrog', 'leopardfrog', 'bullfrog'];
        fr.kind = fKinds[ph]; fr.v = ph;
        if (i % 18 === 6 && st.plants[0] && st.plants[1] && !fr.jump) {
          const dst = fr.perch && fr.perch.id === st.plants[0].id ? st.plants[1] : st.plants[0];
          fr.jump = { x0: fr.x, y0: fr.y, x1: dst.x, y1: dst.y, t: 0, dur: 0.42, perch: dst }; fr.state = 1;
        }
      }
      if (df) {
        df.v = ph;
        df.x = 260 + Math.sin(i * 0.25) * 45;
        df.y = 82 + Math.cos(i * 0.38) * 18;
      }
      const labels = ['Red-eared Slider · Green Frog · Blue Dragonfly', 'Painted Turtle · Leopard Frog · Red Dragonfly', 'Red-eared Slider · Bullfrog · Emerald Dragonfly'];
      const el = document.getElementById('demo-pill');
      if (el) { el.textContent = labels[ph]; el.style.display = 'block'; }
    `));

    // H. Different Pond Conditions
    await setupPond(gwin, 'pixel', 'day', { warm: 2, pixelSize: 3 });
    const condFrames = [];
    // Stage 1: Neglected green pond
    await gwin.webContents.executeJavaScript(`(() => {
      const s = window.__pond.sim, st = s._state;
      s.command({ type: 'reset', scenario: 'neglected', habitat: 'pond' });
      s.command({ type: 'settings', patch: { theme: 'day', renderMode: 'pixel', pixelSize: 3 } });
      st.eco.algae = 0.72; st.eco.turb = 65; st.terrain.level = 0.84;
      for (let k = 0; k < 10; k++) s.command({ type: 'addDebris', kind: k % 3 ? 'leaf' : 'twig', x: 90 + k * 38, y: 70 + (k % 3) * 60 });
      window.__pond.renderer.setWorld(s.worldInfo(true));
    })()`);
    await setLabel(gwin, 'Condition 1/3: Neglected & Algae Bloom');
    condFrames.push(...await captureGifFrames(gwin, 16, 4, 11));
    // Stage 2: Aerated, filtered, healthy
    await gwin.webContents.executeJavaScript(`(() => {
      const s = window.__pond.sim, st = s._state;
      s.command({ type: 'reset', scenario: 'established', habitat: 'pond' });
      s.command({ type: 'settings', patch: { theme: 'day', renderMode: 'pixel', pixelSize: 3 } });
      s.command({ type: 'placeDevice', kind: 'aerator', x: 185, y: 145 });
      s.command({ type: 'placeDevice', kind: 'filter', x: 90, y: 95 });
      s.command({ type: 'placeDevice', kind: 'uv', x: 120, y: 120 });
      for (let k = 0; k < 60; k++) s.step(1 / 60);
      window.__pond.renderer.setWorld(s.worldInfo(true));
    })()`);
    await setLabel(gwin, 'Condition 2/3: Aerated & Balanced Pond');
    condFrames.push(...await captureGifFrames(gwin, 16, 4, 11));
    // Stage 3: Clean flowing stream
    await setupPond(gwin, 'pixel', 'day', { habitat: 'stream', streams: true, warm: 4, pixelSize: 3 });
    await setLabel(gwin, 'Condition 3/3: Clear Flowing Stream');
    condFrames.push(...await captureGifFrames(gwin, 16, 4, 11));
    writeGif('gif-conditions', condFrames);

    // I. Day / Dusk / Night Cycle
    await setupPond(gwin, 'pixel', 'day', { warm: 6, pixelSize: 3 });
    const dnFrames = [];
    for (const [thName, label] of [['day', 'Time: Day (sunlit caustics)'], ['dusk', 'Time: Dusk (warm twilight)'], ['night', 'Time: Night (fireflies)'], ['day', 'Time: Dawn -> Day']]) {
      await gwin.webContents.executeJavaScript(`window.__pond.sim.command({ type: 'settings', patch: { theme: ${JSON.stringify(thName)} } });`);
      await setLabel(gwin, label);
      dnFrames.push(...await captureGifFrames(gwin, 12, 4, 11));
    }
    writeGif('gif-day-night', dnFrames);

    // J. Aquascaping, Removing Terrain & Tools with Custom Cursor
    await setupPond(gwin, 'pixel', 'day', { warm: 3, pixelSize: 3 });
    await gwin.webContents.executeJavaScript(`(() => {
      const s = window.__pond.sim, st = s._state;
      s.command({ type: 'clearAll' });
      s.command({ type: 'terrainPreset', size: 'medium' });
      s.command({ type: 'settings', patch: { theme: 'day', renderMode: 'pixel', pixelSize: 3 } });
      s.command({ type: 'addFish', species: 'kohaku', x: 260, y: 155, size: 125 });
      s.command({ type: 'plant', species: 'boulder', x: 355, y: 145, size: 70 });
      window.__pond.renderer.setWorld(s.worldInfo(true));
    })()`);
    await setLabel(gwin, 'Aquascaping: Dig / Rock / Plant / Remove');
    writeGif('gif-aquascape', await captureGifFrames(gwin, 52, 3, 10, null, `
      const s = window.__pond.sim, r = window.__pond.renderer, IC = window.PondIcons;
      const tc = document.getElementById('tool-cursor'); tc.classList.remove('hidden');
      let cx = 140, cy = 90, icon = 'brush-water', tag = 'Dig water', showR = true, rad = 36;
      if (i < 16) {
        cx = 105 + i * 7; cy = 82 + Math.sin(i * 0.4) * 14;
        if (i % 2 === 0) s.command({ type: 'terrain', op: 'water', x: cx, y: cy, r: rad });
        r.ghost = null; r.brush = { x: cx, y: cy, r: rad, kind: 'water' };
      } else if (i < 28) {
        icon = 'brush-land'; tag = 'Fill land'; rad = 28;
        cx = 365; cy = 225 - (i - 16) * 4;
        if (i % 2 === 0) s.command({ type: 'terrain', op: 'land', x: cx, y: cy, r: rad });
        r.brush = { x: cx, y: cy, r: rad, kind: 'land' };
      } else if (i < 40) {
        icon = 'plant-lily'; tag = 'Water Lily'; showR = false; r.brush = null;
        cx = 220; cy = 120;
        r.ghost = { type: 'lily', x: cx, y: cy, size: 48 };
        if (i === 33) { s.command({ type: 'plant', species: 'lily', x: cx, y: cy, size: 54 }); r.ghost = null; }
      } else {
        icon = 'remove'; tag = 'Remove'; r.brush = null; r.ghost = null;
        cx = 355; cy = 145;
        if (i === 44) s.command({ type: 'remove', x: 355, y: 145 });
      }
      tc.style.transform = 'translate3d(' + Math.round(cx) + 'px,' + Math.round(cy) + 'px,0)';
      tc.innerHTML = '<span class="reticle"></span><span class="held"><img class="px-ic" src="' + IC.url(icon) + '"><span class="tag">' + tag + '</span></span>';
    `));
    gwin.close();

    // K. Top Toolbar, Mode Switch, Scroll-to-Cycle & Ctrl+Scroll Zoom / Shift+Drag Pan GIF
    const zwin = await createWin(780, 440);
    await setupPond(zwin, 'pixel', 'day', { ui: true, warm: 12, pixelSize: 4 });
    await zwin.webContents.executeJavaScript(`(() => {
      const tu = document.getElementById('tutorial'); if (tu) tu.classList.add('hidden');
      const s = window.__pond.sim;
      const f = s._state.fish.find((q) => q.species === 'kohaku') || s._state.fish[0];
      if (f) { f.x = 390; f.y = 250; f.depth = 0.08; f.speedMul = 0.25; }
    })()`);
    await setLabel(zwin, 'Top Toolbar · Scroll Tools · Ctrl+Scroll Zoom · Shift+Drag Pan');
    const zFrames = await captureGifFrames(zwin, 52, 2, 10, null, `
      const P = window.__pond, r = P.renderer, cv = r.canvas;
      const mv = (x, y) => cv.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, bubbles: true }));
      if (i < 16) {
        mv(390, 250);
        if (i % 4 === 2) cv.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, clientX: 390, clientY: 250, bubbles: true, cancelable: true }));
      } else if (i < 24) {
        if (i === 16) document.querySelector('#toolbar [data-tool="shape"]').click();
        mv(390, 250);
        cv.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, shiftKey: true, clientX: 390, clientY: 250, bubbles: true, cancelable: true }));
      } else if (i < 38) {
        mv(390, 250);
        cv.dispatchEvent(new WheelEvent('wheel', { deltaY: -85, ctrlKey: true, clientX: 390, clientY: 250, bubbles: true, cancelable: true }));
      } else if (i < 46) {
        if (i === 38) cv.dispatchEvent(new PointerEvent('pointerdown', { button: 0, shiftKey: true, clientX: 390, clientY: 250, bubbles: true }));
        mv(390 - (i - 38) * 14, 250 - (i - 38) * 6);
        if (i === 45) cv.dispatchEvent(new PointerEvent('pointerup', { button: 0, bubbles: true }));
      } else if (i === 48) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit0', ctrlKey: true, bubbles: true }));
      }
    `, { outW: 600, outH: 338 });
    writeGif('gif-zoom-ui', zFrames);
    zwin.close();
  }

  app.quit();
}

app.whenReady().then(run).catch((e) => { console.error(e); app.exit(1); });
