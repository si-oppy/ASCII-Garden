/* Pond simulation. Runs in Electron's main process (shared by every monitor window)
   or directly in the page for browser / Lively / Wallpaper Engine use. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./noise.js'), require('./species.js'), require('./wildlife.js'), require('./terrain.js'), require('./ecology.js'));
  else root.PondSim = factory(root.PondNoise, root.PondSpecies, root.PondWildlife, root.PondTerrain, root.PondEcology);
})(typeof self !== 'undefined' ? self : this, function (N, S, W, TR, E) {
  'use strict';

  const SPINE = 14;
  const STRIDE = 7 + SPINE * 2; // id, phase, amp, depth, speedNorm, size, health (<0: dead, -1-decay), pts...
  const BANK_PX = 46;
  const MAX_FISH = 90, MAX_PLANTS = 400;
  const NAMES = ['Mochi', 'Sora', 'Kumo', 'Hana', 'Yuki', 'Taro', 'Momo', 'Kai', 'Nori', 'Ume', 'Riku', 'Suki', 'Tama',
    'Bubbles', 'Ember', 'Pebble', 'Saffron', 'Biscuit', 'Comet', 'Marble', 'Ripple', 'Koi-chan', 'Basil', 'Juniper', 'Ollie',
    'Dot', 'Pip', 'Fig', 'Sunny', 'Clementine', 'Ziggy', 'Lotus', 'Miso', 'Tofu', 'Ponzu', 'Wasabi', 'Kiku', 'Ren'];

  const DEFAULT_SETTINGS = {
    fontSize: 12, fps: 60, theme: 'auto', banks: true, shadows: true, waterActivity: 1, fishSpeed: 1, wakes: true, fireflies: true, ecosystem: true, renderMode: 'ascii', pixelSize: 4, simSpeed: 1, erosion: true,
  };

  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  // 'auto' follows the local clock
  function resolveTheme(theme, date) {
    if (theme !== 'auto') return theme;
    const d = date || new Date(), h = d.getHours() + d.getMinutes() / 60;
    return h >= 7 && h < 17.5 ? 'day' : (h >= 17.5 && h < 20.5) || (h >= 5 && h < 7) ? 'dusk' : 'night';
  }
  const DIRS = []; for (let i = 0; i < 12; i++) DIRS.push([Math.cos((i / 12) * Math.PI * 2), Math.sin((i / 12) * Math.PI * 2)]);

  function createSim(opts) {
    opts = opts || {};
    const rng = N.mulberry32((opts.seed || Date.now()) >>> 0);
    const st = {
      rects: (opts.rects || [{ x: 0, y: 0, w: 1920, h: 1080 }]).map((r) => ({ ...r })),
      fish: [], plants: [], food: [], ripples: [],
      settings: { ...DEFAULT_SETTINGS }, time: 0, version: 1, nextId: 1, pointer: null,
    };
    const rand = (a, b) => a + (b - a) * rng();
    st.terrain = TR.create(st.rects);
    let terr = st.terrain, terrSent = 0, terrSentT = -1, flowT = 0, waterFlowT = -1;
    const FLOW = [0, 0], FLOW2 = [0, 0];

    function inUnion(x, y) {
      for (const r of st.rects) if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return true;
      return false;
    }
    function bankPx() { return 4; }
    // creatures were sized to read as ASCII; pixel art shows them at ~65%
    const cscale = () => (st.settings.renderMode === 'pixel' ? 0.65 : 1); // banks come from the terrain now
    const wet = (x, y, d) => terr.wet(x, y, d);
    function inWater(x, y, m, d) {
      return wet(x, y, d) && wet(x - m, y, d) && wet(x + m, y, d) && wet(x, y - m, d) && wet(x, y + m, d) &&
        wet(x - m * 0.7, y - m * 0.7, d) && wet(x + m * 0.7, y - m * 0.7, d) && wet(x - m * 0.7, y + m * 0.7, d) && wet(x + m * 0.7, y + m * 0.7, d);
    }
    function nearestWater(x, y, d) {
      for (let r = 16; r < 900; r += 16) for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2, px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
        if (wet(px, py, d)) return { x: px, y: py };
      }
      return null;
    }
    function randomWaterPoint(m) {
      const area = st.rects.reduce((a, r) => a + r.w * r.h, 0);
      for (let tries = 0; tries < 200; tries++) {
        let k = rng() * area, r = st.rects[0];
        for (const rr of st.rects) { k -= rr.w * rr.h; if (k <= 0) { r = rr; break; } }
        const x = r.x + rng() * r.w, y = r.y + rng() * r.h;
        if (inWater(x, y, m)) return { x, y };
      }
      const r = st.rects[0];
      return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    }

    // repulsion from land, rocks and the edge of the monitor layout
    function edge(x, y, margin, look, hx, hy, minD) {
      let ex = 0, ey = 0;
      for (const d of DIRS) {
        if (!wet(x + d[0] * margin, y + d[1] * margin, minD)) { ex -= d[0] * 2.2; ey -= d[1] * 2.2; }
        else if (!wet(x + d[0] * (margin + look), y + d[1] * (margin + look), minD)) {
          const facing = Math.max(0, d[0] * hx + d[1] * hy);
          ex -= d[0] * (0.08 + facing * 1.2); ey -= d[1] * (0.08 + facing * 1.2);
        }
      }
      return [ex, ey];
    }
    function scale() { return clamp(Math.sqrt(st.rects.reduce((a, r) => a + r.w * r.h, 0) / (1920 * 1080)), 0.6, 2.5); }
    let wild = null, eco = null, siltAcc = 0, siltT = 0, siltPending = false, statusCache = null, statusT = -1;

    // ---------- fish ----------
    function makeFish(o) {
      const spec = S.fishById[o.species] || S.fish[0];
      const size = clamp(o.size || rand(spec.len[0], spec.len[1]), 30, 400);
      const p = o.x != null ? { x: o.x, y: o.y } : randomWaterPoint(bankPx() + size * 0.4);
      const heading = o.heading != null ? o.heading : rand(-Math.PI, Math.PI);
      const f = {
        id: o.id || st.nextId++, species: spec.id, size, seed: o.seed != null ? o.seed : Math.floor(rng() * 10000),
        adult: clamp(o.adult || size, 20, 400), name: o.name || NAMES[Math.floor(rng() * NAMES.length)], speedMul: clamp(o.speedMul || 1, 0.2, 3),
        x: p.x, y: p.y, heading, v: spec.speed * 0.5, w: 0, phase: rng() * 10, depth: rand(0.2, 0.8), hunger: rand(0.2, 0.6),
        fleeT: 0, fleeX: 0, fleeY: 0, pts: new Float32Array(SPINE * 2), target: null,
      };
      const seg = size / (SPINE - 1);
      for (let i = 0; i < SPINE; i++) {
        f.pts[i * 2] = f.x - Math.cos(heading) * seg * i;
        f.pts[i * 2 + 1] = f.y - Math.sin(heading) * seg * i;
      }
      st.nextId = Math.max(st.nextId, f.id + 1);
      return f;
    }

    // ---------- hands in the water: lift and move stones, or take hold of a branch and jiggle it ----------
    const MOVABLE = { stone: 1, boulder: 1, flagstone: 1, limb: 1 };
    const JIGGLE = { brush: 1, roots: 1, fallentree: 1, shrub: 1, lily: 1, lotus: 1, hyacinth: 1, lettuce: 1, cattail: 1, reed: 1, papyrus: 1, iris: 1, eelgrass: 1, hornwort: 1 };
    st.shakes = {};
    function grab(x, y) {
      let best = null, bd = 30;
      for (const p of st.plants) {
        if (!MOVABLE[p.type] && !JIGGLE[p.type]) continue;
        let d = Math.hypot(p.x - x, p.y - y) - p.size * 0.4;
        if (p.type === 'fallentree' || p.type === 'limb') { const fx = Math.cos(p.rot), fy = Math.sin(p.rot), u = clamp((x - p.x) * fx + (y - p.y) * fy, -p.size / 2, p.size / 2); d = Math.hypot(x - p.x - fx * u, y - p.y - fy * u) - p.size * 0.05; }
        if (d < bd) { bd = d; best = p; }
      }
      if (!best) return false;
      const move = !!MOVABLE[best.type];
      st.grab = { id: best.id, move, ox: x - best.x, oy: y - best.y, moved: 0 };
      if (move) { flush(best); eco.addSilt(best.x, best.y, -0.02, best.size * 0.5); st.eco.sed = Math.min(1, st.eco.sed + 0.01); addRipple(best.x, best.y, 0.45, 60); } // lifting a stone exposes what lives under it and puffs up silt
      else { st.shakes[best.id] = st.time; flush(best); addRipple(x, y, 0.35, 50); }
      changed();
      return true;
    }
    function touchMove(c) {
      if (typeof c.x !== 'number' || typeof c.y !== 'number') return;
      const g = st.grab;
      if (!g) { addRipple(c.x, c.y, 0.45, 80); return; }
      const p = st.plants.find((q) => q.id === g.id);
      if (!p) { st.grab = null; return; }
      if (g.move) {
        const nx = c.x - g.ox, ny = c.y - g.oy;
        if (inUnion(nx, ny)) { g.moved += Math.hypot(nx - p.x, ny - p.y); p.x = nx; p.y = ny; changed(); }
      } else { // jiggling: shake it and flush whatever is hiding inside
        st.shakes[p.id] = st.time;
        if (rng() < 0.5) flush(p);
        if (rng() < 0.4) addRipple(c.x + rand(-15, 15), c.y + rand(-15, 15), 0.3, 50);
      }
    }
    function touchEnd() {
      const g = st.grab; st.grab = null;
      if (!g) return;
      const p = st.plants.find((q) => q.id === g.id);
      if (p && g.move && wet(p.x, p.y, 0.03)) { addRipple(p.x, p.y, Math.min(1.2, 0.4 + p.size / 150), 80, p.size > 40); startle(p.x, p.y, 200, 1); }
      changed();
    }

    // a dead fish floats belly-up, drifts with the current and slowly breaks down
    function stepDead(f, dt) {
      f.decay = Math.min(1, (f.decay || 0) + dt / 480);
      terr.flowAt(f.x, f.y, FLOW);
      const mx = (FLOW[0] * 0.9 + N.noise1(f.seed + st.time * 0.01) * 4) * dt, my = (FLOW[1] * 0.9 + N.noise1(f.seed + 40 + st.time * 0.01) * 3) * dt;
      if (wet(f.x + mx, f.y + my, 0.02)) { f.x += mx; f.y += my; for (let i = 0; i < SPINE; i++) { f.pts[i * 2] += mx; f.pts[i * 2 + 1] += my; } }
      f.depth += (0 - f.depth) * Math.min(1, dt * 0.3); f.v = 0; f.amp = 0;
    }
    function die(f) {
      const spec = S.fishById[f.species];
      f.dead = true; f.decay = 0; f.fleeT = 0;
      eco.event(`${f.name} the ${spec.name} died${f.why ? ' (' + f.why + ')' : ''}. Net out the body before it fouls the water.`, 'bad');
      changed();
    }

    // how wary each species is (real trout and minnows bolt at a shadow; koi and goldfish are tame)
    const SKITTISH = { minnow: 1, browntrout: 1, rainbowtrout: 0.85, dace: 0.9, shiner: 0.8, orfe: 0.7, chub: 0.7, pumpkinseed: 0.5, comet: 0.3, shubunkin: 0.3, goldfish: 0.2 };
    const COVER_R = { brush: 0.45, roots: 0.4, fallentree: 0.35, limb: 0.35, boulder: 0.6, flagstone: 0.5, stone: 0.6, lily: 0.4, lotus: 0.45, hyacinth: 0.4, lettuce: 0.4, eelgrass: 0.4, hornwort: 0.4, reed: 0.3, cattail: 0.3 };
    const skittish = (f) => SKITTISH[f.species] || 0.1;
    function coverPoint(p, seed) { // somewhere under / beside a piece of cover
      const a = (seed % 628) / 100, along = (p.type === 'fallentree' || p.type === 'limb') ? p.size * (((seed % 97) / 97) - 0.5) * 0.7 : 0, r = p.size * COVER_R[p.type] * 0.5;
      return { x: p.x + Math.cos(p.rot || 0) * along + Math.cos(a) * r * 0.5, y: p.y + Math.sin(p.rot || 0) * along + Math.sin(a) * r * 0.4 };
    }
    function nearestCover(x, y, maxD) {
      let best = null, bd = maxD;
      for (const p of st.plants) if (COVER_R[p.type] != null && wet(p.x, p.y, 0.03)) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = p; } }
      return best;
    }
    // something alarming at (x,y): wary fish nearby flee and dive for cover
    function startle(x, y, radius, strength) {
      for (const f of st.fish) {
        if (f.dead || f.jump) continue;
        const sk = skittish(f), d = Math.hypot(f.x - x, f.y - y);
        if (d > radius * (0.5 + sk) || rng() > sk * strength * 0.7) continue;
        f.fleeT = 0.5 + sk * 0.9; f.fleeX = x; f.fleeY = y;
        if (sk >= 0.5 && strength * sk > 0.45) { const cv = nearestCover(f.x, f.y, 380); if (cv) { f.hideId = cv.id; f.hideT = 4 + sk * 12 + rng() * 6; } }
      }
    }
    // cover was moved or shaken: everything hiding there bursts out
    function flush(p) {
      const R = p.size * (COVER_R[p.type] || 0.4) + 40;
      for (const f of st.fish) {
        if (f.dead || f.jump) continue;
        if (f.hideId === p.id || Math.hypot(f.x - p.x, f.y - p.y) < R) { f.hideId = null; f.hideT = 0; f.fleeT = 1.2; f.fleeX = p.x; f.fleeY = p.y; if (rng() < 0.15 * skittish(f)) startJump(f, Math.atan2(f.y - p.y, f.x - p.x), f.size); }
      }
      wild.flush(p.x, p.y, R, p.id);
    }

    const JUMP_RATE = { orfe: 0.004, browntrout: 0.005, rainbowtrout: 0.006, minnow: 0.003, shiner: 0.003, dace: 0.003, chub: 0.003, pumpkinseed: 0.0015, goldfish: 0.0008, comet: 0.001, shubunkin: 0.001 };
    const INSECT_LEAPERS = { browntrout: 1, rainbowtrout: 1, orfe: 1, chub: 1, pumpkinseed: 1 };
    function startJump(f, ang, dist, prey) {
      const sz = f.size * cscale();
      f.jump = { t: 0, dur: 0.42 + sz / 650, x0: f.x, y0: f.y, x1: f.x + Math.cos(ang) * dist, y1: f.y + Math.sin(ang) * dist, prey: prey ? prey.id : null };
      if (!wet(f.jump.x1, f.jump.y1, 0.08)) { f.jump.x1 = f.x + Math.cos(ang) * dist * 0.3; f.jump.y1 = f.y + Math.sin(ang) * dist * 0.3; }
      f.heading = ang;
      addRipple(f.x, f.y, Math.min(1.4, 0.5 + sz / 300), 75, true);
    }
    // airborne: arc along the jump, tail thrashing; splash on landing
    function stepJump(f, dt) {
      const j = f.jump, sz = f.size * cscale();
      j.t += dt;
      const u = Math.min(1, j.t / j.dur), ox = f.x, oy = f.y;
      f.x = j.x0 + (j.x1 - j.x0) * u; f.y = j.y0 + (j.y1 - j.y0) * u;
      for (let i = 0; i < SPINE; i++) { f.pts[i * 2] += f.x - ox; f.pts[i * 2 + 1] += f.y - oy; }
      f.depth = -Math.sin(Math.PI * u) * (0.6 + Math.min(0.6, 60 / sz));
      f.phase += dt * 22; f.amp = 1.2;
      if (j.prey && u > 0.45) {
        const prey = st.critters.find((c) => c.id === j.prey);
        if (prey && !prey.dead && Math.hypot(prey.x - f.x, prey.y - f.y) < sz * 0.6 + 20) { prey.dead = true; f.hunger = Math.max(0, f.hunger - 0.2); }
        j.prey = null;
      }
      if (u >= 1) { f.jump = null; f.depth = 0.05; addRipple(f.x, f.y, Math.min(1.8, 0.7 + sz / 220), 90, true); }
    }

    function stepFish(f, dt, t) {
      if (f.dead) { stepDead(f, dt); return; }
      if (f.jump) { stepJump(f, dt); return; }
      const spec = S.fishById[f.species];
      const sz = f.size * cscale();
      const margin = 6 + sz * 0.3;
      const hx = Math.cos(f.heading), hy = Math.sin(f.heading);
      let dx = hx, dy = hy;

      // wander: slow, smooth noise-driven turning
      const wn = N.noise1(f.seed * 0.37 + t * 0.11) * 1.6 + N.noise1(f.seed * 1.7 + t * 0.4) * 0.35;
      dx += Math.cos(f.heading + wn) * 0.9; dy += Math.sin(f.heading + wn) * 0.9;

      // edges: look ahead and sample the boundary of the union of monitors
      const look = sz * 0.25 + f.v * 0.6;
      const [ex, ey] = edge(f.x, f.y, margin, look, hx, hy, 0.1);
      dx += ex * 1.6; dy += ey * 1.6;
      if (!wet(f.x, f.y, 0.02)) { // stranded (terrain painted over it, or monitors changed)
        const p = nearestWater(f.x, f.y, 0.1) || randomWaterPoint(margin); f.x = p.x; f.y = p.y;
        for (let i = 0; i < SPINE; i++) { f.pts[i * 2] = f.x; f.pts[i * 2 + 1] = f.y; }
      }
      // currents: face upstream in strong flow (rheotaxis)
      terr.flowAt(f.x, f.y, FLOW);
      const fl = Math.hypot(FLOW[0], FLOW[1]);
      if (fl > 12) { const k = Math.min(1, fl / 60) * 0.9 * (1 + (spec.current || 0)); dx -= (FLOW[0] / fl) * k; dy -= (FLOW[1] / fl) * k; }
      // stream fish look for moving water and hold station in it
      if (spec.current && fl < 35 * spec.current) {
        let best = fl, bx = 0, by = 0;
        for (const d of DIRS) {
          const px = f.x + d[0] * 90, py = f.y + d[1] * 90;
          if (!wet(px, py, 0.1)) continue;
          const v = Math.hypot(...terr.flowAt(px, py, FLOW2));
          if (v > best + 4) { best = v; bx = d[0]; by = d[1]; }
        }
        if (bx || by) { dx += bx * spec.current * 1.6; dy += by * spec.current * 1.6; }
      }

      // separation & schooling
      let sx = 0, sy = 0, ax = 0, ay = 0, cx = 0, cy = 0, nc = 0;
      for (const o of st.fish) {
        if (o === f || o.dead) continue;
        const ox = o.x - f.x, oy = o.y - f.y, d2 = ox * ox + oy * oy;
        const rad = (sz + o.size) * 0.55;
        if (d2 < rad * rad && d2 > 0.01) {
          const d = Math.sqrt(d2), w = (1 - d / rad) * (1 - Math.abs(o.depth - f.depth) * 0.8);
          sx -= (ox / d) * w; sy -= (oy / d) * w;
        }
        if (spec.school > 0 && o.species === f.species && d2 < (sz * 4) ** 2) {
          ax += Math.cos(o.heading); ay += Math.sin(o.heading); cx += o.x; cy += o.y; nc++;
        }
      }
      dx += sx * 1.8; dy += sy * 1.8;
      if (nc) {
        const k = spec.school;
        const al = Math.hypot(ax, ay) || 1; dx += (ax / al) * k * 0.9; dy += (ay / al) * k * 0.9;
        const tx = cx / nc - f.x, ty = cy / nc - f.y, tl = Math.hypot(tx, ty) || 1;
        if (tl > sz * 1.2) { dx += (tx / tl) * k * 0.6; dy += (ty / tl) * k * 0.6; }
      }

      // obstacles: emergent plants & stones
      for (const p of st.plants) {
        const ps = S.plantById[p.type];
        if (!ps || !ps.solid) continue;
        const r = p.size * ps.solid + sz * 0.3 + 10;
        const ox = f.x - p.x, oy = f.y - p.y, d2 = ox * ox + oy * oy, R = r + look;
        if (d2 < R * R && d2 > 0.01) {
          const d = Math.sqrt(d2), w = d < r ? 2.5 : (1 - (d - r) / look) * 1.2;
          dx += (ox / d) * w; dy += (oy / d) * w;
        }
      }

      // food
      let speedBoost = 1, targetDepth = 0.5 + N.noise1(f.seed + t * 0.05) * 0.45;
      const sk = skittish(f);
      // hiding: hold station under cover until the coast is clear
      if (f.hideId) {
        const cv = st.plants.find((p) => p.id === f.hideId);
        f.hideT -= dt;
        if (!cv || f.hideT <= 0) { f.hideId = null; }
        else {
          const q = coverPoint(cv, f.seed), ox = q.x - f.x, oy = q.y - f.y, d = Math.hypot(ox, oy) || 1;
          dx += (ox / d) * 2.5 * Math.min(1, d / 40); dy += (oy / d) * 2.5 * Math.min(1, d / 40);
          targetDepth = 0.85; if (d < 30) speedBoost = 0.3;
        }
      } else if (sk >= 0.7 && st.eco.sun > 0.3 && !st.food.length) { // wary fish loiter near cover in daylight
        const cv = nearestCover(f.x, f.y, 420);
        if (cv) { const q = coverPoint(cv, f.seed), ox = q.x - f.x, oy = q.y - f.y, d = Math.hypot(ox, oy) || 1; if (d > 60) { dx += (ox / d) * sk * 0.5; dy += (oy / d) * sk * 0.5; } }
      }
      // small, wary fish keep clear of big fish and turtles
      if (sk >= 0.5 && sz < 110) {
        for (const o of st.fish) if (!o.dead && o.size > 150 && Math.abs(o.x - f.x) < 140 && Math.abs(o.y - f.y) < 140) { const ox = f.x - o.x, oy = f.y - o.y, d = Math.hypot(ox, oy) || 1; if (d < 130) { dx += (ox / d) * sk * 1.5; dy += (oy / d) * sk * 1.5; } }
        for (const c of st.critters) if (c.code === 1 && c.state !== 2 && Math.abs(c.x - f.x) < 130 && Math.abs(c.y - f.y) < 130 && Math.hypot(c.x - f.x, c.y - f.y) < 110 && rng() < dt * 2 * sk) { startle(c.x, c.y, 120, 1); break; }
      }
      f.target = null;
      if (st.food.length && f.hunger > 0.15 && !(f.hideId && sk > 0.6) && !(f.fleeT > 0)) {
        let best = null, bd = 900 * 900;
        for (const fd of st.food) { const d2 = (fd.x - f.x) ** 2 + (fd.y - f.y) ** 2; if (d2 < bd) { bd = d2; best = fd; } }
        if (best) {
          const d = Math.sqrt(bd) || 1, w = 2.2 + f.hunger * 2;
          dx += ((best.x - f.x) / d) * w; dy += ((best.y - f.y) / d) * w;
          speedBoost = 1.25 + f.hunger * 0.6; targetDepth = 0.02; f.target = best;
          if (d < sz * 0.12 + 9) {
            st.food.splice(st.food.indexOf(best), 1);
            f.hunger = Math.max(0, f.hunger - 0.3); eco.waste(0.00035);
            addRipple(best.x, best.y, 0.55, 70);
          }
        }
      }
      // hunt striders / tadpoles
      if (!f.target && wild) {
        const prey = wild.fishPrey(f);
        if (prey) { const ox = prey.x - f.x, oy = prey.y - f.y, d = Math.hypot(ox, oy) || 1; dx += (ox / d) * 1.4; dy += (oy / d) * 1.4; targetDepth = 0.15; speedBoost = Math.max(speedBoost, 1.2); }
      }
      // scavenge dead fish
      if (!f.target && f.hunger > 0.25 && sz > 50) {
        for (const o of st.fish) if (o.dead) {
          const ox = o.x - f.x, oy = o.y - f.y, d = Math.hypot(ox, oy);
          if (d < 220 && d > 1) { dx += (ox / d) * 1.2; dy += (oy / d) * 1.2; targetDepth = 0.05; if (d < sz * 0.2 + 14) { o.decay = Math.min(1, o.decay + 0.004 * dt); f.hunger = Math.max(0, f.hunger - 0.002 * dt); } break; }
        }
      }
      // low oxygen: gasp at the surface
      const tol = E.fishTol(f.species);
      if (st.eco.DO < tol.doMin + 0.4) { targetDepth = 0.01; if (rng() < dt * 0.8) addRipple(f.x + hx * sz * 0.08, f.y + hy * sz * 0.08, 0.3, 40); }
      // curiosity: tame fish drift toward a resting pointer; wary fish give it a wide berth
      const ptr = st.pointer;
      if (ptr && ptr.calm && sk < 0.5) {
        const ox = ptr.x - f.x, oy = ptr.y - f.y, d = Math.hypot(ox, oy);
        if (d < 380 && d > sz * 0.6) { const w = 0.8 * (1 - d / 380) + 0.2; dx += (ox / d) * w; dy += (oy / d) * w; targetDepth = 0.15; }
      }
      // flee
      if (f.fleeT > 0) {
        f.fleeT -= dt;
        const ox = f.x - f.fleeX, oy = f.y - f.fleeY, d = Math.hypot(ox, oy) || 1;
        const w = 4 * Math.min(1, f.fleeT);
        dx += (ox / d) * w; dy += (oy / d) * w; speedBoost = Math.max(speedBoost, 1 + 2.6 * Math.min(1, f.fleeT * 1.5));
        targetDepth = 0.85;
      }

      // smooth angular PD steering
      const target = Math.atan2(dy, dx);
      const delta = wrap(target - f.heading);
      const maxW = spec.turn * (f.fleeT > 0 ? 2.2 : 1) * (100 / Math.max(60, sz)) ** 0.3;
      f.w += (delta * 3.2 - f.w * 2.6) * dt * (f.fleeT > 0 ? 3 : 1);
      f.w = clamp(f.w, -maxW, maxW);
      f.heading = wrap(f.heading + f.w * dt);

      // speed: cruise / glide cycles
      const cruise = 0.5 + 0.5 * (N.noise1(f.seed * 3.1 + t * 0.17) * 0.5 + 0.5);
      const base = spec.speed * f.speedMul * st.settings.fishSpeed * (0.7 + 0.3 * sz / spec.len[1]);
      const tv = base * cruise * speedBoost * (1 - Math.min(0.5, Math.abs(f.w) * 0.15)) * (0.45 + 0.55 * (f.health == null ? 1 : f.health));
      f.v += (tv - f.v) * Math.min(1, dt * (tv > f.v ? (f.fleeT > 0 ? 6 : 1.6) : 0.7));
      f.x += (Math.cos(f.heading) * f.v + FLOW[0] * 0.5) * dt;
      f.y += (Math.sin(f.heading) * f.v + FLOW[1] * 0.5) * dt;
      targetDepth = Math.min(targetDepth, terr.depthAt(f.x, f.y) * 0.95);

      const sn = f.v / sz;
      f.phase += dt * Math.PI * 2 * (0.55 + sn * 2.1);
      f.amp = clamp(0.3 + sn * 1.1 + Math.abs(f.w) * 0.12, 0.25, 1.6);
      f.depth += (clamp(targetDepth, 0, 1) - f.depth) * dt * (f.fleeT > 0 ? 1.5 : 0.25);
      f.hunger = clamp(f.hunger + dt / 600 - eco.grazing() * dt * 0.0012, 0, 1); // slow hunger; fish graze algae and plants
      if (eco.fishHealth(f, dt) <= 0) { die(f); return; }
      if (st.settings.ecosystem) {
        if (f.size < f.adult) f.size = Math.min(f.adult, f.size + dt * (f.adult / 900) * (1.2 - f.hunger));
        if (f.depth < 0.3 && f.hunger > 0.35 && rng() < dt * 0.5 && wild && wild.nibble(f.x, f.y, 2)) f.hunger -= 0.03;
      }

      if (st.settings.wakes && f.depth < 0.25 && sn > 0.9 && rng() < dt * 4) addRipple(f.x, f.y, 0.25, 60);
      if (st.settings.wakes && f.depth < 0.06 && f.v > 8 && rng() < dt * 1.5) addRipple(f.x + hx * sz * 0.1, f.y + hy * sz * 0.1, 0.2, 35); // back breaking the surface
      // leaps: spontaneous, startled, or at a low-flying dragonfly
      if ((f.health == null || f.health > 0.6) && f.depth < 0.45 && terr.depthAt(f.x, f.y) > 0.15) {
        const jr = JUMP_RATE[f.species] || 0.0006;
        let prey = null;
        if (INSECT_LEAPERS[f.species] && f.hunger > 0.2) for (const c of st.critters) if (c.code === 5 && !c.dead && c.state !== 1 && c.a < 0.95 && Math.abs(c.x - f.x) < 160 && Math.abs(c.y - f.y) < 160 && Math.hypot(c.x - f.x, c.y - f.y) < 150) { prey = c; break; }
        if (prey && rng() < dt * 1.2) startJump(f, Math.atan2(prey.y - f.y, prey.x - f.x), Math.hypot(prey.x - f.x, prey.y - f.y), prey);
        else if (rng() < dt * (jr + (f.fleeT > 0 && (spec.school > 0.5) ? 0.4 : 0))) startJump(f, f.heading, sz * 0.9 + f.v * 0.5);
        else if (f.depth < 0.1 && f.hunger > 0.4 && rng() < dt * 0.25) addRipple(f.x + hx * sz * 0.08, f.y + hy * sz * 0.08, 0.3, 40); // sipping at the surface
      }
      if (f.depth < 0.08 && rng() < dt * 0.15) addRipple(f.x + hx * sz * 0.05, f.y + hy * sz * 0.05, 0.35, 45);

      // spine: follow-the-leader with bend limit
      const P = f.pts, seg = sz / (SPINE - 1), maxBend = 0.32;
      P[0] = f.x; P[1] = f.y;
      let prevAng = f.heading;
      for (let i = 1; i < SPINE; i++) {
        const px = P[(i - 1) * 2], py = P[(i - 1) * 2 + 1];
        let ang = Math.atan2(py - P[i * 2 + 1], px - P[i * 2]);
        const db = wrap(ang - prevAng);
        if (db > maxBend) ang = prevAng + maxBend; else if (db < -maxBend) ang = prevAng - maxBend;
        P[i * 2] = px - Math.cos(ang) * seg; P[i * 2 + 1] = py - Math.sin(ang) * seg;
        prevAng = ang;
      }
    }

    // ---------- effects ----------
    function addRipple(x, y, amp, speed, splash) {
      if (amp >= 0.8 && wild) startle(x, y, 50 + amp * 100, Math.min(1, amp - 0.2)); // a splash sends wary fish for cover
      st.ripples.push({ x, y, t0: st.time, amp: Math.min(1.9, amp), speed: speed || 90, splash: !!splash });
      if (st.ripples.length > 120) st.ripples.shift();
    }

    // ---------- things in the water disturb the current ----------
    const OBST_R = { stone: 0.45, boulder: 0.45, flagstone: 0.4, brush: 0.35, cattail: 0.18, reed: 0.18, papyrus: 0.16, iris: 0.16, horsetail: 0.2, lotus: 0.14 };
    let obstSig = '', obstList = [], obstT = 0, emitT = 0;
    function syncObstacles() {
      const list = [], parts = [];
      for (const p of st.plants) {
        if (OBST_R[p.type] != null) {
          if (!wet(p.x, p.y, 0.02)) continue;
          list.push({ x: p.x, y: p.y, r: p.size * OBST_R[p.type], id: p.id });
        } else if (p.type === 'fallentree' || p.type === 'limb') {
          const L = p.size * 0.5, fx = Math.cos(p.rot), fy = Math.sin(p.rot);
          list.push({ ax: p.x - fx * L, ay: p.y - fy * L, bx: p.x + fx * L, by: p.y + fy * L, w: p.size * (p.type === 'fallentree' ? 0.05 : 0.04), id: p.id });
        } else continue;
        parts.push(p.id + ':' + Math.round(p.x) + ',' + Math.round(p.y) + ',' + Math.round(p.size));
      }
      const sig = parts.join('|');
      if (sig !== obstSig) { obstSig = sig; obstList = list; terr.setObstacles(list); }
    }
    // bow waves where the current hits an obstacle; they drift away downstream
    function emitWakes() {
      for (const o of obstList) {
        const pts = o.r != null ? [[o.x, o.y, o.r]] : [[o.ax, o.ay, o.w], [(o.ax + o.bx) / 2, (o.ay + o.by) / 2, o.w], [o.bx, o.by, o.w]];
        for (const [x, y, r] of pts) {
          let fx = 0, fy = 0, nn = 0;
          for (const d of DIRS) { const px = x + d[0] * (r + 12), py = y + d[1] * (r + 12); if (wet(px, py, 0.04) && !terr.blockedAt(px, py)) { terr.flowAt(px, py, FLOW2); fx += FLOW2[0]; fy += FLOW2[1]; nn++; } }
          if (!nn) continue;
          fx /= nn; fy /= nn;
          const sp = Math.hypot(fx, fy);
          if (sp < 8 || rng() > sp / 60) continue;
          const ux = fx / sp, uy = fy / sp, side = (rng() - 0.5) * r * 1.2;
          const ex = x - ux * (r + 3) - uy * side, ey = y - uy * (r + 3) + ux * side;
          if (wet(ex, ey, 0.03)) addRipple(ex, ey, clamp(0.12 + sp / 160, 0.12, 0.42), 30);
        }
      }
    }

    // ---------- plants ----------
    function makePlant(o) {
      const spec = S.plantById[o.type];
      if (!spec) return null;
      return {
        id: o.id || st.nextId++, type: spec.id, x: o.x, y: o.y,
        size: clamp(o.size || rand(spec.size[0], spec.size[1]), 10, 300),
        rot: o.rot != null ? o.rot : rand(0, Math.PI * 2), seed: o.seed != null ? o.seed : Math.floor(rng() * 100000),
        flower: o.flower != null ? o.flower : rng() < 0.55,
      };
    }

    // fallen trees and roots grow out from the nearest bank into the water
    function orientFromBank(p) {
      for (let r = 16; r < 520; r += 16) for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2, x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
        if (!wet(x, y, 0.02)) {
          p.rot = a + Math.PI;
          const reach = p.type === 'fallentree' ? p.size * 0.42 : p.type === 'roots' ? p.size * 0.2 : 0;
          if (reach) { p.x = x + Math.cos(p.rot) * reach; p.y = y + Math.sin(p.rot) * reach; }
          return p;
        }
      }
      return p;
    }
    const ORIENT = { fallentree: 1, roots: 1 };

    function distToFish(f, x, y) {
      let best = Infinity;
      for (let i = 0; i < SPINE; i++) best = Math.min(best, Math.hypot(f.pts[i * 2] - x, f.pts[i * 2 + 1] - y));
      return best;
    }

    function changed() { st.version++; }

    function command(c) {
      if (!c || typeof c !== 'object') return;
      const num = (v) => typeof v === 'number' && isFinite(v);
      switch (c.type) {
        case 'feed':
          if (!num(c.x) || !num(c.y)) return;
          for (let i = 0; i < (c.count || 5); i++) {
            const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 26;
            st.food.push({ x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r * 0.8, t0: st.time, vx: rand(-4, 4), vy: rand(-4, 4) });
          }
          if (st.food.length > 160) st.food.splice(0, st.food.length - 160);
          addRipple(c.x, c.y, 0.6, 80); eco.tutorialEvent('feed');
          break;
        case 'touch':
          if (!num(c.x) || !num(c.y)) return;
          if (!c.soft && grab(c.x, c.y)) break; // picked something up (or took hold of a branch)
          addRipple(c.x, c.y, c.soft ? 0.45 : 1, c.soft ? 80 : 110);
          if (!c.soft) wild.scare(c.x, c.y);
          if (!c.soft) for (const f of st.fish) {
            const d = distToFish(f, c.x, c.y);
            if (d < 260) { f.fleeT = 0.6 + (1 - d / 260) * 0.9; f.fleeX = c.x; f.fleeY = c.y; }
          }
          break;
        case 'pointer':
          st.pointer = num(c.x) && num(c.y) ? { x: c.x, y: c.y, calm: !!c.calm } : null;
          if (st.pointer && num(c.speed) && c.speed > 900) startle(c.x, c.y, 150, Math.min(1, c.speed / 2500)); // a sudden movement overhead
          break;
        case 'plant': {
          if (!num(c.x) || !num(c.y) || st.plants.length >= MAX_PLANTS) return;
          const p = makePlant({ type: c.species, x: c.x, y: c.y, size: c.size });
          if (p && ORIENT[p.type]) orientFromBank(p);
          if (p) { st.plants.push(p); addRipple(c.x, c.y, 0.4, 70); eco.tutorialEvent('plants'); if (p.type === 'hornwort' || p.type === 'eelgrass') eco.tutorialEvent('oxygenator'); changed(); }
          break;
        }
        case 'remove': {
          if (!num(c.x) || !num(c.y)) return;
          let bestP = null, bp = Infinity;
          for (const p of st.plants) {
            const d = Math.hypot(p.x - c.x, p.y - c.y) - p.size * 0.5;
            if (d < bp) { bp = d; bestP = p; }
          }
          let bestF = null, bf = Infinity;
          if (c.fish !== false) for (const f of st.fish) { const d = distToFish(f, c.x, c.y) - f.size * 0.12; if (d < bf) { bf = d; bestF = f; } }
          const ne = eco.nearestRemovable(c.x, c.y);
          if (ne && ne.d < 14) { eco.removeById(ne.type, ne.id); addRipple(c.x, c.y, 0.4, 70); break; }
          const nc = wild.nearest(c.x, c.y);
          if (nc && nc.d < 14 && nc.d <= bf && nc.d <= bp) { wild.command({ type: 'removeCritter', id: nc.c.id }); break; }
          if (bestF && bf < 14 && bf <= bp) { st.fish.splice(st.fish.indexOf(bestF), 1); addRipple(bestF.x, bestF.y, 0.7, 90); changed(); }
          else if (bestP && bp < 14) { st.plants.splice(st.plants.indexOf(bestP), 1); addRipple(bestP.x, bestP.y, 0.5, 80); changed(); }
          break;
        }
        case 'addFish': {
          if (st.fish.length >= MAX_FISH || !S.fishById[c.species]) return;
          const f = makeFish({ species: c.species, x: num(c.x) ? c.x : undefined, y: num(c.y) ? c.y : undefined, size: c.size, name: c.name });
          f.depth = 0.05; f.fleeT = 0.8; f.fleeX = f.x - Math.cos(f.heading) * 50; f.fleeY = f.y - Math.sin(f.heading) * 50;
          f.health = 1; st.fish.push(f); addRipple(f.x, f.y, 0.8, 90); eco.tutorialEvent('fish'); changed();
          break;
        }
        case 'removeFish': {
          const i = st.fish.findIndex((f) => f.id === c.id);
          if (i >= 0) { addRipple(st.fish[i].x, st.fish[i].y, 0.7, 90); st.fish.splice(i, 1); changed(); }
          break;
        }
        case 'updateFish': {
          const f = st.fish.find((f) => f.id === c.id);
          if (!f || !c.patch) return;
          if (typeof c.patch.name === 'string') f.name = c.patch.name.slice(0, 24);
          if (num(c.patch.size)) f.size = clamp(c.patch.size, 30, 400);
          if (num(c.patch.speedMul)) f.speedMul = clamp(c.patch.speedMul, 0.2, 3);
          if (typeof c.patch.species === 'string' && S.fishById[c.patch.species]) f.species = c.patch.species;
          changed();
          break;
        }
        case 'settings':
          if (c.patch && typeof c.patch === 'object') {
            for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in c.patch && typeof c.patch[k] === typeof DEFAULT_SETTINGS[k]) st.settings[k] = c.patch[k];
            if (st.settings.renderMode !== 'pixel') st.settings.renderMode = 'ascii';
            st.settings.pixelSize = clamp(Math.round(st.settings.pixelSize), 2, 10);
            st.settings.simSpeed = clamp(Math.round(st.settings.simSpeed), 1, 50);
            changed();
          }
          break;
        case 'addCritter': case 'removeCritter': case 'updateCritter': wild.command(c); break;
        case 'terrain':
          if (!num(c.x) || !num(c.y) || !['water', 'land', 'deepen', 'shallow', 'rock', 'unrock', 'smooth'].includes(c.op)) return;
          terr.paint(c.op, c.x, c.y, clamp(num(c.r) ? c.r : 40, 8, 300));
          break;
        case 'stream':
          if (Array.isArray(c.pts) && c.pts.length >= 4 && c.pts.length <= 2000 && c.pts.every(num)) { terr.addStream(c.pts, c.w); addRipple(c.pts[0], c.pts[1], 0.5, 80); }
          break;
        case 'streamErase': if (num(c.x) && num(c.y)) terr.eraseStreams(c.x, c.y, clamp(num(c.r) ? c.r : 30, 4, 300)); break;
        case 'terrainPreset': if (TR.PRESETS[c.size] != null) { terr.generate(c.size, Math.floor(rng() * 1000) + 1); changed(); } break;
        case 'clearStreams': terr.streams = []; terr.recomputeFlow(); terr.version++; break;
        case 'clearPlants': st.plants = []; changed(); break;
        case 'clearAll': st.fish = []; st.plants = []; st.food = []; st.ripples = []; st.critters = []; st.debris = []; st.devices = []; changed(); break;
        case 'reset': { const hb = ['pond', 'stream', 'mixed'].includes(c.habitat) ? c.habitat : undefined; if (c.scenario === 'neglected') scenarioNeglected(hb); else scenarioEstablished(hb); changed(); break; }
        case 'chooseHabitat': if (['pond', 'stream', 'mixed'].includes(c.habitat)) { scenarioNeglected(c.habitat); changed(); } break;
        case 'touchMove': touchMove(c); break;
        case 'touchEnd': touchEnd(); break;
        case 'waterChange': case 'topUp': case 'additive': case 'net': case 'vacuum': case 'placeDevice': case 'deviceAt': case 'removeDevice': case 'addDebris': case 'tutorial':
          eco.command(c); if (c.type === 'vacuum' || c.type === 'net') { siltPending = true; changed(); }
          break;
      }
    }

    function placeNear(type, size, where) { // where: 'bank' (just off the shore), 'fast' (in the current), 'slow' or anywhere
      let p = randomWaterPoint(where === 'bank' ? 8 : 16);
      for (let k = 0; k < 40; k++) {
        const q = randomWaterPoint(where === 'bank' ? 8 : 16), sp = Math.hypot(...terr.flowAt(q.x, q.y, FLOW2));
        if (where === 'bank' ? !inWater(q.x, q.y, 110) : where === 'fast' ? sp > 30 : where === 'slow' ? sp < 10 : true) { p = q; break; }
      }
      const pl = makePlant({ type, x: p.x, y: p.y, size });
      if (!pl) return null;
      if (ORIENT[type]) orientFromBank(pl);
      st.plants.push(pl);
      return pl;
    }
    function addFishN(species, n, health) { for (let i = 0; i < n; i++) { const f = makeFish({ species }); f.health = health == null ? 1 : health; st.fish.push(f); } }
    function scenarioEstablished(habitat) {
      habitat = habitat || 'mixed';
      st.fish = []; st.plants = []; st.food = []; st.firstRun = false;
      eco.established(habitat);
      if (habitat === 'stream') {
        const sc = scale();
        for (const [sp, n] of [['dace', 6], ['chub', 3], ['browntrout', 1], ['rainbowtrout', 1], ['minnow', 8]]) addFishN(sp, Math.round(n * sc));
        for (const [type, n, where] of [['cattail', 3, 'bank'], ['reed', 4, 'bank'], ['iris', 2, 'bank'], ['horsetail', 2, 'bank'], ['eelgrass', 3, 'slow'], ['hornwort', 2, 'slow'],
          ['roots', 2, 'bank'], ['limb', 2, 'fast'], ['fallentree', 1, 'bank'], ['boulder', 2, 'fast'], ['stone', 5, 'fast'], ['flagstone', 2, 'bank'], ['brush', 2, 'slow'], ['shrub', 3, 'bank'], ['lily', 2, 'slow'], ['pebbles', 3, 'fast']])
          for (let k = 0; k < Math.round(n * sc); k++) placeNear(type, undefined, where);
        wild.load([]);
        for (const k of ['slider', 'greenfrog', 'leopardfrog']) wild.command({ type: 'addCritter', species: k, ...randomWaterPoint(20) });
        for (let k = 0; k < 4; k++) { const st0 = st.plants.filter((p) => p.type === 'stone' || p.type === 'boulder'); const r = st0[k % Math.max(1, st0.length)]; if (r) wild.command({ type: 'addCritter', species: 'crawfish', x: r.x, y: r.y }); }
        for (let k = 0; k < 5; k++) wild.command({ type: 'addCritter', species: 'strider', ...randomWaterPoint(20) });
        wild.command({ type: 'addCritter', species: 'dragonfly', ...randomWaterPoint(20) });
      } else { populateDefault(); wild.load([]); wild.populate(); }
      for (const f of st.fish) f.health = 1;
    }
    // a run-down pond for the guided setup: green water, sludge, low level, rotting debris, two struggling goldfish
    function scenarioNeglected(habitat) {
      habitat = habitat || 'pond';
      st.fish = []; st.plants = []; st.food = []; st.firstRun = false;
      eco.neglected(habitat);
      if (habitat === 'stream') { // a run-down stream: choked with fallen wood and leaves, a few struggling fish
        for (const [type, n, where] of [['limb', 3, 'fast'], ['brush', 2, 'slow'], ['roots', 1, 'bank'], ['reed', 2, 'bank'], ['stone', 4, 'fast'], ['boulder', 1, 'fast']]) for (let k = 0; k < n; k++) placeNear(type, undefined, where);
        addFishN('dace', 3, 0.5); addFishN('chub', 1, 0.55);
        wild.load([]);
        for (const p of st.plants.filter((q) => q.type === 'stone').slice(0, 2)) wild.command({ type: 'addCritter', species: 'crawfish', x: p.x, y: p.y });
        for (let k = 0; k < 3; k++) wild.command({ type: 'addCritter', species: 'strider', ...randomWaterPoint(20) });
        return;
      }
      const place = (type, size, nearBank) => {
        let p = randomWaterPoint(20);
        if (nearBank) for (let k = 0; k < 30; k++) { const q = randomWaterPoint(8); if (!inWater(q.x, q.y, 120)) { p = q; break; } }
        const pl = makePlant({ type, x: p.x, y: p.y, size }); if (pl) st.plants.push(pl);
      };
      for (let k = 0; k < 3; k++) place('duckweed', rand(130, 170));
      place('lily', 60); place('lily', 50); place('cattail', 60, true);
      for (let k = 0; k < 2; k++) { const f = makeFish({ species: 'goldfish', size: rand(70, 90) }); f.health = 0.45; f.hunger = 0.75; st.fish.push(f); }
      if (habitat === 'mixed') { addFishN('dace', 2, 0.55); placeNear('limb', undefined, 'fast'); placeNear('stone', undefined, 'fast'); }
      wild.load([]);
      wild.command({ type: 'addCritter', species: 'snail', ...randomWaterPoint(20) });
      wild.command({ type: 'addCritter', species: 'snail', ...randomWaterPoint(20) });
      for (let k = 0; k < 3; k++) wild.command({ type: 'addCritter', species: 'strider', ...randomWaterPoint(20) });
    }

    function populateDefault() {
      const fishPlan = [['kohaku', 2], ['sanke', 1], ['showa', 1], ['tancho', 1], ['ogon', 1], ['asagi', 1], ['chagoi', 1], ['goldfish', 3], ['comet', 1], ['shubunkin', 2], ['orfe', 6],
        ['minnow', 7], ['shiner', 3], ['pumpkinseed', 1], ['dace', 3]];
      const area = st.rects.reduce((a, r) => a + r.w * r.h, 0) / (1920 * 1080);
      const scale = clamp(Math.sqrt(area), 0.6, 2.5);
      for (const [sp, n] of fishPlan) for (let i = 0; i < Math.round(n * scale); i++) st.fish.push(makeFish({ species: sp }));
      const plantPlan = [['lily', 9], ['lotus', 2], ['duckweed', 4], ['lettuce', 3], ['hyacinth', 2], ['cattail', 3], ['reed', 3], ['iris', 2], ['papyrus', 1], ['horsetail', 2], ['eelgrass', 4], ['hornwort', 3], ['stone', 3], ['poppy', 3],
        ['boulder', 1], ['flagstone', 2], ['pebbles', 2], ['roots', 1], ['brush', 1], ['shrub', 2], ['fallentree', 1], ['limb', 1]];
      for (const [type, n] of plantPlan) for (let i = 0; i < Math.round(n * scale); i++) {
        const spec = S.plantById[type];
        const edge = spec.kind === 'emergent' || spec.kind === 'decor';
        let p = randomWaterPoint(bankPx() + 20);
        if (edge) { // marginal plants hug the banks
          for (let k = 0; k < 30; k++) { const q = randomWaterPoint(bankPx() + 10); if (!inWater(q.x, q.y, bankPx() + 140)) { p = q; break; } }
        }
        const pl = makePlant({ type, x: p.x, y: p.y });
        if (ORIENT[type]) orientFromBank(pl);
        if (type === 'lily') { // lilies come in clusters
          for (let k = 0; k < 2; k++) {
            const q = { x: p.x + rand(-90, 90), y: p.y + rand(-60, 60) };
            if (inWater(q.x, q.y, bankPx())) st.plants.push(makePlant({ type, x: q.x, y: q.y }));
          }
        }
        st.plants.push(pl);
      }
    }

    function step(dt) {
      dt = Math.min(dt, 0.05);
      st.time += dt;
      const t = st.time;
      for (const f of st.fish) stepFish(f, dt, t);
      if (st.settings.ecosystem && st.fish.length < Math.round(30 * scale())) {
        for (const f of st.fish) {
          if (!f.dead && (f.health == null || f.health > 0.8) && f.size >= f.adult * 0.95 && f.hunger < 0.25 && rng() < dt / 450) {
            const spec = S.fishById[f.species];
            const fry = makeFish({ species: f.species, x: f.x - Math.cos(f.heading) * f.size * 0.5, y: f.y - Math.sin(f.heading) * f.size * 0.5, size: Math.max(22, spec.len[0] * 0.18), adult: rand(spec.len[0], spec.len[1]), heading: f.heading });
            if (inUnion(fry.x, fry.y)) { st.fish.push(fry); addRipple(fry.x, fry.y, 0.3, 50); changed(); }
            break;
          }
        }
      }
      wild.step(dt, t);
      eco.step(dt);
      const before = st.fish.length;
      st.fish = st.fish.filter((f) => { if (f.dead && f.decay >= 1) { eco.addSilt(f.x, f.y, 0.04, 20); return false; } return true; });
      if (st.fish.length !== before) changed();
      for (let i = st.food.length - 1; i >= 0; i--) {
        const fd = st.food[i];
        terr.flowAt(fd.x, fd.y, FLOW);
        fd.x += (fd.vx + FLOW[0]) * dt; fd.y += (fd.vy + FLOW[1]) * dt; fd.vx *= 0.995; fd.vy *= 0.995;
        if (t - fd.t0 > 50) { eco.waste(0.0008, fd.x, fd.y); st.food.splice(i, 1); } // uneaten food rots
        else if (!wet(fd.x, fd.y, 0.02)) st.food.splice(i, 1);
      }
      obstT += dt; emitT += dt;
      if (obstT > 1) { obstT = 0; syncObstacles(); }
      if (emitT > 0.25) { emitT = 0; emitWakes(); }
      terr.stepWater(dt);
      siltAcc += eco.takeSiltDirty();
      if (siltAcc > 0.4 || (siltAcc > 0 && t - siltT > 4)) { siltPending = true; siltAcc = 0; siltT = t; changed(); }
      while (st.ripples.length && t - st.ripples[0].t0 > 5) st.ripples.shift();
      // terrain edits: recompute the flow and publish at most ~8 times a second
      if (terr.waterFlowDirty && !terr.flowDirty && Math.abs(t - waterFlowT) > 0.7) { waterFlowT = t; terr.recomputeFlow(); terr.version++; }
      if (terr.version !== terrSent && t - terrSentT > 0.12) {
        if (terr.flowDirty) terr.recomputeFlow();
        terrSent = terr.version; terrSentT = t; changed();
      }
    }

    function snapshot() {
      const fish = new Float32Array(st.fish.length * STRIDE);
      st.fish.forEach((f, i) => {
        const o = i * STRIDE;
        fish[o] = f.id; fish[o + 1] = f.phase; fish[o + 2] = f.amp || 0.4; fish[o + 3] = f.depth; fish[o + 4] = f.v / (f.size * cscale()); fish[o + 5] = f.size * cscale();
        fish[o + 6] = f.dead ? -1 - (f.decay || 0) : f.health == null ? 1 : f.health;
        fish.set(f.pts, o + 7);
      });
      const food = new Float32Array(st.food.length * 3);
      st.food.forEach((fd, i) => { food[i * 3] = fd.x; food[i * 3 + 1] = fd.y; food[i * 3 + 2] = st.time - fd.t0; });
      const rip = new Float32Array(st.ripples.length * 4);
      st.ripples.forEach((r, i) => { rip[i * 4] = r.x; rip[i * 4 + 1] = r.y; rip[i * 4 + 2] = r.t0; rip[i * 4 + 3] = (r.splash ? r.amp + 2 : r.amp) + Math.floor(r.speed) * 4; });
      if (statusT !== Math.floor(st.time) || !statusCache) { // per-animal status for the inspector, refreshed once a second
        statusT = Math.floor(st.time);
        statusCache = st.fish.map((f) => [f.id, f.dead ? -1 : +(f.health == null ? 1 : f.health).toFixed(3), +f.hunger.toFixed(3), f.dead ? 'dead' : f.why || ''])
          .concat(st.critters.filter((c) => c.health != null).map((c) => [c.id, +c.health.toFixed(3), 0, c.why || '']));
      }
      const shk = []; for (const id in st.shakes) { const age = st.time - st.shakes[id]; if (age < 0.8) shk.push(+id, age); else delete st.shakes[id]; }
      return { t: st.time, v: st.version, fish, food, rip, crit: wild.snapshot(), deb: eco.snapshotDebris(), eco: eco.readings(), status: statusCache, shk };
    }

    function worldInfo(withTerrain) {
      return {
        terrainVersion: terr.version, terrain: withTerrain ? terr.forRender() : undefined,
        version: st.version, rects: st.rects.map((r) => ({ ...r })), settings: { ...st.settings },
        plants: st.plants.map((p) => ({ ...p })),
        fish: st.fish.map((f) => ({ id: f.id, species: f.species, size: f.size, seed: f.seed, name: f.name, speedMul: f.speedMul })),
        critters: wild.meta(),
        devices: st.devices.map((d) => ({ ...d })), tutorial: eco.tutorialInfo(), firstRun: !!st.firstRun, habitat: st.habitat || 'mixed',
        silt: siltPending || withTerrain ? ((siltPending = false), terr.siltBytes()) : undefined,
      };
    }

    function serialize() {
      return {
        v: 1, settings: { ...st.settings }, firstRun: !!st.firstRun,
        fish: st.fish.map((f) => ({ id: f.id, species: f.species, size: f.size, adult: f.adult, seed: f.seed, name: f.name, speedMul: f.speedMul, x: f.x, y: f.y, heading: f.heading, health: f.health, hunger: f.hunger, dead: f.dead, decay: f.decay })),
        critters: wild.serialize(), terrain: terr.serialize(), eco: eco.serialize(),
        plants: st.plants.map((p) => ({ id: p.id, type: p.type, x: p.x, y: p.y, size: p.size, rot: p.rot, seed: p.seed, flower: p.flower })),
      };
    }

    function load(data) {
      try {
        if (!data || data.v !== 1) return false;
        if (data.settings) command({ type: 'settings', patch: data.settings });
        if (!terr.load(data.terrain)) terr.generate(data.settings && data.settings.banks === false ? 'full' : 'large', 1);
        st.fish = []; st.plants = [];
        for (const f of data.fish || []) if (S.fishById[f.species] && st.fish.length < MAX_FISH) {
          const ok = typeof f.x === 'number' && inWater(f.x, f.y, 10, 0.1);
          const nf = makeFish({ ...f, x: ok ? f.x : undefined, y: ok ? f.y : undefined });
          nf.health = typeof f.health === 'number' ? f.health : 1; if (typeof f.hunger === 'number') nf.hunger = f.hunger;
          if (f.dead) { nf.dead = true; nf.decay = f.decay || 0; }
          st.fish.push(nf);
        }
        for (const p of data.plants || []) if (inUnion(p.x, p.y) && st.plants.length < MAX_PLANTS) { const pl = makePlant(p); if (pl) st.plants.push(pl); }
        if (Array.isArray(data.critters)) wild.load(data.critters); else wild.populate(); // older saves gain wildlife
        if (!eco.load(data.eco)) eco.established(data.habitat || 'mixed', true); // older saves: clean water and basic equipment
        st.firstRun = !!data.firstRun;
        for (const o of [...st.fish, ...st.plants, ...st.critters]) st.nextId = Math.max(st.nextId, o.id + 1);
        changed();
        return true;
      } catch (e) { return false; }
    }

    function setRects(rects) {
      if (!rects || !rects.length) return;
      st.rects = rects.map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h }));
      const old = terr;
      terr = st.terrain = TR.create(st.rects); terr.generate('large', 1); terr.inherit(old);
      st.plants = st.plants.filter((p) => inUnion(p.x, p.y));
      changed();
    }

    function addPlant(o) { const p = makePlant(o); if (p) st.plants.push(p); return p; }
    eco = E.create({ st, rng, rand, terr: () => terr, inWater, wet, nearestWater, randomWaterPoint, addRipple, changed, scale });
    wild = W.create({
      st, rng, rand, inUnion, inWater, randomWaterPoint, addRipple, bankPx, changed, edge, scale, addPlant,
      cscale, suits: (k) => eco.suits(k), eatSilt: (x, y, a) => eco.addSilt(x, y, -a, 12), critHealth: (c, dt) => eco.critHealth(c, dt), event: (t, l) => eco.event(t, l), waste: (a) => eco.waste(a), flowAt: (x, y, o) => terr.flowAt(x, y, o), depthAt: (x, y) => terr.depthAt(x, y), nearestWater,
      randomName: () => NAMES[Math.floor(rng() * NAMES.length)], timeOfDay: () => resolveTheme(st.settings.theme),
    });
    if (opts.state && load(opts.state)) { /* restored */ } else { scenarioNeglected('pond'); st.firstRun = true; } // first start: ask stream / pond / either

    return {
      step, snapshot, worldInfo, serialize, command, setRects,
      get version() { return st.version; }, get _state() { return st; }, get terrainVersion() { return terr.version; }, get time() { return st.time; }, get settings() { return st.settings; },
    };
  }

  return { createSim, resolveTheme, SPINE, STRIDE, BANK_PX, DEFAULT_SETTINGS, CSTRIDE: W.CSTRIDE, DSTRIDE: E.DSTRIDE };
});
