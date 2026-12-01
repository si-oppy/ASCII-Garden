/* Regenerates the README previews in docs/ (both render styles). Needs Playwright + Chromium;
   GIFs are encoded with ffmpeg if it is installed.  Usage: node docs/make-previews.js [scenes]
   ('scenes' only redoes the terrain and decor examples) */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');
const OUT = __dirname + '/';
const PAGE = 'file://' + path.join(__dirname, '..', 'web', 'index.html');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pond-previews-'));

(async () => {
  const b = await chromium.launch();
  // fresh pond in a given style; scenario 'established' (healthy) or 'neglected' (guided setup)
  const open = async (mode, theme, opts = {}) => {
    const p = await b.newPage({ viewport: { width: 1400, height: 800 }, deviceScaleFactor: opts.dpr || 1 });
    p.on('dialog', (d) => d.accept());
    await p.goto(PAGE); await p.evaluate(() => localStorage.clear()); await p.reload();
    await p.evaluate(([mode, theme, o]) => {
      const s = window.__pond.sim;
      s.command({ type: 'reset', scenario: o.scenario || 'established' });
      s.command({ type: 'settings', patch: { theme, renderMode: mode, pixelSize: 4 } });
      if (o.streams) {
        s.command({ type: 'stream', pts: [40, 520, 260, 470, 480, 500, 700, 450, 900, 480, 1100, 430, 1360, 470], w: 46 });
        for (const x of [520, 820, 1050]) s.command({ type: 'terrain', op: 'rock', x, y: 470, r: 26 });
      }
      for (let i = 0; i < 60 * (o.warm || 60); i++) s.step(1 / 60);
    }, [mode, theme, opts]);
    await p.waitForTimeout(2500);
    if (!opts.ui) await p.evaluate(() => document.getElementById('ui').classList.add('hidden'));
    await p.waitForTimeout(400);
    return p;
  };
  const gif = async (p, name) => {
    const box = await p.evaluate(() => { const f = window.__pond.renderer.lastFish; let x = 0, y = 0; for (const g of f) { x += g.Q[0]; y += g.Q[1]; } return [x / f.length, y / f.length]; });
    const clip = { x: Math.max(0, Math.min(1400 - 640, box[0] - 320)), y: Math.max(0, Math.min(800 - 360, box[1] - 180)), width: 640, height: 360 };
    await p.mouse.click(clip.x + 320, clip.y + 180);
    await p.evaluate(() => document.getElementById('ui').classList.add('hidden'));
    for (let i = 0; i < 60; i++) { await p.screenshot({ path: path.join(TMP, `${name}_${String(i).padStart(3, '0')}.png`), clip }); await p.waitForTimeout(70); }
    try {
      execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', '14', '-i', path.join(TMP, `${name}_%03d.png`),
        '-vf', 'split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=none', '-loop', '0', OUT + name + '.gif']);
    } catch (e) { console.warn('ffmpeg not available, skipped', name + '.gif'); }
  };

  // terrain shaping and decor examples
  const sceneOpen = async () => {
    const p = await b.newPage({ viewport: { width: 1400, height: 800 } }); p.on('dialog', (d) => d.accept());
    await p.goto(PAGE); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForTimeout(600);
    return p;
  };
  const hide = (p) => p.evaluate(() => { for (const id of ['ui', 'chooser']) { const e = document.getElementById(id); if (e) e.classList.add('hidden'); } const tu = document.getElementById('tutorial'); if (tu) tu.style.display = 'none'; });
  const scenes = async (mode, sfx) => {
    const open = sceneOpen;
  // terrain: a stream reshaped by hand; a new lagoon with an island is still filling
  {
    const p = await open();
    await p.evaluate((m) => {
      const s = window.__pond.sim, st = s._state;
      s.command({ type: 'chooseHabitat', habitat: 'stream' }); s.command({ type: 'reset', scenario: 'established', habitat: 'stream' });
      s.command({ type: 'settings', patch: { theme: 'day', renderMode: m, pixelSize: 4 } });
      const T = st.terrain, dig = (op, x, y, r, n) => { for (let i = 0; i < (n || 1); i++) s.command({ type: 'terrain', op, x, y, r }); };
      let yc = 0; for (let y = 0; y < 800; y += 4) if (T.depthAt(900, y) > T.depthAt(900, yc)) yc = y;
      window.__yc = yc;
      const up = yc > 400 ? -1 : 1, cy = yc + up * 360;
      // lagoon: a ring of water around an island, joined to the stream
      for (let a = 0; a < 6.3; a += 0.12) dig("water", 900 + Math.cos(a) * 230, cy + Math.sin(a) * 110, 62, 3);
      for (let y = yc; up * (cy - y) > 0; y += up * 12) dig('water', 760, y, 50, 3);
      dig('deepen', 900, cy + 90 * up, 70, 6);
      for (let i = 0; i < 60 * 1.6; i++) s.step(1 / 60);
      for (const sp of ['dace', 'dace', 'chub', 'minnow', 'minnow']) s.command({ type: 'addFish', species: sp, x: 760, y: yc + up * 60 });
    }, mode);
    await hide(p); await p.waitForTimeout(300);
    await p.screenshot({ path: OUT + 'terrain' + sfx + '.png' }); await p.close();
  }
  // decor: stones and wood along a bank
  {
    const p = await open();
    await p.evaluate((m) => {
      const s = window.__pond.sim, st = s._state;
      s.command({ type: 'chooseHabitat', habitat: 'pond' }); s.command({ type: 'reset', scenario: 'established', habitat: 'pond' });
      s.command({ type: 'settings', patch: { theme: 'day', renderMode: m, pixelSize: 4 } });
      s.command({ type: 'clearAll' }); s.command({ type: 'terrainPreset', size: 'large' });
      const T = st.terrain; T.streams = []; T.rock.fill(0); T.recomputeFlow();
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
      for (let i = 0; i < 60 * 25; i++) s.step(1 / 60);
    }, mode);
    await hide(p); await p.waitForTimeout(1300);
    await p.screenshot({ path: OUT + 'decor' + sfx + '.png' }); await p.close();
  }
  };
  for (const [mode, sfx] of [['ascii', ''], ['pixel', '-pixel']]) await scenes(mode, sfx);
  if (process.argv[2] === 'scenes') { await b.close(); fs.rmSync(TMP, { recursive: true, force: true }); return; }

  for (const [mode, sfx] of [['ascii', ''], ['pixel', '-pixel']]) {
    let p = await open(mode, 'day'); await p.screenshot({ path: OUT + 'day' + sfx + '.png' }); await gif(p, 'pond' + sfx); await p.close();
    p = await open(mode, 'night'); await p.screenshot({ path: OUT + 'night' + sfx + '.png' }); await p.close();
    p = await open(mode, 'day', { streams: true }); await p.screenshot({ path: OUT + 'streams' + sfx + '.png' }); await p.close();
    // pond care: debris, driftwood with a turtle on it, equipment, a dead fish
    p = await open(mode, 'day', { warm: 20 });
    await p.evaluate(() => {
      const s = window.__pond.sim, st = s._state;
      for (let k = 0; k < 14; k++) s.command({ type: 'addDebris', kind: k % 5 ? 'leaf' : 'twig', x: 250 + k * 65, y: 250 + (k % 4) * 45 });
      s.command({ type: 'addDebris', kind: 'drift', x: 760, y: 560 });
      const log = st.debris[st.debris.length - 1]; log.size = 120;
      const t = st.critters.find((c) => c.code === 1); if (t) { t.x = log.x; t.y = log.y; t.state = 2; t.timer = 999; t.target = { x: log.x, y: log.y, did: log.id }; }
      const f = st.fish.find((q) => q.species === 'kohaku'); if (f) f.health = 0.0001, st.eco.DO = 1;
      for (let i = 0; i < 60 * 3; i++) { if (i < 60) st.eco.DO = 1; s.step(1 / 60); }
      st.eco.DO = 8.5;
    });
    await p.waitForTimeout(1500); await p.screenshot({ path: OUT + 'care' + sfx + '.png' }); await p.close();
  }
  // guided setup on a neglected pond, with the Water panel open
  {
    const p = await open('pixel', 'day', { scenario: 'neglected', ui: true, warm: 5 });
    await p.mouse.move(700, 300); await p.keyboard.press('w'); await p.waitForTimeout(1200);
    await p.screenshot({ path: OUT + 'setup-guide.png' }); await p.close();
  }
  // interact mode with the toolbar and wildlife picker
  {
    const p = await open('ascii', 'dusk', { ui: true });
    await p.mouse.move(700, 400); await p.keyboard.press('5'); await p.waitForTimeout(800);
    await p.screenshot({ path: OUT + 'interact.png' }); await p.close();
  }
  // terminal settings menu with a sample state
  {
    const m = await b.newPage({ viewport: { width: 660, height: 640 }, deviceScaleFactor: 1.5 });
    await m.addInitScript(() => {
      const K = { global: { menu: 'Alt+X', interact: 'Alt+Shift+X', pause: '', feed: '', theme: '' }, local: {} };
      const r = { DO: 8.4, TAN: 0.03, NO2: 0.05, NO3: 22, pH: 7.6, KH: 5.2, temp: 19.5, algae: 8, level: 98, bact: 92 };
      const st = { settings: { fontSize: 12, fps: 60, theme: 'auto', shadows: true, waterActivity: 1, fishSpeed: 1, wakes: true, fireflies: true, ecosystem: true, renderMode: 'pixel', pixelSize: 4, simSpeed: 1, erosion: true },
        hotkeys: K, failed: [], mode: 'wallpaper', paused: false, version: '1.0.0', platform: 'win32', login: true, stats: { fish: 21, plants: 63, animals: 19 }, eco: { r } };
      let cb; window.menuHost = { ready: () => setTimeout(() => cb(st)), close() {}, set() {}, action() {}, capture() {}, setHotkey: async () => ({ ok: true }), onState: (f) => (cb = f), onShow() {} };
    });
    await m.goto('file://' + path.join(__dirname, '..', 'web', 'menu.html')); await m.waitForTimeout(400);
    for (let k = 0; k < 14; k++) await m.keyboard.press('ArrowDown');
    await m.screenshot({ path: OUT + 'settings-menu.png' }); await m.close();
  }
  await b.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  console.log('previews written to', OUT);
})();
