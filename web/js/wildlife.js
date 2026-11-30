/* Pond wildlife & ecology: turtles, frogs (with a full spawn -> tadpole -> froglet life cycle),
   water striders, whirligig beetles, dragonflies, snails, plus plant growth / grazing.
   Plugged into the simulation through a small context object (see sim.js). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./noise.js'), require('./species.js'));
  else root.PondWildlife = factory(root.PondNoise, root.PondSpecies);
})(typeof self !== 'undefined' ? self : this, function (N, S) {
  'use strict';
  const CSTRIDE = 11; // id, code, x, y, heading, phase, state, a, b, size, variant
  const MAX_CRIT = 160;
  const PI = Math.PI;
  const wrap = (a) => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const PERCH = { lily: 0.32, lotus: 0.22, poppy: 0.3, hyacinth: 0.3, lettuce: 0.3, stone: 0.3, boulder: 0.28, flagstone: 0.35, fallentree: 0.08, limb: 0.1 };
  const BASK = { stone: 26, boulder: 0, flagstone: 0, fallentree: 0, limb: 0 }; // turtles haul out on these (min size)
  const COVER = { stone: 1, boulder: 1, flagstone: 1, roots: 1, brush: 1, fallentree: 1, limb: 1, pebbles: 1 }; // crawfish hide here
  const TALL = { cattail: 1, reed: 1, papyrus: 1, iris: 1, horsetail: 1, lotus: 1 };
  const FROGS = ['greenfrog', 'leopardfrog', 'bullfrog'];

  function create(ctx) {
    const st = ctx.st, rng = ctx.rng, rand = ctx.rand, FL = [0, 0];
    st.critters = [];
    let ecoT = 0, natT = 0;
    const plantMap = () => { const m = new Map(); for (const p of st.plants) m.set(p.id, p); return m; };
    let plants = new Map();
    const count = (code) => st.critters.reduce((n, c) => n + (c.code === code && !c.dead), 0);
    const eco = () => st.settings.ecosystem;

    function make(kind, o) {
      o = o || {};
      const sp = S.critterById[kind];
      if (!sp) return null;
      const size = clamp(o.size || rand(sp.size[0], sp.size[1]), 4, 200);
      const p = o.x != null ? { x: o.x, y: o.y } : ctx.randomWaterPoint(ctx.bankPx() + 20);
      const c = {
        id: o.id || st.nextId++, kind, code: sp.code, v: sp.v != null ? sp.v : o.v != null ? o.v : Math.floor(rng() * 3),
        x: p.x, y: p.y, heading: o.heading != null ? o.heading : rand(-PI, PI), w: 0, speed: 0, vx: 0, vy: 0,
        phase: rng() * 10, state: 0, timer: rand(3, 12), act: 0, a: 0, b: 0, size, adult: o.adult || size,
        name: sp.named ? o.name || ctx.randomName() : '', age: o.age || 0, group: o.group || 0, life: rand(150, 320),
        seed: Math.floor(rng() * 1e5), fleeT: 0, perch: null, jump: null, target: null, spin: 3, hover: 0,
      };
      st.nextId = Math.max(st.nextId, c.id + 1);
      if (c.code === 1) c.a = 0.5;
      if (c.code === 2) c.state = 2;
      if (c.code === 5) { c.a = 1; c.life = rand(160, 360); }
      if (c.code === 7) c.life = rand(200, 320);
      return c;
    }
    function add(kind, o) {
      if (st.critters.length >= MAX_CRIT) return null;
      const c = make(kind, o);
      if (!c) return null;
      st.critters.push(c);
      if (S.critterById[kind].named) ctx.changed();
      return c;
    }

    // ---------------------------------------------------------------- helpers
    function perches() {
      const out = [];
      for (const p of st.plants) {
        const k = PERCH[p.type];
        if (k && (p.type !== 'lily' || p.size >= 30)) out.push({ p, r: p.size * k });
      }
      return out;
    }
    function freePerch(c, p) { return !st.critters.some((o) => o !== c && o.code === 2 && ((o.perch && o.perch.id === p.id) || (o.jump && o.jump.perch && o.jump.perch.id === p.id))); }
    function bankSpot(c, m) {
      for (let k = 0; k < 40; k++) {
        const q = ctx.randomWaterPoint(ctx.bankPx() + m);
        if (!ctx.inWater(q.x, q.y, ctx.bankPx() + m + 50) && Math.hypot(q.x - c.x, q.y - c.y) < 900) return q;
      }
      return null;
    }
    function steer(c, dx, dy, dt, k1, k2, maxW) {
      const delta = wrap(Math.atan2(dy, dx) - c.heading);
      c.w += (delta * k1 - c.w * k2) * dt;
      c.w = clamp(c.w, -maxW, maxW);
      c.heading = wrap(c.heading + c.w * dt);
    }
    function avoidSolids(c, r0, look, skipId) {
      let ax = 0, ay = 0;
      for (const p of st.plants) {
        const ps = S.plantById[p.type];
        if (!ps || !ps.solid || p.id === skipId) continue;
        const r = p.size * ps.solid + r0, ox = c.x - p.x, oy = c.y - p.y, d2 = ox * ox + oy * oy, R = r + look;
        if (d2 < R * R && d2 > 0.01) { const d = Math.sqrt(d2), w = d < r ? 2.5 : (1 - (d - r) / look) * 1.2; ax += (ox / d) * w; ay += (oy / d) * w; }
      }
      return [ax, ay];
    }
    function relocateIfLost(c) {
      if (!ctx.inWater(c.x, c.y, 0, 0.02)) {
        const p = ctx.nearestWater(c.x, c.y, 0.05) || ctx.randomWaterPoint(ctx.bankPx() + 20);
        c.x = p.x; c.y = p.y; c.perch = null; c.jump = null; if (c.code === 2) c.state = 2; if (c.code === 1 && c.state === 2) c.state = 0;
      }
    }
    function nibble(x, y, amt) {
      if (!eco()) return false;
      for (const p of st.plants) {
        if (p.type === 'duckweed' && (p.x - x) ** 2 + (p.y - y) ** 2 < (p.size * 0.8) ** 2) { p.nibbled = (p.nibbled || 0) + amt; return true; }
      }
      return false;
    }

    // ---------------------------------------------------------------- turtles
    function stepTurtle(c, dt, t) {
      if (c.size < c.adult) c.size = Math.min(c.adult, c.size + dt * 0.5);
      const sz = c.size, base = 20 * (0.75 + 0.25 * sz / 110) * st.settings.fishSpeed;
      if (c.state === 2) { // basking
        c.timer -= dt;
        if (c.target && c.target.did) { const lg = (st.debris || []).find((d) => d.id === c.target.did); if (lg) { c.x = lg.x; c.y = lg.y; } else c.timer = 0; } c.a += (-0.25 - c.a) * Math.min(1, dt * 0.8); c.b *= Math.exp(-dt * 2);
        c.heading = wrap(c.heading + Math.sin(t * 0.07 + c.seed) * 0.03 * dt);
        if (c.timer <= 0 || (c.target && c.target.pid && !plants.get(c.target.pid) && c.target.pid > 0)) { c.state = 0; c.timer = rand(70, 200); ctx.addRipple(c.x, c.y, 0.7, 80, true); c.speed = base; c.target = null; }
        return;
      }
      const hx = Math.cos(c.heading), hy = Math.sin(c.heading);
      let dx = hx, dy = hy, tgtDepth = 0.45 + N.noise1(c.seed + t * 0.03) * 0.4, boost = 1;
      const wn = N.noise1(c.seed * 0.3 + t * 0.06) * 1.4;
      dx += Math.cos(c.heading + wn) * 0.8; dy += Math.sin(c.heading + wn) * 0.8;
      if (c.state === 0) {
        c.timer -= dt;
        if (c.timer <= 0) { // go bask: nearest free stone, else the bank
          let best = null, bd = Infinity, log = null;
          for (const p of st.plants) {
            if (BASK[p.type] == null || p.size < BASK[p.type]) continue;
            if (st.critters.some((o) => o !== c && o.code === 1 && o.target && o.target.pid === p.id)) continue;
            const d = Math.hypot(p.x - c.x, p.y - c.y); if (d < bd) { bd = d; best = p; }
          }
          for (const d of st.debris || []) { // driftwood big enough to climb on
            if (d.kind !== 'drift' || d.size < 70) continue;
            if (st.critters.some((o) => o !== c && o.code === 1 && o.target && o.target.did === d.id)) continue;
            const q = Math.hypot(d.x - c.x, d.y - c.y) * 0.8; if (q < bd) { bd = q; best = null; log = d; }
          }
          const along = best && (best.type === 'fallentree' || best.type === 'limb') ? best.size * rand(-0.1, 0.3) : 0; // a spot along the trunk
          c.target = log ? { x: log.x, y: log.y, did: log.id } : best ? { x: best.x + Math.cos(best.rot) * along, y: best.y + Math.sin(best.rot) * along, pid: best.id } : bankSpot(c, sz * 0.25);
          if (c.target) { c.state = 1; c.seekT = 0; } else c.timer = 30;
        }
      }
      let margin = ctx.bankPx() + sz * 0.45;
      if (c.state === 1 && c.target && c.target.did) { const lg = (st.debris || []).find((d) => d.id === c.target.did); if (lg) { c.target.x = lg.x; c.target.y = lg.y; } else { c.state = 0; c.timer = 20; c.target = null; } }
      if (c.state === 1 && c.target) {
        const ox = c.target.x - c.x, oy = c.target.y - c.y, d = Math.hypot(ox, oy) || 1;
        dx += (ox / d) * 3; dy += (oy / d) * 3; tgtDepth = 0.05; margin = ctx.bankPx() + sz * 0.15;
        if (c.target.pid && !plants.get(c.target.pid)) { c.state = 0; c.timer = 20; c.target = null; }
        else if (d < Math.max(10, sz * 0.22)) { c.state = 2; c.timer = rand(35, 100); c.x = c.target.x; c.y = c.target.y; ctx.addRipple(c.x, c.y, 0.45, 60); return; }
        c.seekT = (c.seekT || 0) + dt;
        if (c.seekT > 70) { c.state = 0; c.timer = rand(30, 90); c.target = null; c.seekT = 0; }
        if (d < 120) boost = Math.max(0.25, d / 120);
      }
      const e = ctx.edge(c.x, c.y, margin, sz * 0.4 + c.speed, hx, hy); dx += e[0] * 1.6; dy += e[1] * 1.6;
      const av = avoidSolids(c, sz * 0.45 + 6, sz * 0.5, c.target && c.target.pid); dx += av[0]; dy += av[1];
      if (st.food.length && c.state === 0) {
        let best = null, bd = 650 * 650;
        for (const fd of st.food) { const d2 = (fd.x - c.x) ** 2 + (fd.y - c.y) ** 2; if (d2 < bd) { bd = d2; best = fd; } }
        if (best) {
          const d = Math.sqrt(bd) || 1; dx += ((best.x - c.x) / d) * 2.5; dy += ((best.y - c.y) / d) * 2.5; boost = 1.6; tgtDepth = 0.05;
          if (Math.hypot(best.x - (c.x + hx * sz * 0.62), best.y - (c.y + hy * sz * 0.62)) < 14) { st.food.splice(st.food.indexOf(best), 1); ctx.addRipple(best.x, best.y, 0.5, 70); }
        }
      }
      if (c.fleeT > 0) {
        c.fleeT -= dt; const ox = c.x - c.fx, oy = c.y - c.fy, d = Math.hypot(ox, oy) || 1;
        dx += (ox / d) * 4; dy += (oy / d) * 4; boost = 3; tgtDepth = 0.9;
      }
      steer(c, dx, dy, dt, 2.2, 2.4, c.fleeT > 0 ? 1.8 : 0.9);
      const tv = base * boost * (0.6 + 0.4 * (N.noise1(c.seed * 2 + t * 0.1) * 0.5 + 0.5));
      c.speed += (tv - c.speed) * Math.min(1, dt * (c.fleeT > 0 ? 4 : 1));
      c.x += Math.cos(c.heading) * c.speed * dt; c.y += Math.sin(c.heading) * c.speed * dt;
      c.phase += dt * (1 + (c.speed / sz) * 7);
      c.b = clamp(c.speed / base, 0, 2);
      const wasDeep = c.a > 0.12;
      c.a += (tgtDepth - c.a) * Math.min(1, dt * 0.35);
      if (c.a < 0.12 && (wasDeep || rng() < dt * 0.05)) ctx.addRipple(c.x + Math.cos(c.heading) * sz * 0.6, c.y + Math.sin(c.heading) * sz * 0.6, 0.3, 45); // nose up for air
      if (c.a < 0.35 && rng() < dt * 0.4) nibble(c.x, c.y, 3);
      relocateIfLost(c);
    }

    // ---------------------------------------------------------------- frogs
    function jumpTo(c, perch, point) {
      const p = perch ? perch.p : null;
      const dest = p ? { x: p.x + perch.dx, y: p.y + perch.dy } : point;
      const d = Math.hypot(dest.x - c.x, dest.y - c.y);
      c.heading = Math.atan2(dest.y - c.y, dest.x - c.x);
      c.jump = { x0: c.x, y0: c.y, x1: dest.x, y1: dest.y, t: 0, dur: 0.32 + d / 520, h: clamp(d / 180, 0.25, 1), perch: p ? { id: p.id, dx: perch.dx, dy: perch.dy } : null };
      if (!c.perch) ctx.addRipple(c.x, c.y, 0.35, 60);
      c.perch = null; c.state = 1; c.b = 0;
    }
    function perchTarget(p, r) { const a = rng() * 2 * PI, k = Math.sqrt(rng()) * r; return { p, dx: Math.cos(a) * k, dy: Math.sin(a) * k * 0.8 }; }
    function leavePerch(c, awayX, awayY) {
      const cands = perches().filter((q) => { const d = Math.hypot(q.p.x - c.x, q.p.y - c.y); return d > 35 && d < 300 && freePerch(c, q.p); });
      if (awayX == null && cands.length && rng() < 0.72) { const q = cands[Math.floor(rng() * cands.length)]; jumpTo(c, perchTarget(q.p, q.r), null); return; }
      let ang = awayX != null ? Math.atan2(c.y - awayY, c.x - awayX) : c.heading + rand(-1, 1);
      for (let k = 0; k < 8; k++) {
        const d = rand(60, 120), x = c.x + Math.cos(ang) * d, y = c.y + Math.sin(ang) * d;
        if (ctx.inWater(x, y, ctx.bankPx() + 8)) { jumpTo(c, null, { x, y }); return; }
        ang += 0.8;
      }
      c.timer = rand(3, 8);
    }
    function nearestPrey(c, R) {
      let best = null, bd = R;
      for (const o of st.critters) {
        if (o.dead || !((o.code === 5 && (o.state === 1 || o.a < 0.75)) || o.code === 3)) continue;
        const d = Math.hypot(o.x - c.x, o.y - c.y); if (d < bd) { bd = d; best = o; }
      }
      return best ? { o: best, d: bd } : null;
    }
    function stepFrog(c, dt, t, night) {
      c.age += dt;
      if (c.size < c.adult) c.size = Math.min(c.adult, c.size + dt * (c.adult / 320));
      const adult = c.size >= c.adult * 0.9;
      if (c.perch && (c.state === 0 || c.state >= 3)) {
        const p = plants.get(c.perch.id);
        if (!p) { c.perch = null; c.state = 2; c.timer = rand(8, 20); ctx.addRipple(c.x, c.y, 0.6, 70); }
        else { c.x = p.x + c.perch.dx; c.y = p.y + c.perch.dy; }
      }
      if (c.state === 0) {
        c.timer -= dt;
        const prey = adult || c.size > 22 ? nearestPrey(c, 25 + c.size * 0.9) : null;
        if (prey) { c.state = 4; c.act = 0.36; c.prey = prey.o.id; c.preyD = prey.d; c.heading = Math.atan2(prey.o.y - c.y, prey.o.x - c.x); return; }
        if (rng() < dt * (night ? 0.07 : 0.012) && adult) { c.state = 3; c.act = 1.6; return; }
        if (eco() && adult && c.perch && rng() < dt / 260 && count(8) < 2 && count(7) < 22 * ctx.scale() && count(2) < 10 * ctx.scale()) {
          const a = rng() * 2 * PI, x = c.x + Math.cos(a) * c.size, y = c.y + Math.sin(a) * c.size;
          if (ctx.inWater(x, y, ctx.bankPx())) { const s = add('spawn', { x, y }); if (s) s.v = c.v; }
        }
        if (c.timer <= 0) leavePerch(c);
      } else if (c.state === 3) { // croak
        c.act -= dt; c.b = clamp(1 - c.act / 1.6, 0, 1);
        if (c.act <= 0) { c.state = 0; c.b = 0; }
      } else if (c.state === 4) { // tongue
        c.act -= dt; const u = 1 - c.act / 0.36;
        c.b = Math.sin(PI * clamp(u, 0, 1)) * c.preyD;
        if (u > 0.5 && c.prey) {
          const o = st.critters.find((q) => q.id === c.prey);
          if (o && !o.dead && Math.hypot(o.x - c.x, o.y - c.y) < c.preyD + 25) { o.dead = true; }
          c.prey = null;
        }
        if (c.act <= 0) { c.state = 0; c.b = 0; }
      } else if (c.state === 1) { // jumping
        const j = c.jump; j.t += dt;
        const u = Math.min(1, j.t / j.dur);
        c.x = j.x0 + (j.x1 - j.x0) * u; c.y = j.y0 + (j.y1 - j.y0) * u; c.a = Math.sin(PI * u) * j.h;
        if (u >= 1) {
          c.a = 0; c.jump = null;
          if (j.perch && plants.get(j.perch.id)) { c.perch = j.perch; c.state = 0; c.timer = rand(6, 35); ctx.addRipple(c.x, c.y, 0.25, 50); }
          else { c.state = 2; c.timer = rand(8, 25); c.target = null; ctx.addRipple(c.x, c.y, 0.8, 85, true); }
        }
      } else { // swimming
        c.phase += dt * 5;
        const kick = Math.max(0, Math.sin(c.phase));
        c.timer -= dt; c.a = -0.3;
        if (!c.target || (c.target.p && !plants.get(c.target.p.id))) {
          const cands = perches().filter((q) => freePerch(c, q.p) && Math.hypot(q.p.x - c.x, q.p.y - c.y) < 500);
          if (cands.length) { cands.sort((a, b) => Math.hypot(a.p.x - c.x, a.p.y - c.y) - Math.hypot(b.p.x - c.x, b.p.y - c.y)); c.target = { p: cands[0].p, r: cands[0].r }; }
          else if (c.timer < 0) { const q = bankSpot(c, 6); if (q) c.target = { x: q.x, y: q.y, bank: true }; }
        }
        let dx = Math.cos(c.heading), dy = Math.sin(c.heading);
        if (c.target) {
          const tx = c.target.p ? c.target.p.x : c.target.x, ty = c.target.p ? c.target.p.y : c.target.y;
          const ox = tx - c.x, oy = ty - c.y, d = Math.hypot(ox, oy) || 1;
          dx += (ox / d) * 3; dy += (oy / d) * 3;
          if (c.target.p && d < c.target.r + c.size * 0.9) { const q = c.target; c.target = null; jumpTo(c, perchTarget(q.p, q.r * 0.6), null); return; }
          if (c.target.bank && d < 10) { c.target = null; c.state = 0; c.timer = rand(10, 30); return; }
        } else { const wn = N.noise1(c.seed + t * 0.2) * 1.5; dx += Math.cos(c.heading + wn); dy += Math.sin(c.heading + wn); }
        const e = ctx.edge(c.x, c.y, ctx.bankPx() + (c.target && c.target.bank ? 0 : 10), 30, dx, dy); dx += e[0] * 1.5; dy += e[1] * 1.5;
        steer(c, dx, dy, dt, 4, 3, 3);
        const sp = (8 + 50 * kick) * (c.fleeT > 0 ? 1.8 : 1);
        c.x += Math.cos(c.heading) * sp * dt; c.y += Math.sin(c.heading) * sp * dt;
      }
      if (c.fleeT > 0) c.fleeT -= dt;
      relocateIfLost(c);
    }

    // ---------------------------------------------------------------- insects & small fry
    function fishNear(x, y, R, maxDepth) {
      for (const f of st.fish) if (f.depth < maxDepth && Math.abs(f.x - x) < R && Math.abs(f.y - y) < R && Math.hypot(f.x - x, f.y - y) < R) return f;
      return null;
    }
    function stepStrider(c, dt) {
      c.timer -= dt;
      if (c.timer <= 0) {
        c.timer = rand(0.25, 1.6);
        let ang = c.heading + rand(-1.3, 1.3);
        const e = ctx.edge(c.x, c.y, ctx.bankPx() * 0.6 + 14, 60, Math.cos(ang), Math.sin(ang));
        if (e[0] || e[1]) ang = Math.atan2(e[1] + Math.sin(ang) * 0.3, e[0] + Math.cos(ang) * 0.3);
        const f = fishNear(c.x, c.y, 90, 0.45);
        if (f) { ang = Math.atan2(c.y - f.y, c.x - f.x) + rand(-0.4, 0.4); c.timer = rand(0.15, 0.5); }
        const imp = rand(50, 140) * (c.fleeT > 0 || f ? 1.8 : 1);
        c.vx += Math.cos(ang) * imp; c.vy += Math.sin(ang) * imp; c.b = 1;
        ctx.addRipple(c.x, c.y, 0.12, 28); // each stroke dimples the surface
      }
      const fr = Math.exp(-dt * 2.2), ox = c.x, oy = c.y;
      c.vx *= fr; c.vy *= fr; c.x += c.vx * dt; c.y += c.vy * dt; c.b *= Math.exp(-dt * 3);
      if (!ctx.inWater(c.x, c.y, ctx.bankPx() * 0.6)) { c.x = ox; c.y = oy; c.vx *= -0.6; c.vy *= -0.6; }
      const sp = Math.hypot(c.vx, c.vy);
      if (sp > 6) c.heading = wrap(c.heading + wrap(Math.atan2(c.vy, c.vx) - c.heading) * Math.min(1, dt * 8));
      c.phase += dt * (1 + sp * 0.05);
      if (c.fleeT > 0) c.fleeT -= dt;
    }
    function stepWhirligig(c, dt, groups) {
      c.timer -= dt;
      if (c.timer <= 0) { c.timer = rand(0.4, 2); c.spin = (rng() < 0.5 ? -1 : 1) * rand(2.5, 6.5); }
      let turn = c.spin;
      const g = groups.get(c.group);
      if (g && g.n > 1) { const ox = g.x / g.n - c.x, oy = g.y / g.n - c.y; if (Math.hypot(ox, oy) > 32) turn += wrap(Math.atan2(oy, ox) - c.heading) * 3; }
      const e = ctx.edge(c.x, c.y, ctx.bankPx() + 12, 40, Math.cos(c.heading), Math.sin(c.heading));
      if (e[0] || e[1]) turn += wrap(Math.atan2(e[1], e[0]) - c.heading) * 5;
      c.heading = wrap(c.heading + turn * dt);
      const sp = 55 * (c.fleeT > 0 ? 2.6 : 1);
      c.x += Math.cos(c.heading) * sp * dt; c.y += Math.sin(c.heading) * sp * dt;
      if (rng() < dt * 0.5) ctx.addRipple(c.x, c.y, 0.12, 28);
      c.phase += dt * 8;
      if (c.fleeT > 0) c.fleeT -= dt;
      relocateIfLost(c);
    }
    function stepDragonfly(c, dt, t) {
      c.phase += dt * 45; c.age += dt;
      if (c.state === 1) { // perched
        const p = c.perch && plants.get(c.perch.id);
        if (!p) { c.state = 0; c.hover = 0; c.perch = null; }
        else { c.x = p.x + c.perch.dx; c.y = p.y + c.perch.dy; c.a += (0.35 - c.a) * Math.min(1, dt * 3); c.timer -= dt; if (c.timer <= 0) { c.state = 0; c.perch = null; c.hover = 0; } return; }
      }
      if (c.state === 0 && eco() && c.age > c.life) { // fly away
        c.state = 2; const a = rng() * 2 * PI; c.target = { x: c.x + Math.cos(a) * 4000, y: c.y + Math.sin(a) * 4000 };
      }
      c.a += (1 - c.a) * Math.min(1, dt * 2);
      if (c.state === 0 && c.hover > 0) {
        c.hover -= dt;
        const jx = N.noise1(c.seed + t * 1.7) * 30, jy = N.noise1(c.seed + 9 + t * 1.5) * 30;
        c.vx += (jx - c.vx) * Math.min(1, dt * 3); c.vy += (jy - c.vy) * Math.min(1, dt * 3);
      } else {
        if (!c.target) {
          const r = rng();
          if (r < 0.25) {
            const tall = st.plants.filter((p) => TALL[p.type] && Math.hypot(p.x - c.x, p.y - c.y) < 700);
            if (tall.length) { const p = tall[Math.floor(rng() * tall.length)], a = rng() * 2 * PI, k = p.size * rand(0.15, 0.45); c.target = { x: p.x + Math.cos(a) * k, y: p.y + Math.sin(a) * k, perch: { id: p.id, dx: Math.cos(a) * k, dy: Math.sin(a) * k } }; }
          }
          if (!c.target) {
            for (let k = 0; k < 10; k++) {
              const x = c.x + rand(-380, 380), y = c.y + rand(-260, 260);
              if (ctx.inWater(x, y, ctx.bankPx() + 10)) { c.target = { x, y, dip: r > 0.85 }; break; }
            }
            if (!c.target) c.target = ctx.randomWaterPoint(ctx.bankPx() + 30);
          }
        }
        const ox = c.target.x - c.x, oy = c.target.y - c.y, d = Math.hypot(ox, oy) || 1;
        const vmax = Math.min(240, d * 3 + 20);
        c.vx += ((ox / d) * vmax - c.vx) * Math.min(1, dt * 4); c.vy += ((oy / d) * vmax - c.vy) * Math.min(1, dt * 4);
        if (c.state === 2 && !ctx.inUnion(c.x, c.y) && !ctx.inUnion(c.x - c.vx * 0.5, c.y - c.vy * 0.5)) { c.dead = true; return; }
        if (c.state === 0 && d < 7) {
          const tg = c.target; c.target = null;
          if (tg.perch && plants.get(tg.perch.id)) { c.state = 1; c.perch = tg.perch; c.timer = rand(4, 22); c.vx = c.vy = 0; return; }
          if (tg.dip) { ctx.addRipple(c.x, c.y, 0.3, 50); c.a = 0.25; }
          c.hover = rand(0.3, 2.2);
        }
      }
      if (c.fleeT > 0) { c.fleeT -= dt; c.hover = 0; }
      c.x += c.vx * dt; c.y += c.vy * dt;
      const sp = Math.hypot(c.vx, c.vy);
      if (sp > 25) c.heading = wrap(c.heading + wrap(Math.atan2(c.vy, c.vx) - c.heading) * Math.min(1, dt * 9));
    }
    function stepSnail(c, dt, t) {
      c.heading = wrap(c.heading + N.noise1(c.seed + t * 0.05) * 0.4 * dt);
      const nx = c.x + Math.cos(c.heading) * 4 * dt, ny = c.y + Math.sin(c.heading) * 4 * dt;
      if (ctx.inWater(nx, ny, ctx.bankPx() + 6)) { c.x = nx; c.y = ny; } else c.heading = wrap(c.heading + PI * 0.6);
      c.phase += dt;
    }
    function stepTadpole(c, dt) {
      c.age += dt;
      c.size = Math.min(16, c.size + dt * 0.03);
      c.phase += dt * 14; c.timer -= dt;
      if (c.timer <= 0) { c.timer = rand(0.5, 2.5); c.speed = rand(14, 38); c.heading = wrap(c.heading + rand(-1.2, 1.2)); }
      let dx = Math.cos(c.heading), dy = Math.sin(c.heading);
      let cx = 0, cy = 0, n = 0;
      for (const o of st.critters) if (o.code === 7 && o !== c && Math.abs(o.x - c.x) < 120 && Math.abs(o.y - c.y) < 120) { cx += o.x; cy += o.y; n++; }
      if (n) { const ox = cx / n - c.x, oy = cy / n - c.y, d = Math.hypot(ox, oy) || 1; if (d > 25) { dx += (ox / d) * 0.6; dy += (oy / d) * 0.6; } }
      const f = fishNear(c.x, c.y, 70, 1.1);
      if (f) { dx += (c.x - f.x) * 0.05; dy += (c.y - f.y) * 0.05; c.speed = Math.max(c.speed, 55); if (!c.hideId) seekHide(c); }
      if (c.hideId) { // sheltering in weed, roots or under a pad
        const cv = plants.get(c.hideId); c.hideT -= dt;
        if (!cv || c.hideT <= 0) c.hideId = null;
        else { const ox = cv.x + ((c.seed % 40) - 20) * cv.size / 120 - c.x, oy = cv.y + ((c.seed % 31) - 15) * cv.size / 120 - c.y, d = Math.hypot(ox, oy) || 1; dx += (ox / d) * 2; dy += (oy / d) * 2; if (d < 12) c.speed *= 0.9; }
      }
      const e = ctx.edge(c.x, c.y, ctx.bankPx() + 10, 30, dx, dy); dx += e[0] * 2; dy += e[1] * 2;
      steer(c, dx, dy, dt, 5, 3, 4);
      c.speed *= Math.exp(-dt * 1.2);
      c.x += Math.cos(c.heading) * c.speed * dt; c.y += Math.sin(c.heading) * c.speed * dt;
      relocateIfLost(c);
      if (c.age > c.life && st.critters.length < MAX_CRIT) { // metamorphosis! (most tadpoles never make it)
        c.dead = true;
        if (rng() < 0.6 || count(2) >= 8 * ctx.scale()) return;
        const kind = FROGS[c.v % 3], sp = S.critterById[kind];
        const fr = make(kind, { x: c.x, y: c.y, size: sp.size[0] * 0.42, adult: rand(sp.size[0], sp.size[1]) });
        fr.state = 2; fr.timer = 5; st.critters.push(fr); ctx.changed();
      }
    }
    // crawfish: walk the bottom, scavenge food and dead fish, graze detritus, hide under cover by day
    function stepCrawfish(c, dt, night) {
      const sz = c.size;
      c.phase += dt * (c.speed > 2 ? 7 : 0.8);
      if (c.fleeT > 0) { // tail-flip backwards
        c.fleeT -= dt;
        const nx = c.x - Math.cos(c.heading) * 120 * dt, ny = c.y - Math.sin(c.heading) * 120 * dt;
        if (ctx.inWater(nx, ny, 0, 0.05)) { c.x = nx; c.y = ny; }
        c.speed = 120; return;
      }
      for (const f of st.fish) if (!f.dead && f.size > 110 && Math.abs(f.x - c.x) < 70 && Math.abs(f.y - c.y) < 70 && Math.hypot(f.x - c.x, f.y - c.y) < 55 && rng() < dt * 3) {
        c.heading = Math.atan2(f.y - c.y, f.x - c.x); c.fleeT = 0.4; return;
      }
      let tx = null, ty = null, want = 11, best = null, bd = 260;
      for (const fd of st.food) { const d = Math.hypot(fd.x - c.x, fd.y - c.y); if (d < bd) { bd = d; best = fd; } }
      for (const f of st.fish) if (f.dead) { const d = Math.hypot(f.x - c.x, f.y - c.y); if (d < bd) { bd = d; best = f; } }
      if (best) {
        tx = best.x; ty = best.y;
        if (bd < sz * 0.5 + 6) { want = 0; if (best.species) best.decay = Math.min(1, best.decay + 0.003 * dt); else st.food.splice(st.food.indexOf(best), 1); }
      } else if (!night) {
        let cv = null, cd = 420;
        for (const p of st.plants) if (COVER[p.type]) { const d = Math.hypot(p.x - c.x, p.y - c.y); if (d < cd) { cd = d; cv = p; } }
        if (cv) { // tuck right under it, so the cover hides you
          const a = (c.seed % 628) / 100, log = cv.type === 'fallentree' || cv.type === 'limb', along = log ? cv.size * (((c.seed % 89) / 89) - 0.5) * 0.6 : 0, r = log ? 2 : cv.size * 0.12;
          tx = cv.x + Math.cos(cv.rot || 0) * along + Math.cos(a) * r; ty = cv.y + Math.sin(cv.rot || 0) * along + Math.sin(a) * r;
          if (Math.hypot(tx - c.x, ty - c.y) < 8) { want = 0; c.hide = cv.id; } else c.hide = null;
        }
      }
      if (tx == null) { // forage in the sludge
        c.heading = wrap(c.heading + N.noise1(c.seed + st.time * 0.2) * 1.5 * dt);
        if (ctx.eatSilt) ctx.eatSilt(c.x, c.y, 0.00003 * dt);
      } else c.heading = wrap(c.heading + clamp(wrap(Math.atan2(ty - c.y, tx - c.x) - c.heading), -2 * dt, 2 * dt));
      c.speed += (want - c.speed) * Math.min(1, dt * 3);
      const nx = c.x + Math.cos(c.heading) * c.speed * dt, ny = c.y + Math.sin(c.heading) * c.speed * dt;
      if (ctx.inWater(nx, ny, 4, 0.05)) { c.x = nx; c.y = ny; } else c.heading = wrap(c.heading + 1.5);
      relocateIfLost(c);
    }
    const HIDE_IN = { brush: 1, roots: 1, lily: 1, lotus: 1, eelgrass: 1, hornwort: 1, reed: 1, cattail: 1, fallentree: 1, limb: 1, hyacinth: 1, lettuce: 1 };
    function seekHide(c) {
      let best = null, bd = 220;
      for (const p of st.plants) if (HIDE_IN[p.type]) { const d = Math.hypot(p.x - c.x, p.y - c.y); if (d < bd) { bd = d; best = p; } }
      if (best) { c.hideId = best.id; c.hideT = 10 + rng() * 15; }
    }
    // cover at (x,y) was lifted or shaken: everything sheltering there bolts
    function flush(x, y, R, coverId) {
      for (const c of st.critters) {
        if (c.dead) continue;
        const d = Math.hypot(c.x - x, c.y - y);
        if (c.code === 9 && (c.hide === coverId || d < R)) { c.hide = null; c.heading = Math.atan2(y - c.y, x - c.x); c.fleeT = 0.5 + rng() * 0.3; } // tail-flip away from the disturbance
        else if (c.code === 7 && (c.hideId === coverId || d < R)) { c.hideId = null; c.heading = Math.atan2(c.y - y, c.x - x) + rand(-0.6, 0.6); c.speed = rand(60, 95); c.timer = rand(0.6, 1.4); }
        else if (c.code === 2 && c.perch && c.perch.id === coverId) leavePerch(c, x, y);
        else if (c.code === 1 && c.state === 2 && c.target && c.target.pid === coverId) { c.state = 0; c.timer = rand(60, 160); c.target = null; c.fleeT = 1.2; c.fx = x; c.fy = y; ctx.addRipple(c.x, c.y, 0.9, 85, true); }
        else if ((c.code === 3 || c.code === 4) && d < R) { c.fleeT = 1; c.timer = 0; c.heading = Math.atan2(c.y - y, c.x - x); }
      }
    }
    function stepSpawn(c, dt) {
      c.age += dt; c.a = clamp(c.age / 80, 0, 1);
      if (c.age > 80) {
        c.dead = true;
        const n = 4 + Math.floor(rng() * 4);
        for (let k = 0; k < n && count(7) < 30 * ctx.scale(); k++) {
          const t = add('tadpole', { x: c.x + rand(-10, 10), y: c.y + rand(-8, 8), size: 6 });
          if (t) t.v = c.v;
        }
      }
    }

    // ---------------------------------------------------------------- predation, visitors, plants
    function predation(dt) {
      for (const f of st.fish) {
        if (f.hunger < 0.3 || f.size < 60) continue;
        const reach = f.size * 0.1 + 8;
        for (const c of st.critters) {
          if (c.dead || !((c.code === 3 && f.depth < 0.4) || (c.code === 7 && f.hunger > 0.75) || (c.code === 9 && c.size < 24 && f.size > 150 && f.hunger > 0.5))) continue;
          if (Math.abs(c.x - f.x) < reach && Math.abs(c.y - f.y) < reach && rng() < dt * 3) {
            c.dead = true; f.hunger = Math.max(0, f.hunger - 0.12); ctx.addRipple(c.x, c.y, 0.45, 60);
          }
        }
      }
    }
    function fishPrey(f) { // hungry fish hunt striders / tadpoles when there is no food
      if (f.hunger < 0.55 || f.size < 60) return null;
      let best = null, bd = 220;
      for (const c of st.critters) {
        if (c.dead || (c.code !== 3 && (c.code !== 7 || f.hunger < 0.75))) continue;
        const d = Math.hypot(c.x - f.x, c.y - f.y); if (d < bd) { bd = d; best = c; }
      }
      return best;
    }
    function edgeArrival() {
      const r = st.rects[Math.floor(rng() * st.rects.length)], side = Math.floor(rng() * 4), m = 40;
      const pts = [[r.x + rng() * r.w, r.y - m], [r.x + r.w + m, r.y + rng() * r.h], [r.x + rng() * r.w, r.y + r.h + m], [r.x - m, r.y + rng() * r.h]];
      return { x: pts[side][0], y: pts[side][1] };
    }
    function natural(dt) {
      natT += dt;
      if (natT < 1) return;
      natT = 0;
      const sc = ctx.scale();
      if (count(3) < 7 * sc && rng() < 0.12) add('strider');
      if (count(4) < 3 && rng() < 0.015) addGroup('whirligig', ctx.randomWaterPoint(ctx.bankPx() + 60));
      if (count(5) < 2.5 * sc && rng() < 0.03) { const p = edgeArrival(), c = add('dragonfly', p); if (c) c.target = ctx.randomWaterPoint(ctx.bankPx() + 60); }
      // crawfish move in on their own when the water suits them and there is cover (streams preferred)
      if (count(9) < 5 * sc && rng() < 0.01 && ctx.suits && ctx.suits('crawfish')) {
        const cover = st.plants.filter((p) => COVER[p.type]);
        const streams = (st.terrain && st.terrain.streams) || [];
        let p = null;
        if (streams.length && rng() < 0.5) { const s0 = streams[Math.floor(rng() * streams.length)], k = Math.floor(rng() * (s0.pts.length / 2)) * 2; p = { x: s0.pts[k], y: s0.pts[k + 1] }; }
        else if (cover.length) { const q = cover[Math.floor(rng() * cover.length)]; p = { x: q.x + rand(-20, 20), y: q.y + rand(-20, 20) }; }
        if (p && ctx.inWater(p.x, p.y, 4, 0.08)) add('crawfish', p);
      }
      const sn = st.critters.filter((c) => c.code === 6);
      if (sn.length >= 2 && sn.length < 7 * sc && rng() < 0.004) { const m = sn[Math.floor(rng() * sn.length)]; add('snail', { x: m.x + rand(-15, 15), y: m.y + rand(-15, 15) }); }
    }
    function ecology(dt) {
      ecoT += dt;
      if (ecoT < 8) return;
      ecoT = 0;
      if (!eco()) return;
      let changed = false;
      const sc = ctx.scale();
      const duck = st.plants.filter((p) => p.type === 'duckweed');
      for (const p of duck) {
        const ns = clamp(p.size + 2.5 - (p.nibbled || 0), 0, 170); p.nibbled = 0;
        if (ns !== p.size) { p.size = ns; changed = true; }
        if (p.size < 22) { st.plants.splice(st.plants.indexOf(p), 1); changed = true; continue; }
        if (p.size > 120 && rng() < 0.12 && duck.length < 14 * sc && st.plants.length < 380) {
          const a = rng() * 2 * PI, x = p.x + Math.cos(a) * p.size * 1.1, y = p.y + Math.sin(a) * p.size * 0.9;
          if (ctx.inWater(x, y, ctx.bankPx() + 10)) { ctx.addPlant({ type: 'duckweed', x, y, size: 40 }); changed = true; }
        }
      }
      const lilies = st.plants.filter((p) => p.type === 'lily');
      if (lilies.length && lilies.length < 30 * sc && rng() < 0.06) {
        const p = lilies[Math.floor(rng() * lilies.length)], a = rng() * 2 * PI, k = p.size * rand(0.9, 1.3);
        const x = p.x + Math.cos(a) * k, y = p.y + Math.sin(a) * k * 0.85;
        if (ctx.inWater(x, y, ctx.bankPx() + 10) && !st.plants.some((q) => (q.type === 'lily' || q.type === 'lotus') && Math.hypot(q.x - x, q.y - y) < 28)) { ctx.addPlant({ type: 'lily', x, y, size: rand(26, 40), flower: false }); changed = true; }
      }
      for (const p of st.plants) if ((p.type === 'lily' || p.type === 'lotus' || p.type === 'poppy' || p.type === 'hyacinth' || p.type === 'iris') && rng() < 0.03) { p.flower = !p.flower; changed = true; }
      if (changed) ctx.changed();
    }

    function addGroup(kind, p, n) {
      const sp = S.critterById[kind], g = st.nextId;
      n = n || sp.group || 1;
      for (let k = 0; k < n; k++) {
        const x = p.x + rand(-25, 25), y = p.y + rand(-20, 20);
        add(kind, { x: ctx.inWater(x, y, ctx.bankPx()) ? x : p.x, y: ctx.inWater(x, y, ctx.bankPx()) ? y : p.y, group: g });
      }
    }

    // ---------------------------------------------------------------- api
    function step(dt, t) {
      plants = plantMap();
      const night = ctx.timeOfDay() !== 'day';
      const groups = new Map();
      for (const c of st.critters) if (c.code === 4) { const g = groups.get(c.group) || { x: 0, y: 0, n: 0 }; g.x += c.x; g.y += c.y; g.n++; groups.set(c.group, g); }
      for (const c of st.critters) {
        if (c.dead) continue;
        switch (c.code) {
          case 1: stepTurtle(c, dt, t); break;
          case 2: stepFrog(c, dt, t, night); break;
          case 3: stepStrider(c, dt); break;
          case 4: stepWhirligig(c, dt, groups); break;
          case 5: stepDragonfly(c, dt, t); break;
          case 6: stepSnail(c, dt, t); break;
          case 7: stepTadpole(c, dt); break;
          case 8: stepSpawn(c, dt); break;
          case 9: stepCrawfish(c, dt, night); break;
        }
        // health: species tolerances against the water quality
        if (c.code === 1 || c.code === 2 || c.code === 6 || c.code === 7 || c.code === 9) {
          if (ctx.critHealth(c, dt) <= 0) {
            c.dead = true; ctx.waste(0.02);
            const sp = S.critterById[c.kind];
            ctx.event(`${sp.named ? c.name + ' the ' : 'A '}${sp.name.replace(/s$/, '')} died${c.why ? ' (' + c.why + ')' : ''}.`, 'bad');
            continue;
          }
        }
        // drift with the current
        const k = c.code === 3 || c.code === 4 || c.code === 7 ? 0.85 : c.code === 2 && c.state === 2 ? 0.5 : c.code === 1 && c.state !== 2 ? 0.3 : c.code === 6 || c.code === 9 ? 0.05 : 0;
        if (k) { ctx.flowAt(c.x, c.y, FL); const nx = c.x + FL[0] * k * dt, ny = c.y + FL[1] * k * dt; if (ctx.inWater(nx, ny, 0, 0.03)) { c.x = nx; c.y = ny; } }
      }
      predation(dt);
      if (eco()) natural(dt);
      ecology(dt);
      if (st.critters.some((c) => c.dead)) {
        if (st.critters.some((c) => c.dead && S.critterById[c.kind].named)) ctx.changed();
        st.critters = st.critters.filter((c) => !c.dead);
      }
    }

    function scare(x, y) {
      for (const c of st.critters) {
        const d = Math.hypot(c.x - x, c.y - y);
        if (d > 220) continue;
        if (c.code === 1) { if (c.state === 2) { c.state = 0; c.timer = rand(60, 160); ctx.addRipple(c.x, c.y, 0.9, 85, true); c.target = null; } c.fleeT = 1.5; c.fx = x; c.fy = y; }
        else if (c.code === 2) { if (c.state === 0 || c.state >= 3) { c.state = 0; leavePerch(c, x, y); } c.fleeT = 1; }
        else if (c.code === 5) { c.state = 0; c.perch = null; c.fleeT = 0.8; c.target = { x: c.x + (c.x - x) * 3, y: c.y + (c.y - y) * 3 }; }
        else { c.fleeT = 1; c.timer = 0; c.heading = Math.atan2(c.y - y, c.x - x); }
      }
    }

    function command(c) {
      const num = (v) => typeof v === 'number' && isFinite(v);
      if (c.type === 'addCritter') {
        const sp = S.critterById[c.species];
        if (!sp || !num(c.x) || !num(c.y)) return;
        if (sp.group) { addGroup(c.species, c); return; }
        const cr = add(c.species, { x: c.x, y: c.y });
        if (!cr) return;
        if (cr.code === 2) { // drop a frog on a pad if clicked on one
          const q = perches().find((q) => Math.hypot(q.p.x - c.x, q.p.y - c.y) < q.r + 6);
          if (q) { cr.state = 0; cr.perch = { id: q.p.id, dx: c.x - q.p.x, dy: c.y - q.p.y }; cr.timer = rand(8, 20); }
        }
        if (cr.code === 5) cr.hover = 1;
        ctx.addRipple(c.x, c.y, 0.4, 70);
      } else if (c.type === 'removeCritter') {
        const i = st.critters.findIndex((o) => o.id === c.id);
        if (i >= 0) { ctx.addRipple(st.critters[i].x, st.critters[i].y, 0.5, 80); st.critters.splice(i, 1); ctx.changed(); }
      } else if (c.type === 'updateCritter') {
        const o = st.critters.find((q) => q.id === c.id);
        if (o && c.patch && typeof c.patch.name === 'string') { o.name = c.patch.name.slice(0, 24); ctx.changed(); }
      }
    }

    function nearest(x, y) {
      let best = null, bd = Infinity;
      for (const c of st.critters) { const d = Math.hypot(c.x - x, c.y - y) - c.size * 0.5; if (d < bd) { bd = d; best = c; } }
      return best ? { c: best, d: bd } : null;
    }

    function snapshot() {
      const out = new Float32Array(st.critters.length * CSTRIDE);
      st.critters.forEach((c, i) => {
        const o = i * CSTRIDE;
        out[o] = c.id; out[o + 1] = c.code; out[o + 2] = c.x; out[o + 3] = c.y; out[o + 4] = c.heading; out[o + 5] = c.phase;
        out[o + 6] = c.state; out[o + 7] = c.a; out[o + 8] = c.b; out[o + 9] = c.size * (ctx.cscale ? ctx.cscale() : 1); out[o + 10] = c.v;
      });
      return out;
    }
    const meta = () => st.critters.filter((c) => S.critterById[c.kind].named).map((c) => ({ id: c.id, kind: c.kind, name: c.name, v: c.v }));
    const serialize = () => st.critters.filter((c) => c.state !== 2 || c.code !== 5).map((c) => ({ id: c.id, kind: c.kind, v: c.v, x: c.x, y: c.y, size: c.size, adult: c.adult, name: c.name, age: c.age, group: c.group }));
    function load(list) {
      st.critters = [];
      for (const o of list || []) {
        if (!S.critterById[o.kind] || !ctx.inUnion(o.x, o.y) || st.critters.length >= MAX_CRIT) continue;
        const c = make(o.kind, o); if (!c) continue;
        if (o.v != null) c.v = o.v;
        const sp = S.critterById[o.kind];
        if (sp.named) c.adult = Math.max(c.adult, sp.size[0]); // older saves: grow into the current sizes
        if (c.code === 5) { c.age = 0; }
        st.critters.push(c);
      }
    }
    function populate() {
      const sc = ctx.scale();
      add('slider'); add('painted');
      for (const k of ['greenfrog', 'leopardfrog', 'bullfrog']) add(k);
      if (sc > 1.3) add('greenfrog');
      for (let k = 0; k < Math.round(6 * sc); k++) add('strider');
      addGroup('whirligig', ctx.randomWaterPoint(ctx.bankPx() + 80));
      for (let k = 0; k < 2; k++) add('dragonfly');
      for (let k = 0; k < 3; k++) add('snail');
      addGroup('tadpole', ctx.randomWaterPoint(ctx.bankPx() + 60), 5);
    }

    return { step, scare, flush, command, nearest, snapshot, meta, serialize, load, populate, nibble, fishPrey, get list() { return st.critters; } };
  }

  return { create, CSTRIDE };
});
