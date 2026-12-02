/* ASCII renderer: rasterises the pond into a character grid aligned to world space, so every
   monitor window draws its own slice of one continuous pond. Only changed cells are redrawn. */
(function (root) {
  'use strict';
  const N = root.PondNoise, S = root.PondSpecies, SIM = root.PondSim, TR = root.PondTerrain;
  const SPINE = SIM.SPINE, STRIDE = SIM.STRIDE;
  const FONT = '"Cascadia Mono","SF Mono","Consolas","DejaVu Sans Mono","Menlo","Liberation Mono",monospace';

  const THEMES = {
    day: { deep: [7, 38, 52], shallow: [24, 86, 94], wfg: [70, 150, 165], glint: [190, 236, 240], foam: [225, 250, 255],
      land: [22, 34, 20], grass: [86, 138, 62], sand: [62, 56, 44], pebble: [150, 142, 122], light: 1, tint: [0, 0, 0] },
    dusk: { deep: [22, 22, 46], shallow: [66, 52, 84], wfg: [170, 116, 140], glint: [255, 196, 150], foam: [255, 226, 210],
      land: [26, 20, 28], grass: [110, 96, 80], sand: [62, 48, 52], pebble: [150, 120, 120], light: 0.85, tint: [30, 8, 10] },
    night: { deep: [3, 9, 20], shallow: [9, 26, 42], wfg: [44, 80, 120], glint: [150, 185, 245], foam: [180, 210, 255],
      land: [6, 12, 10], grass: [36, 64, 44], sand: [22, 24, 30], pebble: [70, 76, 90], light: 0.5, tint: [0, 4, 16] },
  };

  const pack = (r, g, b) => ((r < 0 ? 0 : r > 255 ? 31 : r >> 3) << 10) | ((g < 0 ? 0 : g > 255 ? 31 : g >> 3) << 5) | (b < 0 ? 0 : b > 255 ? 31 : b >> 3);
  const COLSTR = new Array(32768);
  const colStr = (k) => COLSTR[k] || (COLSTR[k] = 'rgb(' + (((k >> 10) & 31) * 8.226 | 0) + ',' + (((k >> 5) & 31) * 8.226 | 0) + ',' + ((k & 31) * 8.226 | 0) + ')');
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const C = (s) => s.charCodeAt(0);
  let INK_T = null;
  function inkTable() { // how much of a cell each glyph covers (0..1), measured from the font
    if (INK_T) return INK_T;
    INK_T = new Float32Array(256);
    const cv = document.createElement('canvas'); cv.width = 24; cv.height = 40;
    const g = cv.getContext('2d', { willReadFrequently: true }); g.font = `32px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
    let mx = 0;
    for (let c = 33; c < 127; c++) { g.clearRect(0, 0, 24, 40); g.fillText(String.fromCharCode(c), 12, 20); const d = g.getImageData(0, 0, 24, 40).data; let sm = 0; for (let k = 3; k < d.length; k += 4) sm += d[k]; INK_T[c] = sm; mx = Math.max(mx, sm); }
    for (let c = 33; c < 127; c++) INK_T[c] = Math.min(1, INK_T[c] / (mx * 0.75));
    return INK_T;
  }
  const popcount = (m) => { let n = 0; while (m) { m &= m - 1; n++; } return n; };

  function dirChar(ang) {
    let a = (ang * 180) / Math.PI; a = ((a % 180) + 180) % 180;
    if (a < 24 || a >= 156) return 45; // -
    if (a < 70) return 92;             // \  (screen y points down)
    if (a < 110) return 124;           // |
    return 47;                         // /
  }
  // 2x2 sub-cell coverage (TL,TR,BL,BR bits) -> anti-aliased edge glyph
  const EDGE = [' ', '.', ',', '_', "'", '/', '/', 'J', '`', '\\', '\\', 'L', '"', '7', 'F', '#'].map(C);
  // index = TL*8 + TR*4 + BL*2 + BR
  EDGE[0b0001] = C('.'); EDGE[0b0010] = C(','); EDGE[0b0011] = C('_'); EDGE[0b0100] = C("'"); EDGE[0b0101] = C(')');
  EDGE[0b0110] = C('/'); EDGE[0b0111] = C('/'); EDGE[0b1000] = C('`'); EDGE[0b1001] = C('\\'); EDGE[0b1010] = C('(');
  EDGE[0b1011] = C('\\'); EDGE[0b1100] = C('"'); EDGE[0b1101] = C('\\'); EDGE[0b1110] = C('/');
  const FISH_FILL = [C('#'), C('#'), C('='), C('+')];

  // ---- 3x4 sub-cell shape matching: for every coverage mask pick the glyph whose ink best fits it
  const SUB_C = 3, SUB_R = 4, NSUB = 12, FULL = 4095;
  const GLYPH_SET = " .,:;'`\"-_~=^/\\|()[]<>".split('');
  const glyphCache = {};
  function buildGlyphTable(fontPx) {
    if (glyphCache[fontPx]) return glyphCache[fontPx];
    const F = 48, cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(8, 8) : document.createElement('canvas');
    let cx = cv.getContext('2d');
    cx.font = `${F}px ${FONT}`;
    const W = Math.ceil(cx.measureText('M').width), H = Math.ceil(F * 1.2);
    cv.width = W; cv.height = H; cx = cv.getContext('2d', { willReadFrequently: true });
    cx.font = `${F}px ${FONT}`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillStyle = '#fff';
    const inks = [];
    for (const g of GLYPH_SET) {
      cx.clearRect(0, 0, W, H); cx.fillText(g, W / 2, H / 2 + 0.5);
      const d = cx.getImageData(0, 0, W, H).data, v = new Float32Array(NSUB);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const a = d[(y * W + x) * 4 + 3]; if (!a) continue;
        v[Math.min(SUB_R - 1, Math.floor((y / H) * SUB_R)) * SUB_C + Math.min(SUB_C - 1, Math.floor((x / W) * SUB_C))] += a;
      }
      const area = (W / SUB_C) * (H / SUB_R) * 255 * 0.4;
      for (let k = 0; k < NSUB; k++) v[k] = Math.min(1, v[k] / area);
      inks.push(v);
    }
    const table = new Uint8Array(4096);
    for (let m = 1; m < 4096; m++) {
      let best = 0, bs = Infinity;
      for (let gi = 1; gi < GLYPH_SET.length; gi++) {
        const v = inks[gi]; let sc = 0;
        for (let k = 0; k < NSUB; k++) { const t = (m >> k) & 1, e = v[k] - t; sc += t ? e * e * 1.2 : e * e; }
        if (sc < bs) { bs = sc; best = gi; }
      }
      table[m] = C(GLYPH_SET[best]);
    }
    table[0] = 32;
    return (glyphCache[fontPx] = table);
  }

  class Renderer {
    constructor(canvas, view) {
      this.canvas = canvas; this.ctx = canvas.getContext('2d', { alpha: false });
      this.view = view; this.world = null; this.meta = new Map(); this.snaps = []; this.offset = null;
      this.delay = 1 / 30; this.settings = { ...SIM.DEFAULT_SETTINGS }; this.theme = THEMES.day;
      this.selectedId = null; this.hoverId = null; this.ghost = null; this.cursor = null;
      this.lastFish = []; this.fireflies = []; this.t = 0;
      this.cam = { zoom: 1, targetZoom: 1, panX: 0, panY: 0, targetPanX: 0, targetPanY: 0, anchor: null, lastSec: 0 };
      this.layout();
    }

    setView(v) { this.view = v; this.layout(); }

    clampPan(px, py, z) {
      const maxX = Math.max(0, this.view.w * (1 - 1 / z)), maxY = Math.max(0, this.view.h * (1 - 1 / z));
      return [clamp(px, 0, maxX), clamp(py, 0, maxY)];
    }

    zoomAt(sx, sy, deltaY) {
      const c = this.cam;
      const vx = c.panX + sx / c.zoom, vy = c.panY + sy / c.zoom;
      const step = Math.exp(-clamp(deltaY, -240, 240) * 0.0018);
      let nz = clamp(c.targetZoom * step, 1, 5);
      if (nz < 1.02) nz = 1;
      c.targetZoom = nz;
      c.anchor = nz > 1 ? { sx, sy, vx, vy } : null;
      const [tx, ty] = this.clampPan(vx - sx / nz, vy - sy / nz, nz);
      c.targetPanX = tx; c.targetPanY = ty;
    }

    panBy(dxScreen, dyScreen) {
      const c = this.cam;
      if (c.zoom <= 1.001) return;
      c.anchor = null;
      const [px, py] = this.clampPan(c.panX - dxScreen / c.zoom, c.panY - dyScreen / c.zoom, c.zoom);
      c.panX = c.targetPanX = px;
      c.panY = c.targetPanY = py;
    }

    resetZoom(immediate) {
      const c = this.cam;
      c.targetZoom = 1; c.targetPanX = 0; c.targetPanY = 0; c.anchor = null;
      if (immediate) { c.zoom = 1; c.panX = 0; c.panY = 0; }
    }

    screenToWorld(sx, sy) {
      const c = this.cam;
      return { x: this.view.x + c.panX + sx / c.zoom, y: this.view.y + c.panY + sy / c.zoom };
    }

    stepCamera(nowSec) {
      const c = this.cam;
      const dt = c.lastSec ? clamp(nowSec - c.lastSec, 0, 0.1) : 1 / 60;
      c.lastSec = nowSec;
      const k = 1 - Math.exp(-dt * 18);
      c.zoom += (c.targetZoom - c.zoom) * k;
      if (Math.abs(c.targetZoom - c.zoom) < 0.0005) c.zoom = c.targetZoom;
      if (c.anchor && c.zoom > 1.001) {
        const [px, py] = this.clampPan(c.anchor.vx - c.anchor.sx / c.zoom, c.anchor.vy - c.anchor.sy / c.zoom, c.zoom);
        c.panX = px; c.panY = py;
      } else {
        c.panX += (c.targetPanX - c.panX) * k;
        c.panY += (c.targetPanY - c.panY) * k;
        const [px, py] = this.clampPan(c.panX, c.panY, c.zoom);
        c.panX = px; c.panY = py;
      }
      if (c.targetZoom === 1 && c.zoom <= 1.001) {
        c.zoom = 1; c.panX = 0; c.panY = 0; c.anchor = null;
      }
    }

    setWorld(info) {
      const old = this.world;
      this.world = info;
      this.meta = new Map(info.fish.map((f) => [f.id, f]));
      const s = info.settings;
      let relayout = !old || s.fontSize !== this.settings.fontSize || s.theme !== this.settings.theme ||
        s.renderMode !== this.settings.renderMode || s.pixelSize !== this.settings.pixelSize ||
        JSON.stringify(old.rects) !== JSON.stringify(info.rects);
      if (info.terrain) { this.terrain = TR.fromRender(info.terrain, info.rects); relayout = true; }
      if (info.silt && this.terrain) { const f = new Float32Array(info.silt.length); for (let k = 0; k < f.length; k++) f[k] = info.silt[k] / 255; this.siltF = f; }
      this.devices = info.devices || [];
      this.tutorial = info.tutorial;
      this.settings = { ...s };
      this.themeName = SIM.resolveTheme(s.theme);
      this.theme = THEMES[this.themeName] || THEMES.day;
      this.critMeta = new Map((info.critters || []).map((c) => [c.id, c]));
      this.plants = { submerged: [], floating: [], top: [] };
      for (const p of info.plants) {
        const k = S.plantById[p.type].kind;
        (k === 'submerged' ? this.plants.submerged : k === 'floating' ? this.plants.floating : this.plants.top).push(p);
      }
      this.plants.floating.sort((a, b) => (a.type === 'duckweed') - (b.type === 'duckweed') || b.size - a.size);
      this.plants.top.sort((a, b) => a.y - b.y); // nearer (lower) objects draw over farther ones
      if (relayout) this.layout();
      this.makeFireflies();
    }

    pushSnap(snap, nowSec) {
      const off = snap.t - nowSec;
      if (this.offset === null || off > this.offset || Math.abs(off - this.offset) > 1) this.offset = off;
      else this.offset += (off - this.offset) * 0.02;
      this.snaps.push(snap);
      if (this.snaps.length > 8) this.snaps.shift();
      if (snap.eco) this.eco = snap.eco;
      if (snap.shk) { const m = new Map(); for (let k = 0; k < snap.shk.length; k += 2) m.set(snap.shk[k], snap.shk[k + 1]); this.shaking = m; }
      if (snap.status && snap.status !== this._statusRef) { this._statusRef = snap.status; this.status = new Map(snap.status.map((q) => [q[0], q])); }
    }

    // ---------------------------------------------------------------- layout & static layers
    layout() {
      const v = this.view, dpr = (this.dpr = window.devicePixelRatio || 1);
      this.canvas.width = Math.max(1, Math.round(v.w * dpr)); this.canvas.height = Math.max(1, Math.round(v.h * dpr));
      this.canvas.style.width = v.w + 'px'; this.canvas.style.height = v.h + 'px';
      const fs = this.settings.fontSize;
      const ctx = this.ctx;
      ctx.font = `${fs * dpr}px ${FONT}`;
      this.pixel = this.settings.renderMode === 'pixel';
      if (this.pixel) { this.cwDev = this.chDev = Math.max(1, Math.round(this.settings.pixelSize * dpr)); } // one cell = one art pixel
      else {
        this.cwDev = Math.max(2, Math.round(ctx.measureText('M').width));
        this.chDev = Math.max(4, Math.round(fs * dpr * 1.2));
      }
      this.cw = this.cwDev / dpr; this.ch = this.chDev / dpr;
      this.GLYPH = buildGlyphTable(fs);
      this.SX = new Float32Array(NSUB); this.SY = new Float32Array(NSUB);
      for (let r = 0; r < SUB_R; r++) for (let c = 0; c < SUB_C; c++) { this.SX[r * SUB_C + c] = ((c + 0.5) / SUB_C - 0.5) * this.cw; this.SY[r * SUB_C + c] = ((r + 0.5) / SUB_R - 0.5) * this.ch; }
      this.gx0 = Math.floor(v.x / this.cw); this.gy0 = Math.floor(v.y / this.ch);
      this.oxDev = Math.round((this.gx0 * this.cw - v.x) * dpr); this.oyDev = Math.round((this.gy0 * this.ch - v.y) * dpr);
      this.cols = Math.ceil((this.canvas.width - this.oxDev) / this.cwDev) + 1;
      this.rows = Math.ceil((this.canvas.height - this.oyDev) / this.chDev) + 1;
      const n = (this.n = this.cols * this.rows);
      this.CH = new Uint8Array(n); this.FG = new Uint16Array(n); this.BG = new Uint16Array(n); this.Z = new Uint8Array(n);
      this.PREV = new Float64Array(n).fill(-1); this.WB = new Float32Array(n * 3); this.SBG = new Float32Array(n * 3);
      this.BANK = new Uint8Array(n); this.BCH = new Uint8Array(n); this.BFG = new Uint16Array(n); this.DEPTH = new Float32Array(n);
      this.FX = new Float32Array(n); this.FY = new Float32Array(n); this.WHITE = new Float32Array(n); this.SHORE = new Float32Array(n);
      this.RIP = new Float32Array(n); this.RANG = new Float32Array(n);
      this.SCH = new Uint8Array(n); this.SFG = new Uint16Array(n); this.CAU = new Uint8Array(n); this.FD = new Float32Array(n); this.fcells = [];
      if (!this.acan) this.acan = document.createElement('canvas');
      this.acan.width = this.canvas.width; this.acan.height = this.canvas.height;
      this.actx = this.acan.getContext('2d', { alpha: false });
      this.actx.font = ctx.font;
      this.actx.fillStyle = '#000'; this.actx.fillRect(0, 0, this.acan.width, this.acan.height);
      if (this.cam) {
        const [px, py] = this.clampPan(this.cam.panX, this.cam.panY, this.cam.zoom);
        const [tx, ty] = this.clampPan(this.cam.targetPanX, this.cam.targetPanY, this.cam.targetZoom);
        this.cam.panX = px; this.cam.panY = py; this.cam.targetPanX = tx; this.cam.targetPanY = ty;
      }
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      this.buildStatic();
    }

    inUnion(x, y) {
      const rects = this.world ? this.world.rects : [this.view];
      for (const r of rects) if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return true;
      return false;
    }

    // Static layers from the terrain: water depth colours, flow, shoreline distance, land and rocks.
    buildStatic() {
      const th = this.theme, T = this.terrain, cols = this.cols, rows = this.rows, n = this.n, cw = this.cw, ch = this.ch;
      // blurred rock mask so small outcrops come out round instead of tile-shaped
      const rockF = T ? (T.rockF || (T.rockF = (() => {
        const C = T.cols, Rr = T.rows, a = Float32Array.from(T.rock), o = new Float32Array(a.length);
        for (let j = 0; j < Rr; j++) for (let i = 0; i < C; i++) {
          let sm = 0, w = 0;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= C || jj >= Rr) continue; const k = (2 - Math.abs(di)) * (2 - Math.abs(dj)); sm += a[jj * C + ii] * k; w += k; }
          o[j * C + i] = Math.min(1, (sm / w) * 1.6);
        }
        return o;
      })())) : null;
      const land = new Uint8Array(n), rockv = new Float32Array(n), dryBed = new Float32Array(n);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const i = r * cols + c, gx = this.gx0 + c, gy = this.gy0 + r, x = (gx + 0.5) * cw, y = (gy + 0.5) * ch;
        const inU = this.inUnion(x, y);
        const d = !inU ? 0 : T ? T.sample(T.water, x, y) : 0.6;
        const U = x / 7.2, V = y / 14.4;
        const rk = T && inU ? T.sampleSmooth(rockF, x, y) + N.noise3(U * 0.45, V * 0.9, 5.5) * 0.22 + N.noise3(U * 0.15, V * 0.3, 1.5) * 0.15 : 0;
        rockv[i] = rk;
        this.DEPTH[i] = d;
        land[i] = !inU || d < 0.05 + N.noise3(U * 0.5, V, 2.1) * 0.03 || rk > 0.5 ? 1 : 0;
        if (land[i] && inU && T && rk <= 0.5) { const bd = T.sample(T.depth, x, y); if (bd > 0.07) dryBed[i] = bd; } // dug but not (yet) flooded
        if (T) { this.FX[i] = T.sample(T.fx, x, y); this.FY[i] = T.sample(T.fy, x, y); } else this.FX[i] = this.FY[i] = 0;
      }
      // chamfer distance transforms (px): water->land and land->water
      const dist = (src) => {
        const D = new Float32Array(n).fill(1e9), dg = Math.hypot(cw, ch);
        for (let i = 0; i < n; i++) if (src[i]) D[i] = 0;
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const i = r * cols + c; let v = D[i];
          if (c > 0) v = Math.min(v, D[i - 1] + cw);
          if (r > 0) { v = Math.min(v, D[i - cols] + ch); if (c > 0) v = Math.min(v, D[i - cols - 1] + dg); if (c < cols - 1) v = Math.min(v, D[i - cols + 1] + dg); }
          D[i] = v;
        }
        for (let r = rows - 1; r >= 0; r--) for (let c = cols - 1; c >= 0; c--) {
          const i = r * cols + c; let v = D[i];
          if (c < cols - 1) v = Math.min(v, D[i + 1] + cw);
          if (r < rows - 1) { v = Math.min(v, D[i + cols] + ch); if (c < cols - 1) v = Math.min(v, D[i + cols + 1] + dg); if (c > 0) v = Math.min(v, D[i + cols - 1] + dg); }
          D[i] = v;
        }
        return D;
      };
      const toLand = dist(land), toWater = dist(land.map((v) => 1 - v));
      const notRock = new Uint8Array(n); for (let i = 0; i < n; i++) notRock[i] = rockv[i] > 0.5 ? 0 : 1;
      const inRock = dist(notRock); // distance from a rock cell to its edge: used as height for dome shading
      const sandBottom = mix(th.sand, th.shallow, 0.35);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const i = r * cols + c, gx = this.gx0 + c, gy = this.gy0 + r, wx = (gx + 0.5) * cw, wy = (gy + 0.5) * ch, U = wx / 7.2, V = wy / 14.4;
        // ASCII: per-cell variation; pixel art: smoother, clustered variation
        const h = this.pixel ? clamp(N.noise3(wx * 0.22, wy * 0.22, 7) * 0.8 + 0.5 + (N.hash2(gx, gy, 7) - 0.5) * 0.25, 0, 0.999) : N.hash2(gx, gy, 7);
        let bg, bank = 0;
        if (land[i]) {
          if (rockv[i] > 0.5) { // boulders: lit from the top-left, mossy on top
            bank = 3;
            const at = (dc, dr) => { const q = (r + dr) * cols + c + dc; return r + dr < 0 || r + dr >= rows || c + dc < 0 || c + dc >= cols ? 0 : inRock[q]; };
            const hgt = clamp(inRock[i] / 22, 0, 1), slope = clamp((at(1, 1) - at(-1, -1)) / (cw + ch), -1, 1); // + = lit (top-left) face
            const lightK = clamp(0.62 + 0.25 * hgt + 0.38 * slope + (h - 0.5) * 0.12, 0.35, 1.3);
            const rim = inRock[i] < Math.min(cw, ch) * 0.9;
            const gxr = at(1, 0) - at(-1, 0), gyr = at(0, 1) - at(0, -1);
            bg = mul([112, 110, 104], lightK * th.light + 0.08);
            let chr = rim ? dirChar(Math.atan2(gyr, gxr) + Math.PI / 2) : h < 0.1 ? '.' : h < 0.17 ? ':' : ' ';
            let fg = mul([176, 172, 164], lightK * th.light + 0.08);
            if (!rim && slope > 0.15 && hgt > 0.3 && h > 0.6) { chr = h > 0.85 ? '*' : '"'; fg = this.lit([100, 146, 66]); } // moss
            if (rim) fg = slope > 0 ? mul(fg, 1.25) : mul(fg, 0.75);
            this.BCH[i] = typeof chr === 'number' ? chr : C(chr); this.BFG[i] = pack(fg[0], fg[1], fg[2]);
          } else if (dryBed[i]) { // an empty dug bed: damp mud, darker where deeper and near the water's edge
            bank = 1;
            const damp = clamp(1 - toWater[i] / 60, 0, 1), deep = clamp(dryBed[i] / 0.6, 0, 1);
            bg = mul(mix(th.sand, [70, 54, 36], 0.55 + 0.3 * damp), (0.95 - 0.35 * deep - 0.15 * damp) * (0.88 + 0.24 * h));
            if (this.pixel) { this.BCH[i] = 32; this.BFG[i] = 0; }
            else { const fg = mul(bg, 1.35); this.BCH[i] = C(h < 0.2 ? '.' : h < 0.28 ? ',' : h < 0.31 ? '~' : ' '); this.BFG[i] = pack(fg[0], fg[1], fg[2]); }
          } else if (this.pixel && toWater[i] < 24) { // pixel art: sand with rounded, lit pebbles
            bank = 1;
            const pn = N.noise3(wx * 0.13, wy * 0.13, 4.2), hl = pn - N.noise3((wx - 2.5) * 0.13, (wy - 2.5) * 0.13, 4.2);
            if (pn > 0.16) bg = mul(th.pebble, (0.7 + 0.5 * (N.noise3(wx * 0.04, wy * 0.04, 8) + 0.5)) * (1 - hl * 3));
            else bg = mul(th.sand, 0.85 + 0.3 * h + (N.hash2(gx, gy, 2) - 0.5) * 0.12);
            this.BCH[i] = 32; this.BFG[i] = 0;
          } else if (this.pixel) { // pixel art: grass in clumps with blades and the odd flower
            bank = 2;
            const g = N.noise3(wx * 0.05, wy * 0.05, 1) * 0.6 + N.noise3(wx * 0.18, wy * 0.18, 2) * 0.35, hb = N.hash2(gx, gy, 9);
            bg = mix(mul(th.land, 0.9), th.grass, clamp(0.3 + g * 0.8 + (hb - 0.5) * 0.2, 0, 1));
            if (hb > 0.94) bg = mul(bg, 1.35);
            if (N.hash2(gx, gy, 3) > 0.996) bg = mul([[240, 200, 220], [250, 230, 120], [235, 235, 240]][Math.floor(N.hash2(gx, gy, 4) * 3)], th.light);
            this.BCH[i] = 32; this.BFG[i] = 0;
          } else if (toWater[i] < 24) { // wet margin: sand and pebbles
            bank = 1;
            bg = mul(th.sand, 0.75 + 0.45 * h);
            const pch = h < 0.22 ? '.' : h < 0.34 ? 'o' : h < 0.4 ? 'O' : h < 0.47 ? ',' : h < 0.53 ? 'c' : h < 0.58 ? '0' : ' ';
            const fg = mul(th.pebble, 0.65 + 0.55 * N.hash2(gx, gy, 5));
            this.BCH[i] = C(pch); this.BFG[i] = pack(fg[0], fg[1], fg[2]);
          } else {
            bank = 2;
            bg = mul(th.land, 0.8 + 0.4 * h);
            const gch = h < 0.35 ? ' ' : h < 0.55 ? ',' : h < 0.7 ? "'" : h < 0.8 ? '`' : h < 0.88 ? '"' : h < 0.97 ? ';' : '*';
            let fg = mul(th.grass, 0.7 + 0.5 * N.hash2(gx, gy, 9));
            if (gch === '*') fg = mul([[240, 200, 220], [250, 230, 120], [235, 235, 240]][Math.floor(N.hash2(gx, gy, 3) * 3)], th.light);
            this.BCH[i] = C(gch); this.BFG[i] = pack(fg[0], fg[1], fg[2]);
          }
          this.SHORE[i] = 0; this.WHITE[i] = 0;
        } else {
          const d = this.DEPTH[i], lf = N.noise3(U * 0.02, V * 0.04, 9.1) * 0.35 + N.noise3(U * 0.07, V * 0.14, 2.2) * 0.1;
          bg = mix(th.shallow, th.deep, clamp(Math.pow(d, 0.75) * 0.95 + lf, 0, 1));
          if (d < 0.32) bg = mix(bg, sandBottom, ((0.32 - d) / 0.32) * 0.5); // the bottom shows through in the shallows
          bg = mix(bg, th.shallow, clamp(1 - toLand[i] / 40, 0, 1) * 0.25);
          this.SHORE[i] = toLand[i];
          // whitewater where fast water meets rocks or banks, and in the wake behind rocks
          const sp = Math.hypot(this.FX[i], this.FY[i]);
          let w = sp > 18 ? clamp((sp - 18) / 50, 0, 1) * clamp(1 - toLand[i] / (ch * 2.2), 0, 1) : 0;
          if (sp > 15 && T) {
            const x = (gx + 0.5) * cw, y = (gy + 0.5) * ch, ux = this.FX[i] / sp, uy = this.FY[i] / sp;
            for (const back of [8, 16, 26, 38, 52]) if (T.blockedAt(x - ux * back, y - uy * back)) { w = Math.max(w, clamp((sp - 10) / 45, 0, 1) * (1 - back / 70)); break; } // wake fades downstream
          }
          this.WHITE[i] = w;
        }
        this.BANK[i] = bank;
        this.SBG[i * 3] = bg[0]; this.SBG[i * 3 + 1] = bg[1]; this.SBG[i * 3 + 2] = bg[2];
      }
      if (this.pixel) this.liftTerrain(land.map((v, i) => (dryBed[i] ? 0 : v)), rockv, inRock);
      this.PREV.fill(-1);
    }

    // Pixel stacking for the terrain: land stands a few pixels above the water (so the far shore shows an earth
    // wall and the near shore overhangs the water) and rocks rise as stacked, shaded domes.
    liftTerrain(land, rockv, inRock) {
      const cols = this.cols, rows = this.rows, n = this.n, th = this.theme;
      const LL = Math.max(1, Math.round(9 / this.ch)), RL = Math.max(1, Math.round(16 / this.ch));
      const B0 = this.BANK.slice(), C0 = this.BCH.slice(), F0 = this.BFG.slice(), G0 = this.SBG.slice();
      const isLand = (r, c) => r >= rows ? land[(rows - 1) * cols + c] && rockv[(rows - 1) * cols + c] <= 0.5 : land[r * cols + c] && rockv[r * cols + c] <= 0.5;
      const copy = (dst, src) => { this.BANK[dst] = B0[src]; this.BCH[dst] = C0[src]; this.BFG[dst] = F0[src]; this.SBG[dst * 3] = G0[src * 3]; this.SBG[dst * 3 + 1] = G0[src * 3 + 1]; this.SBG[dst * 3 + 2] = G0[src * 3 + 2]; };
      const paint = (dst, col, bank, ch, fg) => { this.BANK[dst] = bank; this.BCH[dst] = ch || 32; this.BFG[dst] = fg || 0; this.SBG[dst * 3] = col[0]; this.SBG[dst * 3 + 1] = col[1]; this.SBG[dst * 3 + 2] = col[2]; };
      const earth = mix(th.land, [92, 70, 46], 0.7);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (rockv[i] > 0.5) continue;
        if (isLand(r + LL, c)) { const src = Math.min(rows - 1, r + LL) * cols + c; if (rockv[src] <= 0.5) copy(i, src); }
        else if (land[i]) { // earth wall facing the viewer
          let k = 1; while (k < LL && isLand(r + k, c)) k++;
          const strata = 0.75 + 0.25 * Math.sin((this.gy0 + r) * 1.7 + N.noise1((this.gx0 + c) * 0.2) * 2);
          paint(i, mul(earth, (0.55 + 0.35 * (1 - k / LL)) * strata), 1);
        }
      }
      // rocks: stacked layers, darker sides, the original lit top on the highest layer; south rocks drawn last
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (rockv[i] <= 0.5) continue;
        const H = Math.round(Math.min(1, inRock[i] / 18) * RL) + (land[i] && isLand(r + 1, c) ? LL : 0);
        for (let k = 0; k <= H; k++) {
          const rr = r - k; if (rr < 0) break;
          const d = rr * cols + c;
          if (k === H) { this.BANK[d] = 3; this.BCH[d] = C0[i]; this.BFG[d] = F0[i]; this.SBG[d * 3] = G0[i * 3]; this.SBG[d * 3 + 1] = G0[i * 3 + 1]; this.SBG[d * 3 + 2] = G0[i * 3 + 2]; }
          else paint(d, mul([96, 92, 86], (0.5 + 0.35 * (k / Math.max(1, H))) * th.light + 0.05), 3);
        }
      }
    }

    makeFireflies() {
      this.fireflies = [];
      if (!this.world) return;
      const rects = this.world.rects, area = rects.reduce((a, r) => a + r.w * r.h, 0);
      const n = clamp(Math.round(area / 50000), 8, 90);
      for (let i = 0; i < n; i++) {
        const r = rects[i % rects.length];
        this.fireflies.push({ x: r.x + N.hash2(i, 1, 77) * r.w, y: r.y + N.hash2(i, 2, 77) * r.h, k: i });
      }
    }

    // ---------------------------------------------------------------- cell writes
    idx(gx, gy) {
      const c = gx - this.gx0, r = gy - this.gy0;
      return c < 0 || r < 0 || c >= this.cols || r >= this.rows ? -1 : r * this.cols + c;
    }
    put(i, ch, fg, bg, z) {
      if (i < 0 || z < this.Z[i]) return;
      if (this.ghostMode) {
        if (this.BANK[i] === 2) return;
        const w = this.WB;
        fg = mix([w[i * 3], w[i * 3 + 1], w[i * 3 + 2]], fg, 0.55); bg = null; z = 9;
      }
      this.Z[i] = z;
      this.CH[i] = ch; this.FG[i] = pack(fg[0], fg[1], fg[2]);
      if (bg) this.BG[i] = pack(bg[0], bg[1], bg[2]);
    }
    putW(x, y, ch, fg, bg, z) { this.put(this.idx(Math.floor(x / this.cw), Math.floor(y / this.ch)), ch, fg, bg, z); }
    wb(i) { const w = this.WB; return [w[i * 3], w[i * 3 + 1], w[i * 3 + 2]]; }
    lit(c) { const th = this.theme; return [c[0] * th.light + th.tint[0], c[1] * th.light + th.tint[1], c[2] * th.light + th.tint[2]]; }

    stroke(x, y, ang, len, z, fg, tip, opt) {
      const step = Math.min(this.cw, this.ch) * 0.45, dx = Math.cos(ang), dy = Math.sin(ang);
      const ch = dirChar(ang); let last = -2;
      const lift = this.pixel && opt && opt.lift ? opt.lift : 0;
      for (let d = (opt && opt.start) || 0; d <= len; d += step) {
        const ly = y + dy * d - d * lift;
        const i = this.idx(Math.floor((x + dx * d) / this.cw), Math.floor(ly / this.ch));
        if (i === last || i < 0) continue;
        last = i;
        if (opt && opt.water && this.BANK[i]) continue;
        const k = d / len, col = typeof fg === 'function' ? fg(k, i) : fg;
        this.put(i, tip && k > 0.82 ? tip : ch, col, opt && opt.bg, z);
        if (this.pixel && k < 0.8) { // 2px-wide lines for leaves and limbs
          const j = this.idx(Math.floor((x + dx * d - dy * this.cw * 0.8) / this.cw), Math.floor((ly + dx * this.ch * 0.8) / this.ch));
          if (j >= 0 && !(opt && opt.water && this.BANK[j])) this.put(j, ch, col, opt && opt.bg, z);
        }
      }
    }
    // filled disc with anti-aliased rim; inside(x,y)->bool optional shape override
    blob(cx, cy, R, z, inside, cell) {
      const cw = this.cw, ch = this.ch;
      const g0 = Math.floor((cx - R) / cw), g1 = Math.floor((cx + R) / cw), h0 = Math.floor((cy - R) / ch), h1 = Math.floor((cy + R) / ch);
      for (let gy = h0; gy <= h1; gy++) for (let gx = g0; gx <= g1; gx++) {
        const i = this.idx(gx, gy); if (i < 0) continue;
        const x = (gx + 0.5) * cw, y = (gy + 0.5) * ch, ex = cw * 0.45, ey = ch * 0.45;
        const c0 = inside(x, y);
        let m = 0;
        if (this.pixel) m = c0 ? FULL : 0;
        else if (c0 === inside(x - ex, y - ey) && c0 === inside(x + ex, y - ey) && c0 === inside(x - ex, y + ey) && c0 === inside(x + ex, y + ey)) m = c0 ? FULL : 0;
        else for (let k = 0; k < NSUB; k++) if (inside(x + this.SX[k], y + this.SY[k])) m |= 1 << k;
        if (m) cell(i, m === FULL, this.GLYPH[m], x, y);
      }
    }

    // Generic multi-material shape. sample(x,y) -> material index (0 = empty).
    // mats[k] = { base, fg, bg, ch } (or a function (i,x,y)->style). Cells mixing two materials draw the
    // minority as a matched glyph over the majority's background, so internal boundaries stay sharp.
    shape(x0, y0, x1, y1, z, sample, mats, opt) {
      const cw = this.cw, ch = this.ch, ids = this._ids || (this._ids = new Uint8Array(NSUB)), cnt = this._cnt || (this._cnt = new Uint8Array(32));
      for (let gy = Math.floor(y0 / ch); gy <= Math.floor(y1 / ch); gy++) for (let gx = Math.floor(x0 / cw); gx <= Math.floor(x1 / cw); gx++) {
        const i = this.idx(gx, gy); if (i < 0 || (opt && opt.water && this.BANK[i])) continue;
        const x = (gx + 0.5) * cw, y = (gy + 0.5) * ch;
        cnt.fill(0); let cover = 0;
        const m0 = sample(x, y), ex = cw * 0.45, ey = ch * 0.45;
        if (this.pixel) { if (!m0) continue; ids.fill(m0); cnt[m0] = NSUB; cover = NSUB; }
        else if (m0 === sample(x - ex, y - ey) && m0 === sample(x + ex, y - ey) && m0 === sample(x - ex, y + ey) && m0 === sample(x + ex, y + ey)) {
          if (!m0) continue;
          ids.fill(m0); cnt[m0] = NSUB; cover = NSUB;
        } else for (let k = 0; k < NSUB; k++) { const m = sample(x + this.SX[k], y + this.SY[k]); ids[k] = m; if (m) { cnt[m]++; cover++; } }
        if (!cover) continue;
        let A = 0, B = 0;
        for (let m = 1; m < 32; m++) if (cnt[m] && (!A || cnt[m] > cnt[A])) A = m;
        for (let m = 1; m < 32; m++) if (m !== A && cnt[m] && (!B || cnt[m] > cnt[B])) B = m;
        const st = (m) => { const v = mats[m]; return typeof v === 'function' ? v(i, x, y) : v; };
        const sa = st(A);
        if (cover < NSUB) {
          let mask = 0; for (let k = 0; k < NSUB; k++) if (ids[k]) mask |= 1 << k;
          this.put(i, sa.edge || this.GLYPH[mask], sa.base || sa.bg || sa.fg, null, z);
        } else if (B && cnt[B] >= 2 && (st(B).line || sa.line || st(B).glyph)) {
          const sb = st(B);
          if (sb.line && cnt[B] >= 4) this.put(i, sb.line, sb.fg, sa.bg || sa.base, z);
          else if (sa.line) this.put(i, sa.line, sa.fg, sb.bg || sb.base, z);
          else if (sb.glyph) { let mask = 0; for (let k = 0; k < NSUB; k++) if (ids[k] === B) mask |= 1 << k; this.put(i, this.GLYPH[mask], sb.base || sb.fg, sa.bg || sa.base, z); }
          else this.put(i, sa.ch == null ? 32 : sa.ch, sa.fg || sa.base, sa.bg || sa.base, z);
        } else this.put(i, sa.line || (sa.ch == null ? 32 : sa.ch), sa.fg || sa.base, sa.bg || sa.base, z);
      }
    }

    // ---------------------------------------------------------------- frame
    interpolate(rt) {
      const sn = this.snaps;
      if (!sn.length) return null;
      let a = sn[sn.length - 1], b = a, al = 0;
      for (let k = sn.length - 1; k > 0; k--) {
        if (sn[k - 1].t <= rt && sn[k].t >= rt) { a = sn[k - 1]; b = sn[k]; al = (rt - a.t) / Math.max(1e-6, b.t - a.t); break; }
      }
      if (rt < sn[0].t) { a = b = sn[0]; al = 0; }
      if (!b.map) { b.map = new Map(); for (let o = 0; o < b.fish.length; o += STRIDE) b.map.set(b.fish[o], o); }
      const out = [];
      for (let o = 0; o < a.fish.length; o += STRIDE) {
        const id = a.fish[o], m = this.meta.get(id); if (!m) continue;
        const ob = b.map.get(id), fb = ob === undefined ? a.fish : b.fish, q = ob === undefined ? o : ob, A = a.fish;
        const pts = new Float32Array(SPINE * 2);
        for (let j = 0; j < SPINE * 2; j++) pts[j] = A[o + 7 + j] + (fb[q + 7 + j] - A[o + 7 + j]) * al;
        out.push({ id, m, pts, health: fb[q + 6], size: A[o + 5] + (fb[q + 5] - A[o + 5]) * al, phase: A[o + 1] + (fb[q + 1] - A[o + 1]) * al, amp: A[o + 2] + (fb[q + 2] - A[o + 2]) * al,
          depth: A[o + 3] + (fb[q + 3] - A[o + 3]) * al, sn: A[o + 4] });
      }
      return { fish: out, food: b.food, rip: b.rip, crit: this.interpCrit(a, b, al), deb: this.interpDebris(a, b, al), t: a.t + (b.t - a.t) * al };
    }

    render(nowSec) {
      if (!this.world || !this.snaps.length) return;
      this.stepCamera(nowSec);
      const rt = nowSec + this.offset - this.delay;
      const st = this.interpolate(rt);
      if (!st) return;
      const t = (this.t = st.t);
      this.textOverlay = [];
      if (this.settings.theme === 'auto' && nowSec - (this.themeCheck || 0) > 20) { // follow the clock
        this.themeCheck = nowSec;
        const tn = SIM.resolveTheme('auto');
        if (tn !== this.themeName) { this.themeName = tn; this.theme = THEMES[tn]; this.buildStatic(); }
      }
      this.Z.fill(0);
      this.ripples(st.rip, t);
      this.water(t);
      this.SCH.set(this.CH); this.SFG.set(this.FG); // the surface layer, re-applied over submerged fish
      const geo = st.fish.map((f) => this.fishGeom(f));
      this.lastFish = geo;
      if (this.settings.shadows) for (const g of geo) this.fishShadow(g);
      const crit = (this.lastCrit = st.crit);
      if (this.settings.shadows) this.critterShadows(crit);
      for (const p of this.plants.submerged) this.drawPlant(p, t);
      this.drawCritters(crit, 'under');
      const layer = geo.map((g) => ({ depth: g.depth, g }));
      for (const c of crit) if (c.code === 1 && c.state !== 2) layer.push({ depth: Math.max(0, c.a), c });
      layer.sort((a, b) => b.depth - a.depth);
      this.fcells = [];
      for (const L of layer) L.g ? this.drawFish(L.g) : this.drawCritter(L.c);
      this.surfaceOverFish();
      this.drawCritters(crit, 'surface');
      this.drawDebris(st.deb || []);
      this.drawDevices(t);
      this.food(st.food);
      for (const p of this.plants.floating) this.drawPlant(p, t);
      for (const p of this.plants.top) this.drawPlant(p, t);
      this.drawCritters(crit, 'above');
      if (this.settings.fireflies && this.themeName !== 'day') this.drawFireflies(t);
      if (this.ghost) { this.ghostMode = true; this.drawPlant({ ...this.ghost, seed: 4242, rot: 0.6, flower: true }, t); this.ghostMode = false; }
      this.drawSplashes();
      this.drawBrush();
      this.labels(geo);
      this.critLabels(crit);
      this.blit();
    }

    ripples(rip, t) {
      this.RIP.fill(0);
      this.splashes = [];
      const cw = this.cw, ch = this.ch;
      for (let k = 0; k < rip.length; k += 4) {
        const age = t - rip[k + 2]; if (age < 0) continue;
        const speed = Math.floor(rip[k + 3] / 4);
        let amp0 = rip[k + 3] - speed * 4;
        const splash = amp0 >= 2; if (splash) { amp0 -= 2; this.splashes.push([rip[k], rip[k + 1], age, amp0]); }
        const rings = [[1, 1], [0.62, 0.55], [0.3, 0.3]];
        for (const [f, s] of rings) {
          const R = age * speed * f, width = 7 + age * 5, amp = amp0 * s * Math.exp(-age * 1.1) * clamp(R / 8, 0, 1);
          if (amp < 0.06) continue;
          const drift = this.terrain ? this.terrain.flowAt(rip[k], rip[k + 1], this._fl || (this._fl = [0, 0])) : [0, 0];
          const x = rip[k] + drift[0] * age * 0.8, y = rip[k + 1] + drift[1] * age * 0.8, E = R + width;
          const g0 = Math.floor((x - E) / cw), g1 = Math.floor((x + E) / cw), h0 = Math.floor((y - E) / ch), h1 = Math.floor((y + E) / ch);
          for (let gy = h0; gy <= h1; gy++) for (let gx = g0; gx <= g1; gx++) {
            const i = this.idx(gx, gy); if (i < 0) continue;
            const dx = (gx + 0.5) * cw - x, dy = (gy + 0.5) * ch - y, d = Math.sqrt(dx * dx + dy * dy);
            const v = amp * (1 - Math.abs(d - R) / width);
            if (v > this.RIP[i]) { this.RIP[i] = v; this.RANG[i] = Math.atan2(dy, dx) + Math.PI / 2; }
          }
        }
      }
    }

    // Water surface: flow-advected texture (two-phase flow map), streaks along currents, whitewater,
    // shoreline lapping, caustics in the shallows and ripple rings.
    water(t) {
      const th = this.theme, act = this.settings.waterActivity, cols = this.cols, cw = this.cw, ch = this.ch;
      const SBG = this.SBG, WB = this.WB, RIP = this.RIP, tt = t * act;
      const wfg = th.wfg, gl = th.glint, foam = th.foam;
      const T = this.terrain, er = this.eco && this.eco.r;
      const ecoT = er ? { algae: er.algae01 || 0, sed: er.sed || 0, turb: (er.turb || 0) / 100 } : null;
      const mud = mix(th.sand, [60, 46, 30], 0.6), green = mix([46, 104, 46], th.deep, 0.25), brown = [104, 90, 60];
      const P = 2.4;
      if (this.pixel) {
        const nb = ((cols + 1) >> 1) * ((this.rows + 1) >> 1);
        if (!this.VBLK || this.VBLK.length !== nb) { this.VBLK = new Float32Array(nb); this.CBLK = new Uint8Array(nb); }
        this.VBLK.fill(NaN); this.CBLK.fill(1);
      }
      const lace = this.pixel, frame = (this.frameNo = (this.frameNo || 0) + 1);
      if (lace && (!this.WC_CH || this.WC_CH.length !== this.n)) { this.WC_CH = new Uint8Array(this.n); this.WC_FG = new Uint16Array(this.n); this.WC_BG = new Uint16Array(this.n); this.WC_WB = new Float32Array(this.n * 3); this.lacePrimed = false; }
      for (let r = 0; r < this.rows; r++) {
        const gy = this.gy0 + r, py = (gy + 0.5) * ch;
        if (lace && this.lacePrimed && (r >> 1 & 1) !== (frame & 1)) { // reuse last frame's water for this row pair
          const a = r * cols, e = a + cols;
          this.CH.set(this.WC_CH.subarray(a, e), a); this.FG.set(this.WC_FG.subarray(a, e), a); this.BG.set(this.WC_BG.subarray(a, e), a);
          WB.set(this.WC_WB.subarray(a * 3, e * 3), a * 3);
          for (let i = a; i < e; i++) if (this.BANK[i]) this.Z[i] = this.BANK[i] === 3 ? 5 : 1;
          continue;
        }
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c, gx = this.gx0 + c, px = (gx + 0.5) * cw;
          const bank = this.BANK[i];
          if (bank) {
            this.CH[i] = this.BCH[i]; this.FG[i] = this.BFG[i]; this.Z[i] = bank === 3 ? 5 : 1;
            this.BG[i] = pack(SBG[i * 3], SBG[i * 3 + 1], SBG[i * 3 + 2]);
            WB[i * 3] = SBG[i * 3]; WB[i * 3 + 1] = SBG[i * 3 + 1]; WB[i * 3 + 2] = SBG[i * 3 + 2];
            continue;
          }
          const d = this.DEPTH[i], fx = this.FX[i], fy = this.FY[i], sp = Math.hypot(fx, fy), rp = RIP[i];
          this.CAU[i] = 0;
          let br = SBG[i * 3], bgg = SBG[i * 3 + 1], bb = SBG[i * 3 + 2];
          // pond condition: sludge on the bottom, green algae and brown silt in the water
          if (ecoT) {
            const sl = this.siltF ? T.sample(this.siltF, px, py) : 0;
            if (sl > 0.02) { const k = Math.min(0.85, sl * 0.9) * (1 - d * 0.55) * (1 - ecoT.turb * 0.5); br += (mud[0] - br) * k; bgg += (mud[1] - bgg) * k; bb += (mud[2] - bb) * k; }
            const ka = ecoT.algae * 0.55, ks = ecoT.sed * 0.6;
            br += (green[0] - br) * ka + (brown[0] - br) * ks; bgg += (green[1] - bgg) * ka + (brown[1] - bgg) * ks; bb += (green[2] - bb) * ka + (brown[2] - bb) * ks;
          }
          // caustics: thin bright lines on a shallow bottom
          if (d < 0.45 && act > 0 && !(this.pixel && (c & 1 || r & 1) && this.CBLK[((r >> 1) * ((cols + 1) >> 1)) + (c >> 1)] === 0)) {
            const cz = Math.abs(N.noise3(px * 0.035 + tt * 0.08, py * 0.035, tt * 0.35)) + Math.abs(N.noise3(px * 0.05, py * 0.05 - tt * 0.06, tt * 0.3 + 9)) * 0.6;
            if (this.pixel && !(c & 1) && !(r & 1)) this.CBLK[((r >> 1) * ((cols + 1) >> 1)) + (c >> 1)] = cz < 0.1 ? 1 : 0;
            if (cz < 0.07) { this.CAU[i] = 1; const k = ((0.45 - d) / 0.45) * 0.28; br += (gl[0] - br) * k; bgg += (gl[1] - bgg) * k; bb += (gl[2] - bb) * k; }
          }
          if (rp > 0) { const k = Math.min(1, rp) * 0.22; br += (foam[0] - br) * k; bgg += (foam[1] - bgg) * k; bb += (foam[2] - bb) * k; }
          const white = this.WHITE[i];
          if (white > 0.15) { const k = white * 0.2 * clamp(0.5 + N.noise3(px * 0.09 - fx * t * 0.03, py * 0.09 - fy * t * 0.03, t * 0.8) * 1.4, 0, 1); br += (foam[0] - br) * k; bgg += (foam[1] - bgg) * k; bb += (foam[2] - bb) * k; }
          WB[i * 3] = br; WB[i * 3 + 1] = bgg; WB[i * 3 + 2] = bb;
          this.BG[i] = pack(br, bgg, bb);
          if (rp > 0.16) { // ripple rings
            const k = Math.min(1, rp);
            this.CH[i] = rp > 0.5 ? dirChar(this.RANG[i]) : rp > 0.3 ? 126 : 46;
            this.FG[i] = pack(wfg[0] + (foam[0] - wfg[0]) * k, wfg[1] + (foam[1] - wfg[1]) * k, wfg[2] + (foam[2] - wfg[2]) * k);
            continue;
          }
          // flow-advected surface texture (pixel art: shared by each 2x2 block of pixels)
          const sx = 0.05, sy = 0.1;
          const blk = this.pixel && (c & 1 || r & 1) ? this.VBLK[((r >> 1) * ((cols + 1) >> 1)) + (c >> 1)] : NaN;
          let v0 = blk;
          if (v0 !== v0) {
            // still water: one slowly evolving noise field (no phase cycling at all)
            const still = N.noise3(px * sx, py * sy, tt * 0.06) * 1.15 + N.noise3(px * sx * 2.6, py * sy * 2.6, 7.7 + tt * 0.15) * 0.6;
            const mv = clamp((sp - 3) / 12, 0, 1);
            v0 = still;
            if (mv > 0) {
              // moving water: two-phase flow map, with the phase offset smoothly across the surface so the reset
              // never happens everywhere at once, and the blend normalised so contrast doesn't dip mid-cycle
              const cyc = t / P + (N.noise3(px * 0.004, py * 0.008, 3.3) + 0.5) * 3;
              const fc = Math.floor(cyc), ph1 = cyc - fc, fc2 = Math.floor(cyc + 0.5), ph2 = cyc + 0.5 - fc2;
              const w1 = 1 - Math.abs(2 * ph1 - 1), w2 = 1 - w1, nrm = 1 / Math.sqrt(w1 * w1 + w2 * w2), z1 = fc * 3.17, z2 = fc2 * 3.17 + 1.3;
              const a1 = N.noise3((px - fx * ph1 * P) * sx, (py - fy * ph1 * P) * sy, z1 + tt * 0.06);
              const a2 = N.noise3((px - fx * ph2 * P) * sx, (py - fy * ph2 * P) * sy, z2 + tt * 0.06);
              const b1 = N.noise3((px - fx * ph1 * P) * sx * 2.6, (py - fy * ph1 * P) * sy * 2.6, z1 * 1.7 + tt * 0.15);
              const b2 = N.noise3((px - fx * ph2 * P) * sx * 2.6, (py - fy * ph2 * P) * sy * 2.6, z2 * 1.7 + tt * 0.15);
              const flow = ((a1 * w1 + a2 * w2) * 1.15 + (b1 * w1 + b2 * w2) * 0.6) * nrm;
              v0 = mv >= 1 ? flow : still + (flow - still) * mv;
            }
            if (this.pixel) this.VBLK[((r >> 1) * ((cols + 1) >> 1)) + (c >> 1)] = v0;
          }
          const v = v0 + rp + (this.pixel ? (N.hash2(gx, gy, 11) - 0.5) * 0.16 : 0);
          let chc = 32, k = 0, fc = wfg, tc = gl;
          if (white > 0.3 && (v * 0.5 + 0.5) < white * 1.1) { // churning foam
            const hsh = N.hash2(gx, gy, Math.floor(t * 6));
            chc = white > 0.7 ? (hsh < 0.5 ? 126 : hsh < 0.8 ? 94 : 42) : hsh < 0.6 ? 126 : 45;
            k = 0.4 + white * 0.6; tc = foam;
          } else if (sp > 16) { // current streaks
            const thr = 0.5 - Math.min(0.22, sp / 300);
            if (v > thr) { chc = v > thr + 0.25 && sp > 40 ? 61 : dirChar(Math.atan2(fy, fx)); k = clamp((v - thr) * 2.2, 0.15, 1); }
          } else if (this.SHORE[i] < cw * 1.6 && Math.sin(t * 1.4 * Math.max(0.3, act) + px * 0.0486 + py * 0.0556) > 0.55) { // lapping at the shore
            chc = this.SHORE[i] < cw * 0.9 ? 44 : 46; k = 0.6; tc = foam;
          } else {
            if (v > 0.8) chc = 126; else if (v > 0.68) chc = 45; else if (v > 0.6) chc = 46;
            if (chc !== 32) k = clamp((Math.abs(v) - 0.42) * 1.8, 0, 1) * (0.5 + 0.5 * (1 - d));
          }
          if (chc === 32 && ecoT && ecoT.algae > 0.4 && N.hash2(gx, gy, Math.floor(t * 0.4)) < (ecoT.algae - 0.4) * 0.5) { chc = 46; fc = tc = [104, 160, 64]; k = 1; } // algae scum
          this.CH[i] = chc;
          if (chc !== 32) this.FG[i] = pack(fc[0] + (tc[0] - fc[0]) * k, fc[1] + (tc[1] - fc[1]) * k, fc[2] + (tc[2] - fc[2]) * k);
        }
        if (lace) { const a = r * cols, e = a + cols; this.WC_CH.set(this.CH.subarray(a, e), a); this.WC_FG.set(this.FG.subarray(a, e), a); this.WC_BG.set(this.BG.subarray(a, e), a); this.WC_WB.set(WB.subarray(a * 3, e * 3), a * 3); }
      }
      if (lace) this.lacePrimed = true;
    }

    // ---------------------------------------------------------------- fish
    fishGeom(f) {
      const m = f.m, spec = S.fishById[m.species] || S.fish[0], size = f.size || m.size;
      const Q = new Float32Array(SPINE * 2), P = f.pts, lift = f.depth < 0 ? -f.depth * (18 + size * 0.15) : 0; // leaping out of the water
      const nx = new Float32Array(SPINE), ny = new Float32Array(SPINE);
      for (let i = 0; i < SPINE; i++) {
        const a = Math.max(0, i - 1), b = Math.min(SPINE - 1, i + 1);
        let tx = P[a * 2] - P[b * 2], ty = P[a * 2 + 1] - P[b * 2 + 1];
        const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
        nx[i] = -ty; ny[i] = tx;
        const s = i / (SPINE - 1);
        const lat = Math.sin(f.phase - s * 5.4) * size * 0.05 * f.amp * (0.12 + s * s * 1.15);
        Q[i * 2] = P[i * 2] + nx[i] * lat; Q[i * 2 + 1] = P[i * 2 + 1] + ny[i] * lat - lift;
      }
      const wmax = size * spec.width, reach = Math.max(wmax, size * spec.tail) + size * 0.2;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < SPINE; i++) { x0 = Math.min(x0, Q[i * 2]); x1 = Math.max(x1, Q[i * 2]); y0 = Math.min(y0, Q[i * 2 + 1]); y1 = Math.max(y1, Q[i * 2 + 1]); }
      // pectoral (and pelvic) fins as tapered segments
      const fins = [];
      const addFin = (s, len, spread, flapK) => {
        const i = Math.round(s * (SPINE - 1)), w = this.bodyW(spec, size, s);
        const tx = ny[i], ty = -nx[i]; // forward tangent
        for (const side of [-1, 1]) {
          const flap = Math.sin(f.phase * 0.5 + side * 1.3) * 0.28 * flapK;
          const ang = Math.atan2(ty, tx) + Math.PI + side * (spread + flap) * -1;
          const ax = Q[i * 2] + nx[i] * w * 0.7 * side, ay = Q[i * 2 + 1] + ny[i] * w * 0.7 * side;
          // rotate backward direction outward on the correct side
          const bx = -tx, by = -ty, ox = nx[i] * side, oy = ny[i] * side;
          const k = spread + flap, dxf = bx * Math.cos(k) + ox * Math.sin(k), dyf = by * Math.cos(k) + oy * Math.sin(k);
          fins.push({ ax, ay, dx: dxf * len, dy: dyf * len, thick: size * 0.038, ang });
        }
      };
      addFin(0.22, size * 0.17, 0.95, 1);
      if (size > 100) addFin(0.5, size * 0.08, 0.7, 0.4);
      return { id: f.id, m, spec, size, Q, nx, ny, fins, depth: f.depth, wmax,
        x0: x0 - reach, y0: y0 - reach, x1: x1 + reach, y1: y1 + reach, hs: 0, hside: 0, hk: 0, health: f.health == null ? 1 : f.health, lift };
    }

    bodyW(spec, size, s) {
      const bf = spec.bodyFrac, wmax = size * spec.width;
      if (s < bf) {
        const u = s / bf;
        if (u < 0.28) { const e = (0.28 - u) / 0.28; return wmax * Math.sqrt(Math.max(0, 1 - e * e)); }
        return wmax * (1 - Math.pow((u - 0.28) / 0.72, 1.5) * 0.8);
      }
      return wmax * 0.2 * (1 - ((s - bf) / (1 - bf)) * 0.6);
    }
    finW(spec, size, s) {
      const b0 = spec.bodyFrac - 0.04;
      if (s < b0) return 0;
      return size * spec.tail * Math.pow((s - b0) / (1 - b0), 0.75);
    }

    // 0 none, 1 fin, 2 body. Stores hs/hside/hk for the last body/fin hit.
    sample(g, x, y, kLo, kHi) {
      if (x < g.x0 || x > g.x1 || y < g.y0 || y > g.y1) return 0;
      const Q = g.Q;
      let best = Infinity, bk = 0, bt = 0, bcr = 0, raw = 0;
      const k0 = kLo === undefined ? 0 : kLo, k1 = kHi === undefined ? SPINE - 2 : kHi;
      for (let k = k0; k <= k1; k++) {
        const ax = Q[k * 2], ay = Q[k * 2 + 1], ex = Q[k * 2 + 2] - ax, ey = Q[k * 2 + 3] - ay;
        const px = x - ax, py = y - ay, l2 = ex * ex + ey * ey || 1;
        const tr = (px * ex + py * ey) / l2, tc = tr < 0 ? 0 : tr > 1 ? 1 : tr;
        const qx = px - ex * tc, qy = py - ey * tc, d2 = qx * qx + qy * qy;
        if (d2 < best) { best = d2; bk = k; bt = tc; raw = tr; bcr = ex * py - ey * px; }
      }
      const d = Math.sqrt(best), s = (bk + bt) / (SPINE - 1);
      const tailEnd = bk === SPINE - 2 && raw > 1;
      g.hk = bk; g.hd = d; g.hw = tailEnd ? 0 : this.bodyW(g.spec, g.size, s); g.hfw = tailEnd ? 0 : this.finW(g.spec, g.size, s);
      if (!tailEnd) {
        const w = g.hw;
        if (d < w) { g.hs = s; g.hside = (bcr < 0 ? -1 : 1) * d / w; g.hk = bk; return 2; }
        const fw = this.finW(g.spec, g.size, s);
        if (d < fw) {
          const fork = s > 0.93 && d < fw * 0.5 * ((s - 0.93) / 0.07);
          if (!fork) { g.hs = s; g.hk = bk; g.hang = Math.atan2(Q[bk * 2 + 3] - Q[bk * 2 + 1], Q[bk * 2 + 2] - Q[bk * 2]); return 1; }
        }
      }
      let fmin = Infinity;
      for (const fn of g.fins) {
        const px = x - fn.ax, py = y - fn.ay, l2 = fn.dx * fn.dx + fn.dy * fn.dy;
        const tc = clamp((px * fn.dx + py * fn.dy) / l2, 0, 1);
        const qx = px - fn.dx * tc, qy = py - fn.dy * tc, dd = Math.sqrt(qx * qx + qy * qy) - fn.thick * (1 - tc * 0.55);
        if (dd < 0) { g.hang = Math.atan2(fn.dy, fn.dx); g.hfin = dd; return 1; }
        if (dd < fmin) fmin = dd;
      }
      g.hfin = fmin;
      return 0;
    }

    cellRange(g, ox, oy) {
      return [Math.floor((g.x0 + ox) / this.cw), Math.floor((g.x1 + ox) / this.cw), Math.floor((g.y0 + oy) / this.ch), Math.floor((g.y1 + oy) / this.ch)];
    }

    fishShadow(g) {
      const dd = Math.max(0, g.depth), off = 4 + (1 - dd) * 16, k = 0.88 - dd * 0.2;
      const [c0, c1, r0, r1] = this.cellRange(g, off, off * 0.8 + (g.lift || 0)), B = this.pixel ? 2 : 1;
      for (let by = r0; by <= r1; by += B) for (let bx = c0; bx <= c1; bx += B) {
        if (this.sample(g, (bx + B * 0.5) * this.cw - off, (by + B * 0.5) * this.ch - off * 0.8 - (g.lift || 0)) !== 2) continue;
        for (let gy = by; gy < by + B; gy++) for (let gx = bx; gx < bx + B; gx++) {
        const i = this.idx(gx, gy); if (i < 0 || this.Z[i] !== 0) continue;
        const W = this.WB;
        W[i * 3] *= k; W[i * 3 + 1] *= k; W[i * 3 + 2] *= k;
        this.BG[i] = pack(W[i * 3], W[i * 3 + 1], W[i * 3 + 2]);
        const fg = this.FG[i];
        this.FG[i] = pack(((fg >> 10) & 31) * 8 * k, ((fg >> 5) & 31) * 8 * k, (fg & 31) * 8 * k);
        }
      }
    }

    drawFish(g) {
      const cw = this.cw, ch = this.ch, spec = g.spec, seed = g.m.seed, SX = this.SX, SY = this.SY;
      const [c0, c1, r0, r1] = this.cellRange(g, 0, 0);
      const turb = this.eco ? this.eco.r.turb / 100 : 0;
      const dead = g.health < 0, decay = dead ? -1 - g.health : 0, pale = dead ? 0.55 + decay * 0.35 : Math.max(0, 1 - g.health) * 0.35;
      const air = g.lift > 0, zf = air ? 8 : 2;
      const dz = Math.max(0, g.depth), surf = !air && dz < 0.07 ? 1 - dz / 0.07 : 0; // surf: back breaking the surface
      const fade = air ? 0 : Math.min(0.9, 0.05 + Math.pow(dz, 0.85) * 0.62 + turb * dz * 0.6 + (dead ? decay * 0.45 : 0)), finA = spec.finAlpha * (1 - dz * 0.7) * (dead ? 0.6 : 1);
      const putF = (i, chr, fg, bg) => { this.put(i, chr, fg, bg, zf); if (this.Z[i] === zf) { this.FD[i] = air ? -1 : dz; this.fcells.push(i); } };
      const sel = g.id === this.selectedId || g.id === this.hoverId;
      const margin = Math.hypot(cw, ch) * 0.5;
      const gillPx = Math.max(cw * 0.45, g.size * 0.012);
      const shadeCol = (col, sd, wb) => {
        const shade = 0.62 + 0.38 * Math.sqrt(Math.max(0, 1 - sd * sd)) + (sd < 0 ? 0.04 : -0.04);
        let c = this.lit(mul(pale ? mix(col, dead ? [226, 220, 204] : [200, 196, 186], pale) : col, shade + (0.86 - shade) * dz * 0.6)); // depth flattens the shading
        if (surf && Math.abs(sd) < 0.4) c = mix(c, [255, 255, 255], 0.2 * surf); // wet sheen on a surfacing back
        if (sel) c = mix(c, [255, 255, 255], 0.15);
        return mix(c, wb, fade);
      };
      const bgOf = (c, wb) => mix(wb, mul(c, 0.8), 0.55 * (1 - dz * 0.75));
      const foam = this.theme.foam;
      const wob = (0.2 + g.depth * 0.8) * this.settings.waterActivity * 3.2, tw = this.t * 0.9;
      const BL = this.pixel ? 4 : 1, bm2 = margin * BL + wob;
      for (let by = r0; by <= r1; by += BL) for (let bx = c0; bx <= c1; bx += BL) {
      if (BL > 1 && this.sample(g, (bx + BL * 0.5) * cw, (by + BL * 0.5) * ch) === 0 && g.hd > Math.max(g.hw, g.hfw) + bm2 && g.hfin > bm2) continue;
      for (let gy = by; gy < by + BL && gy <= r1; gy++) for (let gx = bx; gx < bx + BL && gx <= c1; gx++) {
        const i = this.idx(gx, gy); if (i < 0 || this.BANK[i]) continue;
        // refraction wobble: deeper fish shimmer more
        const cx0 = (gx + 0.5) * cw, cy0 = (gy + 0.5) * ch;
        if (this.sample(g, cx0, cy0) === 0 && g.hd > Math.max(g.hw, g.hfw) + margin + wob && g.hfin > margin + wob) continue; // far outside
        const x = cx0 + (wob ? N.noise3(cx0 * 0.032, cy0 * 0.032, tw) * wob : 0), y = cy0 + (wob ? N.noise3(cx0 * 0.032 + 31, cy0 * 0.032, tw) * wob * 0.6 : 0);
        let bm = 0, fm = 0, firstCol = null;
        const rc = this.sample(g, x, y), cs = g.hs, csd = g.hside, ck = g.hk;
        if (rc === 2 && g.hd < g.hw - margin) bm = FULL; // deep inside: no sub-samples needed
        else if (rc === 0 && g.hd > Math.max(g.hw, g.hfw) + margin && g.hfin > margin) continue; // clearly outside
        else if (this.pixel) { if (rc === 2) { bm = FULL; firstCol = spec.pattern(cs, csd, seed); } else if (rc === 1) fm = FULL; else continue; }
        else for (let k = 0, lo = Math.max(0, g.hk - 2), hi = Math.min(SPINE - 2, g.hk + 2); k < NSUB; k++) {
          const r = this.sample(g, x + SX[k], y + SY[k], lo, hi);
          if (r === 2) { bm |= 1 << k; if (!firstCol) firstCol = spec.pattern(g.hs, g.hside, seed); }
          else if (r === 1) fm |= 1 << k;
        }
        if (!bm && !fm) continue;
        const wb = this.wb(i);
        if (bm) {
          const centre = rc === 2;
          const s = centre ? cs : g.hs, sd = centre ? csd : 0.8;
          g.hk = centre ? ck : g.hk;
          const ca = shadeCol(centre ? spec.pattern(s, sd, seed) : firstCol, sd, wb);
          if (bm !== FULL) { putF(i, this.GLYPH[bm], surf ? mix(ca, foam, 0.4 * surf) : ca, null); continue; } // meniscus where the back breaks the water
          const as = Math.abs(sd), k0 = g.hk;
          const spineAng = Math.atan2(g.Q[k0 * 2 + 3] - g.Q[k0 * 2 + 1], g.Q[k0 * 2 + 2] - g.Q[k0 * 2]);
          let chr, col = ca;
          const gillS = 0.16 + 0.07 * as * as;
          if (Math.abs(s - gillS) * g.size < gillPx && as < 0.9) { chr = dirChar(spineAng + Math.PI / 2); col = mul(ca, 0.72); }
          else if (s > 0.3 && s < 0.64 && as * g.wmax < ch * 0.32 && g.wmax > ch * 0.55) { chr = dirChar(spineAng); col = mul(ca, 0.8); }
          else if (s < gillS) { putF(i, as > 0.75 ? 58 : 32, col, mix(wb, ca, 0.85 - dz * 0.4)); continue; } // smooth head
          else chr = FISH_FILL[as < 0.38 ? 0 : as < 0.7 ? 1 : as < 0.88 ? 2 : 3];
          putF(i, chr, col, bgOf(ca, wb));
          continue;
        }
        if (this.Z[i] > zf) continue;
        this.sample(g, x, y);
        const col = mix(wb, this.lit(spec.fin), finA);
        const n = popcount(fm);
        putF(i, n >= 10 ? dirChar(g.hang || 0) : this.GLYPH[fm], col, null);
      }
      }
      // eyes, with a highlight on large fish
      const ei = Math.max(1, Math.round(0.07 * (SPINE - 1))), ew = this.bodyW(spec, g.size, ei / (SPINE - 1)) * 0.62;
      const dark = spec.id === 'showa' ? [235, 235, 225] : [12, 12, 16];
      for (const sd of [-1, 1]) {
        const ex = g.Q[ei * 2] + g.nx[ei] * ew * sd, ey = g.Q[ei * 2 + 1] + g.ny[ei] * ew * sd;
        const i = this.idx(Math.floor(ex / cw), Math.floor(ey / ch));
        if (i >= 0 && this.Z[i] === zf && this.sample(g, ex, ey) === 2) this.put(i, dead ? C('x') : g.size > 160 ? C('@') : 111, mix(dead ? [90, 80, 70] : dark, this.wb(i), fade), null, zf);
      }
      // koi barbels
      if (spec.id !== 'goldfish' && spec.id !== 'comet' && spec.id !== 'shubunkin' && spec.id !== 'orfe' && g.size > 120) {
        const hx = g.Q[0], hy = g.Q[1], ha = Math.atan2(g.Q[1] - g.Q[3], g.Q[0] - g.Q[2]);
        for (const sd of [-1, 1]) {
          const a = ha + sd * 0.55, L = g.size * 0.05;
          const bx = hx + Math.cos(a) * L, by = hy + Math.sin(a) * L, i = this.idx(Math.floor(bx / cw), Math.floor(by / ch));
          if (i >= 0 && this.Z[i] < zf) this.put(i, dirChar(a), mix(this.lit(spec.pattern(0.02, 0, seed)), this.wb(i), 0.35 + fade), null, zf);
        }
      }
    }

    // The water surface sits on top of submerged fish: glints and ripples pass over them (more the deeper they
    // are) and caustic light plays across fish in shallow, sunlit water.
    surfaceOverFish() {
      const FG = this.FG, BG = this.BG, CH = this.CH, Z = this.Z, frame = Math.floor((this.t || 0) * 6);
      const un = (k) => [((k >> 10) & 31) * 8.226, ((k >> 5) & 31) * 8.226, (k & 31) * 8.226];
      const mixp = (a, b, t) => { const A = un(a), B = un(b); return pack(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t); };
      const bright = (k, f) => { const A = un(k); return pack(A[0] * f, A[1] * f, A[2] * f); };
      for (const i of this.fcells) {
        if (Z[i] !== 2) continue;
        const d = this.FD[i]; if (d < 0) continue;
        if (this.CAU[i] && d < 0.6) { const f = 1 + 0.28 * (1 - d / 0.6); FG[i] = bright(FG[i], f); BG[i] = bright(BG[i], f); }
        const sch = this.SCH[i];
        if (sch === 32 || d < 0.04) continue;
        const k = clamp(0.18 + d * 0.6, 0.18, 0.65);
        if (this.pixel) { FG[i] = mixp(FG[i], this.SFG[i], k * 0.7); BG[i] = mixp(BG[i], this.SFG[i], k * 0.5); }
        else if (N.hash2(i, frame, 5) < 0.2 + d * 0.45) { CH[i] = sch; FG[i] = mixp(FG[i], this.SFG[i], 0.55); }
      }
    }

    food(food) {
      for (let k = 0; k < food.length; k += 3) {
        const age = food[k + 2], i = this.idx(Math.floor(food[k] / this.cw), Math.floor(food[k + 1] / this.ch));
        if (i < 0 || this.BANK[i]) continue;
        const col = mix(this.lit([214, 158, 90]), this.wb(i), clamp((age - 30) / 20, 0, 0.8));
        this.put(i, age < 25 ? 111 : 46, col, null, 3);
      }
    }

    // ---------------------------------------------------------------- plants
    drawPlant(p, t) {
      const sh = this.shaking && this.shaking.get(p.id);
      if (sh != null) { const amp = (3 + p.size * 0.03) * (1 - sh / 0.8); p = { ...p, x: p.x + Math.sin(sh * 45) * amp, y: p.y + Math.cos(sh * 38) * amp * 0.5 }; } // being jiggled
      const fn = this['plant_' + p.type];
      if (fn) fn.call(this, p, t, N.mulberry32(p.seed));
    }

    pad(cx, cy, R, rot, z, base, notch, opts) {
      const th = this.theme, light = th.light;
      const dark = this.lit(mul(base, 0.72)), rim = this.lit(mix(base, [210, 230, 150], 0.35)), vein = this.lit(mix(base, [200, 230, 140], 0.25));
      const inside = (x, y) => {
        const dx = x - cx, dy = y - cy, d2 = dx * dx + dy * dy;
        if (d2 > R * R) return 0;
        if (notch) { let a = Math.atan2(dy, dx) - rot; a = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(a) < 0.3 && d2 > R * R * 0.01) return 0; }
        return 1;
      };
      void light;
      this.blob(cx, cy, R, z, inside, (i, full, edgeCh, x, y) => {
        if (opts && opts.water && this.BANK[i]) return;
        if (!full) { this.put(i, edgeCh, rim, null, z); return; }
        const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
        const va = a - rot, vk = Math.abs(Math.sin(va * 4));
        const shade = 0.85 + 0.15 * Math.cos(a + 2.4);
        let chr = 32, fg = vein;
        if (d > R * 0.22 && vk < 0.22) chr = dirChar(a);
        else if (N.hash2(Math.floor(x), Math.floor(y), 3) < 0.08) { chr = 46; fg = rim; }
        this.put(i, chr, fg, mul(dark, shade), z);
      });
    }

    flower(cx, cy, R, z, petal, center) {
      const pc = this.lit(petal), cc = this.lit(center), pd = this.lit(mul(petal, 0.8));
      const ring = [[0, '>'], [Math.PI / 4, '\\'], [Math.PI / 2, 'v'], [3 * Math.PI / 4, '/'], [Math.PI, '<'], [5 * Math.PI / 4, '\\'], [3 * Math.PI / 2, '^'], [7 * Math.PI / 4, '/']];
      for (const [a, c] of ring) this.putW(cx + Math.cos(a) * R, cy + Math.sin(a) * R, C(c), pc, pd, z);
      if (R > 14) for (const [a, c] of ring) this.putW(cx + Math.cos(a + 0.39) * R * 0.55, cy + Math.sin(a + 0.39) * R * 0.55, C(c), mix(pc, [255, 255, 255], 0.3), pc, z);
      this.putW(cx, cy, C(R > 14 ? '@' : '*'), cc, mul(cc, 0.6), z);
    }

    plant_lily(p, t, r) {
      const R = p.size / 2, bob = Math.sin(t * 0.35 + p.seed) * 0.07;
      const cx = p.x + Math.sin(t * 0.21 + p.seed) * 2, cy = p.y + Math.cos(t * 0.17 + p.seed) * 1.5;
      this.pad(cx, cy, R, p.rot + bob, 4, [52, 120, 52], true, { water: true });
      if (p.flower && R > 22) {
        const cols = [[248, 170, 200], [250, 250, 245], [252, 220, 110], [230, 110, 160]];
        this.flower(cx + Math.cos(p.rot + 2.6) * R * 0.25, cy + Math.sin(p.rot + 2.6) * R * 0.25, Math.min(R * 0.42, 20), 4, cols[p.seed % 4], [255, 210, 60]);
      }
    }
    plant_lotus(p, t, r) {
      const R = p.size / 2, sway = Math.sin(t * 0.3 + p.seed) * 0.05;
      for (let k = 0; k < 3; k++) {
        const a = p.rot + k * 2.1 + r() * 0.5, d = R * (0.7 + r() * 0.5);
        this.pad(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d * 0.9, R * (0.55 + r() * 0.25), a + sway, 5, [70, 140, 70], false);
      }
      if (p.flower) this.flower(p.x, p.y, Math.min(R * 0.5, 24), 5, [250, 150, 185], [250, 220, 90]);
      else this.putW(p.x, p.y, C('0'), this.lit([240, 160, 190]), this.lit([90, 50, 60]), 5);
    }
    plant_poppy(p, t, r) {
      for (let k = 0; k < 3; k++) {
        const a = r() * 6.28, d = r() * p.size * 0.6, R = p.size * (0.22 + r() * 0.15);
        const x = p.x + Math.cos(a) * d + Math.sin(t * 0.3 + k) * 1.5, y = p.y + Math.sin(a) * d * 0.8;
        this.pad(x, y, R, a, 4, [60, 130, 60], false, { water: true });
        if (p.flower || k === 0) this.putW(x, y, C('*'), this.lit([255, 222, 60]), this.lit([180, 140, 30]), 4);
      }
    }
    plant_duckweed(p, t, r) {
      const n = Math.round((p.size * p.size) / 160), col = this.lit([150, 205, 70]), col2 = this.lit([110, 175, 60]);
      for (let k = 0; k < n; k++) {
        const a = r() * 6.28, d = Math.sqrt(r()) * p.size, ph = r() * 100;
        const x = p.x + Math.cos(a) * d + N.noise1(ph + t * 0.05) * 18, y = p.y + Math.sin(a) * d * 0.75 + N.noise1(ph + 40 + t * 0.04) * 12;
        const i = this.idx(Math.floor(x / this.cw), Math.floor(y / this.ch));
        if (i < 0 || this.BANK[i] || this.Z[i] > 4) continue;
        const ch = r() < 0.2 ? 111 : r() < 0.5 ? 58 : 46;
        this.put(i, ch, k % 3 ? col : col2, null, 4);
      }
    }
    plant_lettuce(p, t, r) {
      const n = 7 + Math.floor(r() * 3), R = p.size / 2, base = this.lit([150, 200, 120]);
      for (let k = 0; k < n; k++) {
        const a = p.rot + (k / n) * 6.28 + Math.sin(t * 0.4 + k) * 0.03;
        const x = p.x + Math.cos(a) * R * 0.55, y = p.y + Math.sin(a) * R * 0.55;
        this.putW(x, y, C(k % 2 ? '{' : '}'), mul(base, 0.9 + r() * 0.2), this.lit([60, 100, 60]), 4);
        this.putW(p.x + Math.cos(a) * R, p.y + Math.sin(a) * R, C('%'), mul(base, 0.8), this.lit([45, 85, 50]), 4);
      }
      this.putW(p.x, p.y, C('@'), this.lit([200, 230, 170]), this.lit([90, 130, 80]), 4);
    }
    plant_hyacinth(p, t, r) {
      const R = p.size / 2;
      for (let k = 0; k < 6; k++) {
        const a = p.rot + k * 1.05 + r() * 0.3;
        this.pad(p.x + Math.cos(a) * R * 0.6, p.y + Math.sin(a) * R * 0.6, R * 0.38, a, 4, [40, 130, 70], false, { water: true });
      }
      if (p.flower) {
        const pc = this.lit([175, 140, 235]);
        for (let k = 0; k < 6; k++) this.putW(p.x + (r() - 0.5) * R * 0.7, p.y + (r() - 0.5) * R * 0.5, C(k % 2 ? '&' : '*'), pc, this.lit([90, 60, 140]), 5);
        this.putW(p.x, p.y, C('@'), this.lit([250, 220, 90]), this.lit([110, 70, 160]), 5);
      }
    }
    radial(p, t, r, n, len, col, tip, z, jitter) {
      for (let k = 0; k < n; k++) {
        const a = p.rot + (k / n) * 6.28 + (r() - 0.5) * jitter + Math.sin(t * 0.7 + p.seed + k * 0.7) * 0.06;
        const L = len * (0.6 + r() * 0.5);
        const c = mul(col, 0.75 + r() * 0.4);
        this.stroke(p.x, p.y, a, L, z, (k2) => mix(c, mul(c, 0.7), k2 * 0.5), tip, { start: 4, lift: 0.55 });
      }
    }
    plant_cattail(p, t, r) {
      this.radial(p, t, r, 12, p.size * 0.65, this.lit([110, 150, 60]), C(','), 5, 0.5);
      const brown = this.lit([120, 72, 38]);
      for (let k = 0; k < 4; k++) {
        const a = r() * 6.28, d = r() * p.size * 0.18 + Math.sin(t * 0.8 + k) * 2;
        const hy = this.pixel ? p.size * (0.32 + r() * 0.12) : 0; // seed heads stand on tall stems
        if (hy) this.stroke(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, -Math.PI / 2, hy, 6, this.lit([96, 120, 54]), null);
        this.putW(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d - hy, C(k % 2 ? '0' : 'O'), brown, mul(brown, 0.55), 6);
        if (hy) this.putW(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d - hy - this.ch, C('0'), mul(brown, 1.15), mul(brown, 0.7), 6);
      }
    }
    plant_reed(p, t, r) {
      this.radial(p, t, r, 16, p.size * 0.6, this.lit([150, 175, 90]), C("'"), 5, 0.4);
      this.putW(p.x, p.y, C('#'), this.lit([110, 120, 70]), this.lit([40, 50, 30]), 5);
    }
    plant_papyrus(p, t, r) {
      for (let k = 0; k < 3; k++) {
        const a = p.rot + k * 2.1, d = p.size * 0.28;
        const up = this.pixel ? p.size * 0.35 : 0; // umbrellas sit on tall stalks
        const q = { x: p.x + Math.cos(a) * d + Math.sin(t * 0.6 + k) * 3, y: p.y + Math.sin(a) * d * 0.8 + Math.cos(t * 0.5 + k) * 2 - up, rot: a, seed: p.seed + k };
        if (up) this.stroke(p.x, p.y, Math.atan2(q.y - p.y, q.x - p.x), Math.hypot(q.x - p.x, q.y - p.y), 5, this.lit([110, 150, 70]), null);
        this.radial(q, t, r, 14, p.size * 0.28, this.lit([150, 200, 90]), C('.'), 5 + (k & 1), 0.3);
        this.putW(q.x, q.y, C('*'), this.lit([200, 220, 120]), this.lit([60, 80, 40]), 6);
      }
    }
    plant_iris(p, t, r) {
      const col = this.lit([70, 140, 90]);
      for (let k = 0; k < 8; k++) {
        const a = p.rot + (k < 4 ? 0 : Math.PI) + (r() - 0.5) * 0.9 + Math.sin(t * 0.6 + k) * 0.04;
        this.stroke(p.x, p.y, a, p.size * (0.5 + r() * 0.4), 5, mul(col, 0.8 + r() * 0.4), C('.'), { lift: 0.6 });
      }
      if (p.flower) {
        const fx = p.x + Math.cos(p.rot + 1.57) * 8, fy = p.y + Math.sin(p.rot + 1.57) * 8;
        this.putW(fx - this.cw, fy, C('}'), this.lit([140, 110, 230]), null, 6);
        this.putW(fx + this.cw, fy, C('{'), this.lit([140, 110, 230]), null, 6);
        this.putW(fx, fy, C('V'), this.lit([255, 215, 70]), this.lit([90, 60, 160]), 6);
      }
    }
    plant_horsetail(p, t, r) {
      const n = Math.round(p.size / 4), dark = this.lit([60, 110, 60]);
      for (let k = 0; k < n; k++) {
        const a = r() * 6.28, d = Math.sqrt(r()) * p.size * 0.5;
        const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d * 0.8;
        this.putW(x, y, C(k % 3 ? '+' : '*'), mul(this.lit([120, 170, 90]), 0.8 + r() * 0.3), mul(dark, 0.6), 5);
        if (k % 2) this.putW(x + this.cw, y, C('-'), dark, null, 5);
      }
    }
    plant_eelgrass(p, t, r) {
      const n = 6, col = this.lit([60, 130, 90]);
      for (let k = 0; k < n; k++) {
        const bx = p.x + (r() - 0.5) * p.size * 0.4, by = p.y + (r() - 0.5) * p.size * 0.3;
        const L = p.size * (0.6 + r() * 0.5), steps = Math.ceil(L / 6), base = p.rot + (r() - 0.5) * 0.6;
        let x = bx, y = by, last = -1;
        for (let s = 0; s < steps; s++) {
          const u = s / steps, a = base + Math.sin(t * 0.9 + p.seed + k - u * 4) * 0.5 * u;
          x += Math.cos(a) * 6; y += Math.sin(a) * 6;
          const i = this.idx(Math.floor(x / this.cw), Math.floor(y / this.ch));
          if (i < 0 || i === last || this.BANK[i]) continue;
          last = i;
          this.put(i, u > 0.9 ? 39 : dirChar(a + Math.PI / 2) === 124 ? (k % 2 ? 40 : 41) : dirChar(a), mix(col, this.wb(i), 0.35 + u * 0.2), null, 1);
        }
      }
    }
    plant_hornwort(p, t, r) {
      const col = this.lit([70, 140, 70]);
      for (let k = 0; k < 7; k++) {
        const a = r() * 6.28 + Math.sin(t * 0.5 + k) * 0.08, L = p.size * (0.3 + r() * 0.4);
        for (let d = 0; d < L; d += 7) {
          const x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
          const i = this.idx(Math.floor(x / this.cw), Math.floor(y / this.ch));
          if (i < 0 || this.BANK[i]) continue;
          this.put(i, (d / 7) % 2 ? 42 : 125, mix(col, this.wb(i), 0.4), null, 1);
        }
      }
    }
    drawFireflies(t) {
      const col = this.lit([250, 245, 140]);
      for (const f of this.fireflies) {
        const x = f.x + N.noise1(f.k * 13.1 + t * 0.12) * 160, y = f.y + N.noise1(f.k * 7.7 + t * 0.1 + 50) * 110;
        const b = Math.pow(Math.max(0, Math.sin(t * 1.1 + f.k * 2.17)), 3);
        if (b < 0.08) continue;
        const i = this.idx(Math.floor(x / this.cw), Math.floor(y / this.ch)); if (i < 0) continue;
        this.put(i, b > 0.55 ? 42 : 46, mix(this.wb(i), [250, 250, 160], 0.3 + b * 0.7), null, 8);
      }
    }

    // spray thrown up by splashes: droplets flying out on little arcs
    drawSplashes() {
      const foam = this.theme.foam;
      for (const [x, y, age, amp] of this.splashes || []) {
        if (age > 0.75) continue;
        const n = Math.round(8 + amp * 10), u = age / 0.75;
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + N.hash2(Math.floor(x), k, 7) * 0.8, sp = (20 + N.hash2(k, Math.floor(y), 9) * 40) * (0.6 + amp);
          const r = sp * age, up = Math.sin(Math.PI * u) * (10 + amp * 18) * (0.6 + N.hash2(k, 3, Math.floor(x)) * 0.6);
          const i = this.idx(Math.floor((x + Math.cos(a) * r) / this.cw), Math.floor((y + Math.sin(a) * r * 0.7 - up) / this.ch));
          if (i < 0) continue;
          this.put(i, u < 0.4 ? 39 : 46, mix(this.wb(i), foam, 1 - u * 0.6), null, 9);
        }
        if (age < 0.25) { const i = this.idx(Math.floor(x / this.cw), Math.floor((y - age * 40) / this.ch)); if (i >= 0) this.put(i, 42, foam, null, 9); }
      }
    }

    drawBrush() {
      const b = this.brush, col = [235, 245, 240];
      if (b) {
        const steps = Math.max(16, Math.round((b.r * 2 * Math.PI) / (this.cw * 1.2)));
        for (let k = 0; k < steps; k++) {
          const a = (k / steps) * Math.PI * 2, i = this.idx(Math.floor((b.x + Math.cos(a) * b.r) / this.cw), Math.floor((b.y + Math.sin(a) * b.r) / this.ch));
          if (i >= 0) this.put(i, dirChar(a + Math.PI / 2), mix(this.wb(i), col, 0.7), null, 10);
        }
      }
      const sp = this.streamPreview;
      if (sp && sp.length >= 4) for (let k = 0; k + 3 < sp.length; k += 2) {
        const ang = Math.atan2(sp[k + 3] - sp[k + 1], sp[k + 2] - sp[k]), len = Math.hypot(sp[k + 2] - sp[k], sp[k + 3] - sp[k + 1]);
        this.stroke(sp[k], sp[k + 1], ang, len, 10, [140, 230, 255], k + 4 >= sp.length - 1 ? 62 : null);
      }
    }

    labels(geo) {
      for (const g of geo) {
        if (g.id !== this.selectedId && g.id !== this.hoverId) continue;
        const text = ' ' + g.m.name + (g.health < 0 ? ' (dead)' : '') + ' ';
        if (this.pixel) { this.textOverlay.push({ text, x: g.Q[0], y: g.Q[1] - g.wmax - g.size * 0.15 - 10, box: true }); continue; }
        const gx = Math.floor(g.Q[0] / this.cw - text.length / 2), gy = Math.floor((g.Q[1] - g.wmax - g.size * 0.15) / this.ch) - 1;
        for (let k = 0; k < text.length; k++) this.put(this.idx(gx + k, gy), C(text[k]), [255, 250, 230], [20, 28, 36], 10);
      }
    }

    // pixel art: each cell becomes one pixel, coloured from its background and foreground by glyph ink
    blitPixels() {
      const cols = this.cols, rows = this.rows, ctx = this.ctx;
      const cam = this.cam, z = cam ? cam.zoom : 1, px = cam ? cam.panX : 0, py = cam ? cam.panY : 0, dpr = this.dpr;
      if (!this.pimg || this.pimg.width !== cols || this.pimg.height !== rows) {
        this.pimg = new ImageData(cols, rows); this.pcan = document.createElement('canvas'); this.pcan.width = cols; this.pcan.height = rows; this.pctx = this.pcan.getContext('2d');
      }
      const D = this.pimg.data, INK = inkTable(), CH = this.CH, FG = this.FG, BG = this.BG, Z = this.Z, BANK = this.BANK;
      for (let i = 0; i < this.n; i++) {
        const chc = CH[i], b = BG[i], f = FG[i], o = i * 4;
        let a = chc === 32 ? 0 : INK[chc];
        if (a) a = BANK[i] ? Math.min(1, a * 1.4) : Z[i] > 0 ? Math.min(1, a * 2.2 + 0.15) : Math.min(0.75, a * 1.6);
        const br = ((b >> 10) & 31) * 8.226, bgc = ((b >> 5) & 31) * 8.226, bb = (b & 31) * 8.226;
        D[o] = br + (((f >> 10) & 31) * 8.226 - br) * a; D[o + 1] = bgc + (((f >> 5) & 31) * 8.226 - bgc) * a; D[o + 2] = bb + ((f & 31) * 8.226 - bb) * a; D[o + 3] = 255;
      }
      this.pctx.putImageData(this.pimg, 0, 0);
      if (z > 1.001) { ctx.fillStyle = '#03141c'; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(this.pcan, (this.oxDev - px * dpr) * z, (this.oyDev - py * dpr) * z, cols * this.cwDev * z, rows * this.chDev * z);
      if (this.textOverlay.length) {
        ctx.font = `${12 * dpr}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        for (const o of this.textOverlay) {
          const X = (o.x - this.view.x - px) * z * dpr, Y = (o.y - this.view.y - py) * z * dpr, w = ctx.measureText(o.text).width + 6 * dpr;
          if (o.box) { ctx.fillStyle = 'rgba(20,28,36,0.85)'; ctx.fillRect(X - w / 2, Y - 9 * dpr, w, 18 * dpr); }
          ctx.globalAlpha = o.alpha == null ? 1 : o.alpha; ctx.fillStyle = o.col || '#fffae6'; ctx.fillText(o.text, X, Y); ctx.globalAlpha = 1;
        }
      }
    }

    blit() {
      if (this.pixel) { this.blitPixels(); return; }
      const ctx = this.ctx, actx = this.actx, cols = this.cols, cwD = this.cwDev, chD = this.chDev, ox = this.oxDev, oy = this.oyDev;
      const CH = this.CH, FG = this.FG, BG = this.BG, PREV = this.PREV;
      actx.textBaseline = 'middle'; actx.textAlign = 'center';
      let lastStyle = -1;
      const half = chD / 2 + 0.5;
      for (let i = 0; i < this.n; i++) {
        const chc = CH[i], key = chc * 1073741824 + FG[i] * 32768 + BG[i];
        if (PREV[i] === key) continue;
        PREV[i] = key;
        const x = ox + (i % cols) * cwD, y = oy + ((i / cols) | 0) * chD;
        if (lastStyle !== BG[i]) { actx.fillStyle = colStr(BG[i]); lastStyle = BG[i]; }
        actx.fillRect(x, y, cwD, chD);
        if (chc !== 32) {
          actx.fillStyle = colStr(FG[i]); lastStyle = -1;
          actx.fillText(String.fromCharCode(chc), x + cwD / 2, y + half);
        }
      }
      const cam = this.cam, z = cam ? cam.zoom : 1, px = cam ? cam.panX : 0, py = cam ? cam.panY : 0, dpr = this.dpr;
      if (z <= 1.001 && px === 0 && py === 0) {
        ctx.drawImage(this.acan, 0, 0);
      } else {
        ctx.fillStyle = '#03141c';
        ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(this.acan, -px * z * dpr, -py * z * dpr, this.canvas.width * z, this.canvas.height * z);
      }
    }

    pickFish(x, y) {
      let best = null, bd = Infinity;
      for (const g of this.lastFish) {
        for (let i = 0; i < SPINE; i++) {
          const d = Math.hypot(g.Q[i * 2] - x, g.Q[i * 2 + 1] - y) - g.wmax;
          if (d < bd) { bd = d; best = g; }
        }
      }
      return best && bd < 18 ? best.id : null;
    }
  }

  root.PondRenderer = Renderer;
  root.PondRenderUtil = { dirChar, EDGE, mix, mul, clamp, C, pack, popcount, NSUB, FULL };
  root.PondThemes = THEMES;
})(self);
