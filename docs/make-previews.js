/* Regenerates the README previews in docs/ (both render styles). Needs Playwright + Chromium;
   GIFs are encoded with ffmpeg if it is installed.  Usage: node docs/make-previews.js */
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
