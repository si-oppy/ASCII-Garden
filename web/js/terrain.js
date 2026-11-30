/* Pond terrain: a tile grid over the monitor layout holding water depth (0 = land), rocks and
   user-drawn streams, plus the flow field those streams create. Shared by sim and renderer. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./noise.js'));
  else root.PondTerrain = factory(root.PondNoise);
})(typeof self !== 'undefined' ? self : this, function (N) {
  'use strict';
  const TILE = 16, STREAM_SPEED = 75, PI = Math.PI;
  const PRESETS = { small: 300, medium: 150, large: 50, full: 0 }; // bank width in px
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  const b64enc = (u8) => {
    if (typeof Buffer !== 'undefined') return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64');
    let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s);
  };
  const b64dec = (str) => {
    if (typeof Buffer !== 'undefined') return new Uint8Array(Buffer.from(str, 'base64'));
    const s = atob(str), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u;
  };

  function base(rects, dims) {
    const T = dims ? { ...dims } : (() => {
      const x0 = Math.floor(Math.min(...rects.map((r) => r.x)) / TILE) * TILE, y0 = Math.floor(Math.min(...rects.map((r) => r.y)) / TILE) * TILE;
      const x1 = Math.max(...rects.map((r) => r.x + r.w)), y1 = Math.max(...rects.map((r) => r.y + r.h));
      return { tile: TILE, x0, y0, cols: Math.ceil((x1 - x0) / TILE), rows: Math.ceil((y1 - y0) / TILE) };
    })();
    T.tile = TILE; T.rects = rects;
    const n = T.cols * T.rows;
    T.depth = T.depth || new Float32Array(n); T.rock = T.rock || new Uint8Array(n);
    T.fx = T.fx || new Float32Array(n); T.fy = T.fy || new Float32Array(n);
    T.streams = T.streams || []; T.version = T.version || 1;
    T.silt = T.silt || new Float32Array(n);   // sludge on the bottom, 0..1
    T.obst = T.obst || new Uint8Array(n);     // objects standing in the water (stones, logs...) that block the current
    T.blockedAt = (x, y) => { const i = T.tileIdx(x, y); return i >= 0 && (T.obst[i] === 1 || T.rock[i] === 1); };
    if (T.level == null) T.level = 1;         // water level (1 = full); a low level pulls the shoreline in
    T.levelDrop = () => (1 - T.level) * 0.55;
    // water actually standing in each tile (same units as depth). Freshly dug ground starts dry and fills from
    // connected water; a cut-off channel can back up or drain.
    if (!T.water) { const ld = T.levelDrop(); T.water = Float32Array.from(T.depth, (d) => Math.max(0, d - ld)); }
    T.inUnion = (x, y) => { for (const r of rects) if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return true; return false; };
    // bilinear sample of a tile array at world coords
    T.sample = (arr, x, y) => {
      const u = (x - T.x0) / TILE - 0.5, v = (y - T.y0) / TILE - 0.5;
      const i0 = clamp(Math.floor(u), 0, T.cols - 1), j0 = clamp(Math.floor(v), 0, T.rows - 1);
      const i1 = Math.min(T.cols - 1, i0 + 1), j1 = Math.min(T.rows - 1, j0 + 1), a = clamp(u - i0, 0, 1), b = clamp(v - j0, 0, 1);
      const c = T.cols;
      return (arr[j0 * c + i0] * (1 - a) + arr[j0 * c + i1] * a) * (1 - b) + (arr[j1 * c + i0] * (1 - a) + arr[j1 * c + i1] * a) * b;
    };
    // smoothstep-weighted sample (rounder shapes for masks such as rocks)
    T.sampleSmooth = (arr, x, y) => {
      const u = (x - T.x0) / TILE - 0.5, v = (y - T.y0) / TILE - 0.5;
      const i0 = clamp(Math.floor(u), 0, T.cols - 1), j0 = clamp(Math.floor(v), 0, T.rows - 1);
      const i1 = Math.min(T.cols - 1, i0 + 1), j1 = Math.min(T.rows - 1, j0 + 1);
      let a = clamp(u - i0, 0, 1), b = clamp(v - j0, 0, 1); a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
      const c = T.cols;
      return (arr[j0 * c + i0] * (1 - a) + arr[j0 * c + i1] * a) * (1 - b) + (arr[j1 * c + i0] * (1 - a) + arr[j1 * c + i1] * a) * b;
    };
    T.tileIdx = (x, y) => { const i = Math.floor((x - T.x0) / TILE), j = Math.floor((y - T.y0) / TILE); return i < 0 || j < 0 || i >= T.cols || j >= T.rows ? -1 : j * T.cols + i; };
    T.depthAt = (x, y) => (T.inUnion(x, y) ? T.sample(T.water, x, y) : 0);
    T.rockAt = (x, y) => { const i = T.tileIdx(x, y); return i >= 0 && T.rock[i] === 1; };
    T.wet = (x, y, minD) => T.inUnion(x, y) && !T.rockAt(x, y) && T.sample(T.water, x, y) > (minD || 0.04);
    T.flowAt = (x, y, out) => { out[0] = T.sample(T.fx, x, y); out[1] = T.sample(T.fy, x, y); return out; };
    return T;
  }

  function create(rects) {
    const T = base(rects);
    const n = T.cols * T.rows;
    let flowDirty = false, waterFlowDirty = false;

    T.generate = (preset, seed) => {
      const bank = PRESETS[preset] != null ? PRESETS[preset] : PRESETS.large, sd = seed || 1;
      const dirs = []; for (let k = 0; k < 16; k++) dirs.push([Math.cos(k * Math.PI / 8), Math.sin(k * Math.PI / 8)]);
      const radii = [8, 16, 32, 64, 128, 256, 512];
      T.rock.fill(0); T.streams = [];
      for (let j = 0; j < T.rows; j++) for (let i = 0; i < T.cols; i++) {
        const x = T.x0 + (i + 0.5) * TILE, y = T.y0 + (j + 0.5) * TILE, k = j * T.cols + i;
        if (!T.inUnion(x, y)) { T.depth[k] = 0; continue; }
        let D = 700;
        for (const q of dirs) {
          let r = 0; while (r < radii.length && radii[r] < D && T.inUnion(x + q[0] * radii[r], y + q[1] * radii[r])) r++;
          if (r === radii.length || radii[r] >= D) continue;
          let lo = r ? radii[r - 1] : 0, hi = radii[r];
          for (let it = 0; it < 5; it++) { const m = (lo + hi) / 2; if (T.inUnion(x + q[0] * m, y + q[1] * m)) lo = m; else hi = m; }
          D = Math.min(D, hi);
        }
        const nz = N.noise3(i * 0.07, j * 0.07, sd) * 0.9 + N.noise3(i * 0.22, j * 0.22, sd + 3) * 0.3;
        const edge = bank ? bank * (1 + nz * 0.55) : 4;
        T.depth[k] = D > edge ? clamp(0.14 + (D - edge) / 280 + nz * 0.15, 0.1, 1) : 0;
      }
      // a few rock outcrops in the shallows
      const rng = N.mulberry32(sd * 977 + n);
      const outcrops = Math.round(n / 2500);
      for (let o = 0; o < outcrops; o++) {
        for (let tries = 0; tries < 40; tries++) {
          const k = Math.floor(rng() * n);
          if (T.depth[k] > 0.05 && T.depth[k] < 0.3) { T.paint('rock', T.x0 + (k % T.cols + 0.5) * TILE, T.y0 + (Math.floor(k / T.cols) + 0.5) * TILE, TILE * (1 + rng() * 1.6)); break; }
        }
      }
      // an inlet stream feeding the pond from the top of the biggest screen
      if (preset !== 'full') {
        const r = rects.reduce((a, b) => (b.w * b.h > a.w * a.h ? b : a));
        const pts = []; let x = r.x + r.w * 0.28, y = r.y + 2;
        for (let s = 0; s < 40; s++) {
          pts.push(Math.round(x), Math.round(y));
          if (T.sample(T.depth, x, y) > 0.5 && s > 11) break;
          x += Math.sin(s * 0.7 + sd) * 18; y += 26;
        }
        T.addStream(pts, 34);
      }
      T.fillWater(); T.recomputeFlow(); T.version++;
    };

    // obstacles: circles {x,y,r} and capsules {ax,ay,bx,by,w}; rasterised into T.obst and the flow rerouted around them
    T.setObstacles = (list) => {
      T.obst.fill(0);
      for (const o of list) {
        const x0 = o.r != null ? o.x - o.r : Math.min(o.ax, o.bx) - o.w, x1 = o.r != null ? o.x + o.r : Math.max(o.ax, o.bx) + o.w;
        const y0 = o.r != null ? o.y - o.r : Math.min(o.ay, o.by) - o.w, y1 = o.r != null ? o.y + o.r : Math.max(o.ay, o.by) + o.w;
        for (let j = Math.max(0, Math.floor((y0 - T.y0) / TILE)); j <= Math.min(T.rows - 1, Math.floor((y1 - T.y0) / TILE)); j++)
          for (let i = Math.max(0, Math.floor((x0 - T.x0) / TILE)); i <= Math.min(T.cols - 1, Math.floor((x1 - T.x0) / TILE)); i++) {
            const cx = T.x0 + (i + 0.5) * TILE, cy = T.y0 + (j + 0.5) * TILE;
            let inside;
            if (o.r != null) inside = Math.hypot(cx - o.x, cy - o.y) < o.r;
            else { const ex = o.bx - o.ax, ey = o.by - o.ay, l2 = ex * ex + ey * ey || 1, t = clamp(((cx - o.ax) * ex + (cy - o.ay) * ey) / l2, 0, 1); inside = Math.hypot(cx - o.ax - ex * t, cy - o.ay - ey * t) < o.w; }
            if (inside) T.obst[j * T.cols + i] = 1;
          }
      }
      flowDirty = true; T.version++;
    };

    // A winding stream along the long axis of the layout: pools, riffles with stones, current all the way through.
    // mode 'stream' carves it into dry land; mode 'creek' runs a narrower creek through an existing pond.
    T.generateStream = (seed, mode) => {
      const rng = N.mulberry32(seed * 31 + 7), creek = mode === 'creek';
      if (!creek) { T.depth.fill(0); T.rock.fill(0); T.silt.fill(0); T.streams = []; }
      const W = T.cols * TILE, H = T.rows * TILE, horiz = W >= H, span = horiz ? W : H, cross = horiz ? H : W;
      const mid = (horiz ? T.y0 : T.x0) + cross * (0.5 + (rng() - 0.5) * 0.15), amp = cross * (creek ? 0.12 : 0.2), ph = rng() * 6, waves = 1 + rng() * 0.8;
      const path = [], widths = [];
      for (let u = -0.04; u <= 1.04; u += 0.02) {
        const along = (horiz ? T.x0 : T.y0) + u * span, c = mid + amp * Math.sin(u * 2 * PI * waves + ph) + amp * 0.25 * Math.sin(u * 13 + ph * 2);
        path.push(horiz ? along : c, horiz ? c : along);
        widths.push(cross * (creek ? 0.06 : 0.11) * (0.75 + 0.6 * (N.noise1(u * 7 + seed) * 0.5 + 0.5)));
      }
      const wmax = Math.max(...widths);
      for (let j = 0; j < T.rows; j++) for (let i = 0; i < T.cols; i++) {
        const x = T.x0 + (i + 0.5) * TILE, y = T.y0 + (j + 0.5) * TILE;
        if (!T.inUnion(x, y)) continue;
        let best = Infinity, bw = 1;
        for (let s = 0; s + 3 < path.length; s += 2) {
          const ax = path[s], ay = path[s + 1], ex = path[s + 2] - ax, ey = path[s + 3] - ay, l2 = ex * ex + ey * ey || 1;
          const t = clamp(((x - ax) * ex + (y - ay) * ey) / l2, 0, 1), d = Math.hypot(x - ax - ex * t, y - ay - ey * t);
          if (d < best) { best = d; bw = widths[s / 2] + (widths[s / 2 + 1] - widths[s / 2]) * t; }
        }
        if (best > bw) continue;
        const pool = bw > wmax * 0.8 ? 0.22 : 0, q = best / bw;
        const k = j * T.cols + i, dep = 0.14 + 0.45 * (1 - q * q) + pool;
        T.depth[k] = Math.max(T.depth[k], Math.min(1, dep));
        if (!creek && bw < wmax * 0.7 && q < 0.85 && rng() < 0.12) T.rock[k] = 1; // riffles: stones in the fast, narrow runs
      }
      for (let s = 0; s + 7 < path.length; s += 6) T.addStream(path.slice(s, s + 8), widths[s / 2] * 0.8);
      T.fillWater(); T.recomputeFlow(); T.version++;
    };

    // brush painting; r in px, falloff toward the edge
    T.paint = (op, x, y, r) => {
      const i0 = Math.max(0, Math.floor((x - r - T.x0) / TILE)), i1 = Math.min(T.cols - 1, Math.floor((x + r - T.x0) / TILE));
      const j0 = Math.max(0, Math.floor((y - r - T.y0) / TILE)), j1 = Math.min(T.rows - 1, Math.floor((y + r - T.y0) / TILE));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const cx = T.x0 + (i + 0.5) * TILE, cy = T.y0 + (j + 0.5) * TILE, d = Math.hypot(cx - x, cy - y);
        if (d > r) continue;
        const k = j * T.cols + i, f = 1 - d / r, dep = T.depth[k];
        if (op === 'water') { T.depth[k] = Math.min(1, Math.max(dep, 0.14) + 0.07 * f); if (f > 0.3) T.rock[k] = 0; }
        else if (op === 'land') { const nd = dep - 0.12 * f - 0.02; T.depth[k] = nd < 0.08 ? 0 : nd; }
        else if (op === 'deepen') { if (dep > 0) T.depth[k] = Math.min(1, dep + 0.05 * f); }
        else if (op === 'shallow') { if (dep > 0) T.depth[k] = Math.max(0.1, dep - 0.05 * f); }
        else if (op === 'rock') { if (f > 0.2) T.rock[k] = 1; }
        else if (op === 'unrock') { if (f > 0.2) T.rock[k] = 0; }
        else if (op === 'smooth') {
          let s = 0, c = 0;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const q = (j + dj) * T.cols + i + di; if (i + di >= 0 && i + di < T.cols && j + dj >= 0 && j + dj < T.rows) { s += T.depth[q]; c++; } }
          T.depth[k] = dep + (s / c - dep) * 0.3 * f;
        }
      }
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * T.cols + i; if (T.depth[k] < 0.02 || T.rock[k]) T.water[k] = 0; else if (T.water[k] > T.depth[k] + 0.1) T.water[k] = T.depth[k] + 0.1; }
      flowDirty = true; T.version++;
    };

    const forSegments = (pts, w, fn) => {
      for (let s = 0; s + 3 < pts.length; s += 2) {
        const ax = pts[s], ay = pts[s + 1], bx = pts[s + 2], by = pts[s + 3], L = Math.hypot(bx - ax, by - ay) || 1;
        const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - w - T.x0) / TILE)), i1 = Math.min(T.cols - 1, Math.floor((Math.max(ax, bx) + w - T.x0) / TILE));
        const j0 = Math.max(0, Math.floor((Math.min(ay, by) - w - T.y0) / TILE)), j1 = Math.min(T.rows - 1, Math.floor((Math.max(ay, by) + w - T.y0) / TILE));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const px = T.x0 + (i + 0.5) * TILE - ax, py = T.y0 + (j + 0.5) * TILE - ay;
          const t = clamp((px * (bx - ax) + py * (by - ay)) / (L * L), 0, 1);
          const d = Math.hypot(px - (bx - ax) * t, py - (by - ay) * t);
          if (d < w) fn(j * T.cols + i, d / w, (bx - ax) / L, (by - ay) / L);
        }
      }
    };
    T.addStream = (pts, w) => {
      if (!pts || pts.length < 4) return;
      w = clamp(w || 30, 12, 280);
      T.streams.push({ pts: pts.map(Math.round), w });
      forSegments(pts, w * 0.75, (k, q) => { if (T.inUnion(T.x0 + (k % T.cols + 0.5) * TILE, T.y0 + (Math.floor(k / T.cols) + 0.5) * TILE)) { T.depth[k] = Math.max(T.depth[k], 0.3 + 0.2 * (1 - q)); T.rock[k] = 0; } });
      flowDirty = true; T.version++;
    };
    T.eraseStreams = (x, y, r) => {
      const before = T.streams.length;
      T.streams = T.streams.filter((s) => { for (let k = 0; k < s.pts.length; k += 2) if (Math.hypot(s.pts[k] - x, s.pts[k + 1] - y) < r + s.w * 0.5) return false; return true; });
      if (T.streams.length !== before) { flowDirty = true; T.version++; }
    };

    // ---- standing water ----
    const full = (k, ld) => (T.depth[k] < 0.02 || T.rock[k] ? 0 : Math.max(0, T.depth[k] - ld));
    T.fillWater = () => { const ld = T.levelDrop(); for (let k = 0; k < n; k++) T.water[k] = full(k, ld); };
    let comp = new Int32Array(n).fill(-1), compInfo = [], inlet = new Uint8Array(n), outlet = new Uint8Array(n), wAcc = 0, wPub = 0;
    const dW = new Float32Array(n), wetPrev = new Uint8Array(n), wSent = new Float32Array(n);
    // Steps the water at 10 Hz: neighbours level out (so new ground fills from the edge of connected water),
    // stream inlets feed, a body with a stream running out of it but none in drains, a fed body with no way out
    // backs up, and big still bodies are kept topped up (rain and groundwater); small isolated pits seep slowly.
    T.stepWater = (dt) => {
      wAcc += dt; wPub += dt;
      if (wAcc < 0.1) return;
      const h = Math.min(wAcc, 0.5); wAcc = 0;
      const C = T.cols, R = T.rows, W = T.water, D = T.depth, ld = T.levelDrop();
      dW.fill(0);
      const pass = (k) => D[k] >= 0.02 && !T.rock[k];
      for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) {
        const k = j * C + i; if (!pass(k)) continue;
        const sk = W[k] - D[k];
        for (let e = 0; e < 2; e++) {
          const q = e === 0 ? (i < C - 1 ? k + 1 : -1) : (j < R - 1 ? k + C : -1);
          if (q < 0 || !pass(q)) continue;
          const dh = sk - (W[q] - D[q]);
          if (dh > 0) { const m = Math.min(dh * 0.22, W[k] * 0.24); dW[k] -= m; dW[q] += m; }
          else if (dh < 0) { const m = Math.min(-dh * 0.22, W[q] * 0.24); dW[q] -= m; dW[k] += m; }
        }
      }
      let crossed = false, big = 0;
      for (let k = 0; k < n; k++) {
        if (!pass(k)) { if (W[k]) { W[k] = 0; if (wetPrev[k]) { wetPrev[k] = 0; crossed = true; } } continue; }
        let w = W[k] + dW[k];
        const F = full(k, ld), c = comp[k], ci = c >= 0 ? compInfo[c] : null;
        if (inlet[k]) w = Math.max(w, F + (ci && !ci.out ? 0.05 : 0.02));
        if (ci && w > 0.04) {
          let tgt = F, rate;
          const drain = ci.out && !ci.in && ci.stream;
          if (ci.in && !ci.out) { tgt = F + 0.05; rate = 0.15; }   // dammed: backs up
          else if (drain) { tgt = F - 0.3; rate = 0.012; }          // cut off from its source: drains
          else if (ci.size > 150) rate = 0.4;                       // a big body stays full
          else rate = 0.02;
          if (outlet[k] && ci.in) tgt = Math.min(tgt, F);
          const r = Math.min(1, rate * h * 3);
          w += (tgt - w) * (w > tgt && !drain ? r * 0.5 : r);
        } else if (w < F) w = Math.min(F, w + 0.003 * h);          // dry ground slowly seeps
        w = clamp(w, 0, D[k] + 0.1);
        W[k] = w;
        const wet = w > 0.04 ? 1 : 0;
        if (wet !== wetPrev[k]) { wetPrev[k] = wet; crossed = true; }
        const ch = Math.abs(w - wSent[k]); if (ch > big) big = ch;
      }
      if (crossed) waterFlowDirty = true;
      if ((crossed || big > 0.03) && wPub > 0.4) { wPub = 0; wSent.set(W); T.version++; }
    };

    // Flow: water moves from where streams come in to where they go out, through whatever channels connect them
    // (a potential-flow solve), plus the stream jets themselves, diffused through the water and kept off the banks.
    // A body cut off from either end goes still.
    let phi = null;
    T.recomputeFlow = () => {
      const C = T.cols, R = T.rows, fx = T.fx, fy = T.fy, W = T.water;
      const wet = new Uint8Array(n), sx = new Float32Array(n), sy = new Float32Array(n), src = new Float32Array(n);
      for (let k = 0; k < n; k++) { wet[k] = W[k] > 0.04 && !T.rock[k] && !T.obst[k] ? 1 : 0; wetPrev[k] = W[k] > 0.04 ? 1 : 0; }
      // connected bodies of water (objects standing in the water don't split them)
      comp = new Int32Array(n).fill(-1); compInfo = [];
      const stack = [];
      for (let k0 = 0; k0 < n; k0++) {
        if (comp[k0] >= 0 || W[k0] <= 0.04 || T.rock[k0]) continue;
        const id = compInfo.length, info = { size: 0, in: false, out: false, stream: false, pathN: 0, pathV: 0 };
        compInfo.push(info); comp[k0] = id; stack.push(k0);
        while (stack.length) {
          const k = stack.pop(), i = k % C; info.size++;
          for (let e = 0; e < 4; e++) {
            const q = e === 0 ? (i > 0 ? k - 1 : -1) : e === 1 ? (i < C - 1 ? k + 1 : -1) : e === 2 ? k - C : k + C;
            if (q < 0 || q >= n || comp[q] >= 0 || W[q] <= 0.04 || T.rock[q]) continue;
            comp[q] = id; stack.push(q);
          }
        }
      }
      // inlets and outlets: stream ends that aren't joined to another stream
      inlet = new Uint8Array(n); outlet = new Uint8Array(n);
      const ends = [];
      for (const s of T.streams) { const p = s.pts, L = p.length; ends.push({ s, x: p[0], y: p[1], start: true }, { s, x: p[L - 2], y: p[L - 1], start: false }); }
      for (const e of ends) {
        if (ends.some((o) => o !== e && o.start !== e.start && Math.hypot(o.x - e.x, o.y - e.y) < Math.max(24, e.s.w * 0.4))) continue;
        const p = e.s.pts, L = p.length / 2, r = Math.max(TILE * 1.2, e.s.w * 0.45), mark = e.start ? inlet : outlet;
        // walk in from the end until the stream meets water
        let found = false;
        for (let step = 0; step < L - 1 && !found; step++) {
          const a = e.start ? step : L - 1 - step, b = e.start ? a + 1 : a - 1;
          for (let t = 0; t <= 1.001 && !found; t += 0.25) {
            const x = p[a * 2] + (p[b * 2] - p[a * 2]) * t, y = p[a * 2 + 1] + (p[b * 2 + 1] - p[a * 2 + 1]) * t;
            const i0 = Math.max(0, Math.floor((x - r - T.x0) / TILE)), i1 = Math.min(C - 1, Math.floor((x + r - T.x0) / TILE));
            const j0 = Math.max(0, Math.floor((y - r - T.y0) / TILE)), j1 = Math.min(R - 1, Math.floor((y + r - T.y0) / TILE));
            for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
              const k = j * C + i;
              if (comp[k] < 0 || Math.hypot(T.x0 + (i + 0.5) * TILE - x, T.y0 + (j + 0.5) * TILE - y) > r) continue;
              mark[k] = 1; found = true;
            }
          }
        }
      }
      for (let k = 0; k < n; k++) { if (inlet[k] && outlet[k]) outlet[k] = 0; if (comp[k] >= 0) { if (inlet[k]) compInfo[comp[k]].in = true; if (outlet[k]) compInfo[comp[k]].out = true; } }
      // stream jets
      for (const s of T.streams) forSegments(s.pts, s.w, (k, q, dx, dy) => {
        const f = Math.pow(1 - q, 0.6);
        sx[k] += dx * f * STREAM_SPEED; sy[k] += dy * f * STREAM_SPEED; src[k] = Math.max(src[k], f);
        if (comp[k] >= 0 && f > 0.3) compInfo[comp[k]].stream = true;
      });
      const liveA = new Uint8Array(n); let any = false;
      for (let k = 0; k < n; k++) if (comp[k] >= 0 && compInfo[comp[k]].in && compInfo[comp[k]].out) { liveA[k] = 1; any = true; }
      for (let k = 0; k < n; k++) {
        if (!liveA[k]) { sx[k] *= 0.03; sy[k] *= 0.03; src[k] *= 0.5; }
        const m = Math.hypot(sx[k], sy[k]); if (m > STREAM_SPEED * 1.15) { sx[k] *= STREAM_SPEED * 1.15 / m; sy[k] *= STREAM_SPEED * 1.15 / m; }
      }
      // potential flow from inlets (1) to outlets (0) through each live body
      if (any) {
        if (!phi || phi.length !== n) phi = new Float32Array(n).fill(0.5);
        for (let k = 0; k < n; k++) { if (inlet[k]) phi[k] = 1; else if (outlet[k]) phi[k] = 0; }
        for (let it = 0; it < 160; it++) for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) {
          const k = j * C + i;
          if (!liveA[k] || !wet[k] || inlet[k] || outlet[k]) continue;
          let s = 0, c = 0;
          if (i > 0 && wet[k - 1]) { s += phi[k - 1]; c++; }
          if (i < C - 1 && wet[k + 1]) { s += phi[k + 1]; c++; }
          if (j > 0 && wet[k - C]) { s += phi[k - C]; c++; }
          if (j < R - 1 && wet[k + C]) { s += phi[k + C]; c++; }
          if (c) phi[k] += (s / c - phi[k]) * 1.85;
        }
        const vx = new Float32Array(n), vy = new Float32Array(n);
        for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) {
          const k = j * C + i; if (!wet[k] || !liveA[k]) continue;
          const l = i > 0 && wet[k - 1] ? phi[k - 1] : phi[k], r = i < C - 1 && wet[k + 1] ? phi[k + 1] : phi[k];
          const u = j > 0 && wet[k - C] ? phi[k - C] : phi[k], d = j < R - 1 && wet[k + C] ? phi[k + C] : phi[k];
          vx[k] = (l - r) * 0.5; vy[k] = (u - d) * 0.5;
          if (src[k] > 0.3) { const ci = compInfo[comp[k]]; ci.pathN++; ci.pathV += Math.hypot(vx[k], vy[k]); }
        }
        for (let k = 0; k < n; k++) {
          if (!vx[k] && !vy[k]) continue;
          const ci = compInfo[comp[k]], K = ci.pathN ? STREAM_SPEED * 0.8 / Math.max(1e-6, ci.pathV / ci.pathN) : 0;
          let px = vx[k] * K, py = vy[k] * K; const m = Math.hypot(px, py);
          if (m > STREAM_SPEED * 1.2) { px *= STREAM_SPEED * 1.2 / m; py *= STREAM_SPEED * 1.2 / m; }
          const jet = src[k];
          sx[k] += px * (1 - jet * 0.6); sy[k] += py * (1 - jet * 0.6);
          src[k] = Math.max(jet, Math.min(0.85, m / STREAM_SPEED));
          const mm = Math.hypot(sx[k], sy[k]); if (mm > STREAM_SPEED * 1.2) { sx[k] *= STREAM_SPEED * 1.2 / mm; sy[k] *= STREAM_SPEED * 1.2 / mm; }
        }
      }
      fx.set(sx); fy.set(sy);
      const tx = new Float32Array(n), ty = new Float32Array(n);
      for (let it = 0; it < 60; it++) {
        for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) {
          const k = j * C + i;
          if (!wet[k]) { tx[k] = ty[k] = 0; continue; }
          let ax = 0, ay = 0, c = 0;
          if (i > 0 && wet[k - 1]) { ax += fx[k - 1]; ay += fy[k - 1]; c++; }
          if (i < C - 1 && wet[k + 1]) { ax += fx[k + 1]; ay += fy[k + 1]; c++; }
          if (j > 0 && wet[k - C]) { ax += fx[k - C]; ay += fy[k - C]; c++; }
          if (j < R - 1 && wet[k + C]) { ax += fx[k + C]; ay += fy[k + C]; c++; }
          let vx = c ? (ax / c) * 0.993 : 0, vy = c ? (ay / c) * 0.993 : 0;
          const s = src[k] * 0.75; vx = vx * (1 - s) + sx[k] * s; vy = vy * (1 - s) + sy[k] * s;
          // no flow into land / rocks: remove the component pointing at a dry neighbour
          const gx = (i < C - 1 ? wet[k + 1] : 0) - (i > 0 ? wet[k - 1] : 0), gy = (j < R - 1 ? wet[k + C] : 0) - (j > 0 ? wet[k - C] : 0);
          if (gx || gy) { const gl = Math.hypot(gx, gy), nx = gx / gl, ny = gy / gl, vn = vx * nx + vy * ny; if (vn < 0) { vx -= vn * nx; vy -= vn * ny; } }
          tx[k] = vx; ty[k] = vy;
        }
        fx.set(tx); fy.set(ty);
      }
      flowDirty = false; waterFlowDirty = false;
    };
    T.flowInfo = () => compInfo.map((c) => ({ size: c.size, in: c.in, out: c.out, stream: c.stream }));
    Object.defineProperty(T, 'flowDirty', { get: () => flowDirty });
    Object.defineProperty(T, 'waterFlowDirty', { get: () => waterFlowDirty }); // shoreline moved as water filled or drained

    T.serialize = () => {
      const d = new Uint8Array(n); for (let k = 0; k < n; k++) d[k] = Math.round(T.depth[k] * 255);
      const sl = new Uint8Array(n); for (let k = 0; k < n; k++) sl[k] = Math.round(clamp(T.silt[k], 0, 1) * 255);
      return { x0: T.x0, y0: T.y0, cols: T.cols, rows: T.rows, d: b64enc(d), r: b64enc(T.rock), sl: b64enc(sl), lv: T.level, s: T.streams };
    };
    T.load = (o) => {
      try {
        if (!o || o.cols !== T.cols || o.rows !== T.rows || o.x0 !== T.x0 || o.y0 !== T.y0) return false;
        const d = b64dec(o.d), r = b64dec(o.r);
        if (d.length !== n || r.length !== n) return false;
        for (let k = 0; k < n; k++) { T.depth[k] = d[k] / 255; T.rock[k] = r[k] ? 1 : 0; }
        if (o.sl) { const sl = b64dec(o.sl); if (sl.length === n) for (let k = 0; k < n; k++) T.silt[k] = sl[k] / 255; }
        T.level = typeof o.lv === 'number' ? clamp(o.lv, 0.3, 1) : 1;
        T.streams = Array.isArray(o.s) ? o.s.filter((s) => Array.isArray(s.pts) && s.pts.length >= 4).map((s) => ({ pts: s.pts.map(Number), w: clamp(+s.w || 30, 12, 280) })) : [];
        T.fillWater(); T.recomputeFlow(); T.version++;
        return true;
      } catch (e) { return false; }
    };
    // copy what overlaps from another terrain (monitor layout changed)
    T.inherit = (o) => {
      for (let j = 0; j < T.rows; j++) for (let i = 0; i < T.cols; i++) {
        const x = T.x0 + (i + 0.5) * TILE, y = T.y0 + (j + 0.5) * TILE, q = o.tileIdx(x, y);
        if (q >= 0 && o.inUnion(x, y)) { T.depth[j * T.cols + i] = o.depth[q]; T.rock[j * T.cols + i] = o.rock[q]; T.silt[j * T.cols + i] = o.silt[q]; }
      }
      T.level = o.level;
      T.streams = o.streams.slice(); T.fillWater(); T.recomputeFlow(); T.version++;
    };
    T.siltBytes = () => { const b = new Uint8Array(n); for (let k = 0; k < n; k++) b[k] = Math.round(clamp(T.silt[k], 0, 1) * 255); return b; };
    // compact copy for renderers
    T.forRender = () => {
      const d = new Uint8Array(n), qx = new Int8Array(n), qy = new Int8Array(n);
      for (let k = 0; k < n; k++) { d[k] = Math.round(T.depth[k] * 255); qx[k] = clamp(Math.round(T.fx[k]), -127, 127); qy[k] = clamp(Math.round(T.fy[k]), -127, 127); }
      const wt = new Uint8Array(n); for (let k = 0; k < n; k++) wt[k] = Math.round(clamp(T.water[k], 0, 1) * 255);
      return { x0: T.x0, y0: T.y0, cols: T.cols, rows: T.rows, version: T.version, depth: d, water: wt, rock: new Uint8Array(T.rock), obst: new Uint8Array(T.obst), fx: qx, fy: qy, streams: T.streams, level: T.level, silt: T.siltBytes() };
    };
    return T;
  }

  function fromRender(o, rects) {
    const n = o.cols * o.rows, depth = new Float32Array(n), fx = new Float32Array(n), fy = new Float32Array(n);
    for (let k = 0; k < n; k++) { depth[k] = o.depth[k] / 255; fx[k] = o.fx[k]; fy[k] = o.fy[k]; }
    const silt = new Float32Array(n); if (o.silt) for (let k = 0; k < n; k++) silt[k] = o.silt[k] / 255;
    const water = o.water ? Float32Array.from(o.water, (v) => v / 255) : undefined;
    const T = base(rects, { x0: o.x0, y0: o.y0, cols: o.cols, rows: o.rows, depth, water, rock: Uint8Array.from(o.rock), obst: o.obst ? Uint8Array.from(o.obst) : undefined, fx, fy, streams: o.streams, version: o.version, silt, level: o.level == null ? 1 : o.level });
    return T;
  }

  return { create, fromRender, TILE, PRESETS };
});
