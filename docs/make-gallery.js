/* Regenerates docs/gallery/{ascii,pixel}/*.png (one image per fish, plant and animal, in both render styles).
   Usage: node docs/make-gallery.js   (needs Playwright + Chromium) */
const path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, 'gallery');
let OUT = ROOT;
const PAGE = 'file://' + path.join(__dirname, '..', 'web', 'index.html');
const S = require('../web/js/species.js');

(async () => {
  const browser = await chromium.launch();
  for (const mode of ['ascii', 'pixel']) {
  OUT = path.join(ROOT, mode); require('fs').mkdirSync(OUT, { recursive: true });
  const p = await browser.newPage({ viewport: { width: 900, height: 520 }, deviceScaleFactor: 2 });
  await p.goto(PAGE); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.evaluate((m) => { window.__mode = m; }, mode);
  await p.waitForTimeout(800);
  await p.evaluate(() => {
    document.getElementById('ui').style.display = 'none';
    window.__pond.realTick = window.__pond.sim.tick;
    window.__pond.sim.command({ type: 'reset', scenario: 'established' }); // clean water
    window.__pond.sim.command({ type: 'settings', patch: { theme: 'day', ecosystem: false, fireflies: false, waterActivity: 0.6, fontSize: 12, renderMode: window.__mode, pixelSize: 4 } });
    window.__pond.sim.command({ type: 'terrainPreset', size: 'full' }); window.__pond.sim._state.terrain.streams = []; window.__pond.sim._state.terrain.rock.fill(0); window.__pond.sim._state.terrain.recomputeFlow(); window.__pond.sim._state.terrain.version++;
  });
  const CX = 450, CY = 260;
  async function shot(name, setup, w, h, centre) {
    await p.evaluate(({ setup, CX, CY }) => {
      const P = window.__pond, s = P.sim;
      s.tick = P.realTick;
      s.command({ type: 'clearAll' });
      new Function('s', 'st', 'CX', 'CY', setup)(s, s._state, CX, CY);
    }, { setup, CX, CY });
    await p.waitForTimeout(700);
    await p.evaluate(() => { window.__pond.sim.tick = () => {}; });
    await p.waitForTimeout(250);
    const c = centre ? await p.evaluate(centre) : [CX, CY];
    if (mode === 'pixel' && !name.startsWith('plant-') && !name.startsWith('item-')) { w = Math.round(w * 0.7); h = Math.round(h * 0.7); } // creatures render at 65% in pixel art
    const clip = { x: Math.max(0, Math.min(900 - w, c[0] - w / 2)), y: Math.max(0, Math.min(520 - h, c[1] - h / 2)), width: w, height: h };
    await p.screenshot({ path: path.join(OUT, name + '.png'), clip });
    console.log('ok', name);
  }
  const fishCentre = () => { const g = window.__pond.renderer.lastFish[0]; return [(g.x0 + g.x1) / 2, (g.y0 + g.y1) / 2]; };
  for (const f of S.fish) {
    const big = f.len[1] > 200;
    await shot('fish-' + f.id, `
      s.command({ type: 'addFish', species: '${f.id}', x: CX - 30, y: CY });
      const fi = st.fish[0]; fi.size = ${(f.len[0] + f.len[1]) / 2}; fi.adult = fi.size; fi.fleeT = 0; fi.depth = 0.12; fi.hunger = 0; fi.heading = 0.15; fi.speedMul = 0.5;
      for (let i = 0; i < fi.pts.length / 2; i++) { fi.pts[i * 2] = fi.x - Math.cos(fi.heading) * i * fi.size / 13; fi.pts[i * 2 + 1] = fi.y - Math.sin(fi.heading) * i * fi.size / 13; }
      st.ripples = [];`, big ? 380 : 260, big ? 200 : 150, fishCentre);
  }
  for (const pl of S.plants) {
    const sz = pl.size[1];
    await shot('plant-' + pl.id, `s.command({ type: 'plant', species: '${pl.id}', x: CX, y: CY, size: ${sz} }); st.plants.forEach((q) => (q.flower = true)); st.ripples = [];`,
      Math.max(160, sz * 2.4), Math.max(110, sz * 1.7));
  }
  const crit = {
    slider: [`s.command({ type: 'addCritter', species: 'slider', x: CX, y: CY }); const c = st.critters[0]; c.size = c.adult = 115; c.a = 0.08; c.heading = -0.3; c.timer = 999; c.speed = 12;`, 280, 200],
    painted: [`s.command({ type: 'plant', species: 'stone', x: CX, y: CY, size: 60 }); s.command({ type: 'addCritter', species: 'painted', x: CX, y: CY });
      const c = st.critters[0]; c.size = c.adult = 105; c.state = 2; c.a = -0.25; c.timer = 999; c.heading = 0.4; c.target = { x: CX, y: CY, pid: st.plants[0].id };`, 280, 200],
    greenfrog: [`s.command({ type: 'plant', species: 'lily', x: CX, y: CY, size: 80 }); st.plants[0].flower = false; s.command({ type: 'addCritter', species: 'greenfrog', x: CX + 4, y: CY });
      const c = st.critters[0]; c.size = c.adult = 84; c.timer = 999; c.heading = -0.5;`, 220, 160],
    leopardfrog: [`s.command({ type: 'plant', species: 'lily', x: CX, y: CY, size: 80 }); st.plants[0].flower = false; s.command({ type: 'addCritter', species: 'leopardfrog', x: CX + 4, y: CY });
      const c = st.critters[0]; c.size = c.adult = 84; c.timer = 999; c.heading = 0.6;`, 220, 160],
    bullfrog: [`s.command({ type: 'plant', species: 'lily', x: CX, y: CY, size: 90 }); st.plants[0].flower = false; s.command({ type: 'addCritter', species: 'bullfrog', x: CX + 4, y: CY + 8 });
      const c = st.critters[0]; c.size = c.adult = 110; c.timer = 999; c.heading = -1.2; c.state = 3; c.act = 1.25;`, 260, 210],
    strider: [`for (let k = 0; k < 3; k++) s.command({ type: 'addCritter', species: 'strider', x: CX - 40 + k * 40, y: CY + (k % 2) * 25 });`, 200, 110],
    whirligig: [`s.command({ type: 'addCritter', species: 'whirligig', x: CX, y: CY });`, 180, 110],
    dragonfly: [`s.command({ type: 'addCritter', species: 'dragonfly', x: CX, y: CY }); s.command({ type: 'addCritter', species: 'dragonfly', x: CX + 70, y: CY + 30 });
      st.critters.forEach((c, k) => { c.v = k * 2; c.hover = 99; c.vx = c.vy = 0; c.heading = -0.4 + k; });`, 220, 140],
    snail: [`for (let k = 0; k < 3; k++) s.command({ type: 'addCritter', species: 'snail', x: CX - 25 + k * 25, y: CY + (k % 2) * 16 });`, 140, 90],
    tadpole: [`s.command({ type: 'addCritter', species: 'tadpole', x: CX, y: CY }); st.critters.forEach((c) => (c.size = 10));`, 160, 100],
    spawn: [`s.command({ type: 'addCritter', species: 'spawn', x: CX, y: CY });`, 120, 80],
    crawfish: [`for (let k = 0; k < 2; k++) s.command({ type: 'addCritter', species: 'crawfish', x: CX - 25 + k * 50, y: CY + k * 10 }); st.critters.forEach((c, k) => { c.size = 30; c.heading = -0.5 + k * 2.5; c.speed = 0; });`, 170, 110],
  };
  for (const c of S.critters) await shot('wild-' + c.id, crit[c.id][0], crit[c.id][1], crit[c.id][2]);
  const items = {
    leaf: [`for (let k = 0; k < 7; k++) s.command({ type: 'addDebris', kind: 'leaf', x: CX - 45 + (k % 4) * 30, y: CY - 15 + Math.floor(k / 4) * 30 });`, 170, 110],
    twig: [`s.command({ type: 'addDebris', kind: 'twig', x: CX - 20, y: CY }); s.command({ type: 'addDebris', kind: 'twig', x: CX + 30, y: CY + 20 });`, 170, 110],
    drift: [`s.command({ type: 'addDebris', kind: 'drift', x: CX, y: CY }); st.debris[0].size = 120; st.debris[0].rot = 0.3;`, 220, 120],
    aerator: [`s.command({ type: 'placeDevice', kind: 'aerator', x: CX, y: CY });`, 140, 100],
    filter: [`s.command({ type: 'placeDevice', kind: 'filter', x: CX, y: CY });`, 150, 100],
    uv: [`s.command({ type: 'placeDevice', kind: 'uv', x: CX, y: CY });`, 120, 80],
    dead: [`s.command({ type: 'addFish', species: 'kohaku', x: CX + 80, y: CY + 10 }); const f = st.fish[0]; f.size = 180; f.heading = 0.2; f.dead = true; f.decay = 0.15; f.depth = 0;
      for (let i = 0; i < f.pts.length / 2; i++) { f.pts[i * 2] = f.x - Math.cos(0.2) * i * 180 / 13; f.pts[i * 2 + 1] = f.y - Math.sin(0.2) * i * 180 / 13; }`, 300, 150],
  };
  for (const [k, v] of Object.entries(items)) await shot('item-' + k, v[0], v[1], v[2]);
  }
  await browser.close();
})();
