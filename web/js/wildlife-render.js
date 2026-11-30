/* Wildlife drawing for the ASCII renderer (turtles, frogs, insects, tadpoles...). */
(function (root) {
  'use strict';
  const P = root.PondRenderer.prototype, S = root.PondSpecies, N = root.PondNoise;
  const { dirChar, EDGE, mix, mul, clamp, C } = root.PondRenderUtil;
  const CS = root.PondSim.CSTRIDE, PI = Math.PI;
  const wrap = (a) => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
  const byCode = {}; S.critters.forEach((c) => { if (!byCode[c.code]) byCode[c.code] = c; });
  const DRAGON = [[70, 150, 235], [235, 70, 50], [80, 210, 120]];
  const TURTLE = [
    { shell: [82, 102, 50], line: [196, 200, 92], rim: [190, 200, 80], rimBg: [62, 78, 38], skin: [96, 118, 62], stripe: [228, 218, 92], ear: [225, 50, 40] },
    { shell: [52, 58, 46], line: [190, 165, 80], rim: [222, 84, 44], rimBg: [40, 44, 36], skin: [58, 64, 50], stripe: [236, 204, 84], ear: null },
  ];
  const FROG = [
    { body: [96, 160, 64], dark: [52, 104, 42], eye: [235, 215, 95], ridge: [150, 200, 100], spots: 0.25, bars: true },
    { body: [128, 170, 96], dark: [34, 66, 36], eye: [230, 210, 120], ridge: [214, 214, 150], spots: 1, bars: true },
    { body: [88, 114, 54], dark: [56, 72, 36], eye: [240, 196, 80], ridge: null, spots: 0.5, bars: false },
  ];

  P.interpCrit = function (a, b, al) {
    const A = a.crit, B = b.crit, out = [];
    if (!A) return out;
    if (!b.cmap) { b.cmap = new Map(); for (let o = 0; o < B.length; o += CS) b.cmap.set(B[o], o); }
    for (let o = 0; o < A.length; o += CS) {
      const q = b.cmap.get(A[o]), F = q === undefined ? A : B, k = q === undefined ? o : q;
      const lerp = (j) => A[o + j] + (F[k + j] - A[o + j]) * al;
      out.push({ id: A[o], code: A[o + 1], x: lerp(2), y: lerp(3), h: A[o + 4] + wrap(F[k + 4] - A[o + 4]) * al, phase: lerp(5),
        state: F[k + 6], a: lerp(7), b: lerp(8), size: lerp(9), v: A[o + 10] });
    }
    return out;
  };

  // ---------------------------------------------------------------- helpers
  P.darken = function (i, k) {
    if (i < 0 || this.Z[i] !== 0) return;
    const W = this.WB;
    W[i * 3] *= k; W[i * 3 + 1] *= k; W[i * 3 + 2] *= k;
    this.BG[i] = root.PondRenderUtil.pack(W[i * 3], W[i * 3 + 1], W[i * 3 + 2]);
    const fg = this.FG[i];
    this.FG[i] = root.PondRenderUtil.pack(((fg >> 10) & 31) * 8 * k, ((fg >> 5) & 31) * 8 * k, (fg & 31) * 8 * k);
  };
  P.shadeEllipse = function (cx, cy, L, W, ang, k) {
    const R = Math.max(L, W), cw = this.cw, ch = this.ch, fx = Math.cos(ang), fy = Math.sin(ang);
    for (let gy = Math.floor((cy - R) / ch); gy <= Math.floor((cy + R) / ch); gy++)
      for (let gx = Math.floor((cx - R) / cw); gx <= Math.floor((cx + R) / cw); gx++) {
        const dx = (gx + 0.5) * cw - cx, dy = (gy + 0.5) * ch - cy, u = (dx * fx + dy * fy) / L, v = (dy * fx - dx * fy) / W;
        if (u * u + v * v < 1) this.darken(this.idx(gx, gy), k);
      }
  };
  P.critterShadows = function (list) {
    for (const c of list) {
      if (c.code === 1 && c.a < 0.9) { const off = 6 + (1 - Math.max(0, c.a)) * 12; this.shadeEllipse(c.x + off, c.y + off * 0.8, c.size * 0.5, c.size * 0.38, c.h, 0.72 + Math.max(0, c.a) * 0.2); }
      else if (c.code === 2 && c.state === 1) this.shadeEllipse(c.x + 4, c.y + 4, c.size * 0.4, c.size * 0.3, c.h, 0.7);
      else if (c.code === 5 && c.state !== 1) { const ox = c.a * 34, oy = c.a * 42; this.shadeEllipse(c.x + ox, c.y + oy, c.size * 0.45, 4, c.h, 0.78); }
    }
  };
  P.drawCritters = function (list, layer) {
    for (const c of list) {
      const L = c.code === 6 || c.code === 7 || c.code === 9 ? 'under'
        : c.code === 3 || c.code === 4 || c.code === 8 || (c.code === 2 && c.state === 2) ? 'surface'
        : (c.code === 1 && c.state === 2) || c.code === 2 || c.code === 5 ? 'above' : 'fish';
      if (L === layer) this.drawCritter(c);
    }
  };
  P.drawCritter = function (c) {
    switch (c.code) {
      case 1: return this.critTurtle(c);
      case 2: return this.critFrog(c);
      case 3: return this.critStrider(c);
      case 4: return this.critWhirligig(c);
      case 5: return this.critDragonfly(c);
      case 6: return this.critSnail(c);
      case 7: return this.critTadpole(c);
      case 8: return this.critSpawn(c);
      case 9: return this.critCrawfish(c);
    }
  };
  // tinted colour helper: lit, highlighted when selected, blended toward water
  P.ctint = function (c, col, i, fade) {
    let k = this.lit(col);
    if (c.id === this.selectedId || c.id === this.hoverId) k = mix(k, [255, 255, 255], 0.2);
    return fade > 0 ? mix(k, this.wb(i), fade) : k;
  };

  // material helper: returns a style function evaluated per cell (tinted / faded / highlighted)
  // opt: { line: (x,y)=>angle } draws direction-aware line glyphs; { glyph: true } allows shape-matched glyphs
  P.mat = function (c, fade, base, bg, fg, ch, opt) {
    return (i, x, y) => ({ base: this.ctint(c, base, i, fade), bg: bg && this.ctint(c, bg, i, fade), fg: fg && this.ctint(c, fg, i, fade), ch: ch == null ? 32 : C(ch),
      line: opt && opt.line ? dirChar(opt.line(x, y)) : 0, glyph: opt && opt.glyph, edge: opt && opt.edge != null ? dirChar(opt.edge) : 0 });
  };
  const capsule = (x, y, l) => { // l: {ax, ay, dx, dy, r0, r1}; returns t or -1
    const px = x - l.ax, py = y - l.ay, L2 = l.dx * l.dx + l.dy * l.dy || 1;
    const t = clamp((px * l.dx + py * l.dy) / L2, 0, 1), qx = px - l.dx * t, qy = py - l.dy * t;
    return qx * qx + qy * qy < (l.r0 + (l.r1 - l.r0) * t) ** 2 ? t : -1;
  };

  // ---------------------------------------------------------------- turtle
  P.critTurtle = function (c) {
    const S0 = c.size, h = c.h, fx = Math.cos(h), fy = Math.sin(h), sx = -fy, sy = fx;
    const L = S0 * 0.5, W = S0 * 0.4, bask = c.state === 2, z = bask ? 6 : 2;
    const fade = bask ? 0 : 0.06 + Math.max(0, c.a) * 0.5, pal = TURTLE[c.v % 2];
    const m = bask ? 0 : Math.min(1, c.b + 0.2);
    const limbs = [];
    const limb = (u, vs, ang, len, r0, r1, claw) => limbs.push({ ax: c.x + fx * L * u + sx * W * vs, ay: c.y + fy * L * u + sy * W * vs, dx: Math.cos(ang) * len, dy: Math.sin(ang) * len, r0, r1, claw });
    for (const side of [-1, 1]) {
      const fa = bask ? h + side * 1.2 : h + side * (1.05 + Math.sin(c.phase + (side > 0 ? 0 : PI)) * 0.55 * m);
      const ba = bask ? h + side * 2.45 : h + side * (2.25 + Math.sin(c.phase + (side > 0 ? PI : 0)) * 0.4 * m);
      limb(0.52, 0.7 * side, fa, S0 * 0.32, S0 * 0.075, S0 * 0.05, true);
      limb(-0.55, 0.68 * side, ba, S0 * 0.22, S0 * 0.07, S0 * 0.04, true);
    }
    limb(-0.9, 0, h + PI + Math.sin(c.phase) * 0.25 * m, S0 * 0.16, S0 * 0.045, S0 * 0.012, false);
    limb(0.85, 0, h, S0 * 0.16, S0 * 0.065, S0 * 0.06, false); // neck
    const hl = S0 * 0.13, hw = S0 * 0.095, hcx = c.x + fx * (L + S0 * 0.15), hcy = c.y + fy * (L + S0 * 0.15);
    const VB = [-0.62, -0.26, 0.1, 0.46], CB = [-0.48, -0.05, 0.38], LW = 0.04;
    const sample = (x, y) => {
      const dx = x - c.x, dy = y - c.y, u = (dx * fx + dy * fy) / L, v = (dx * sx + dy * sy) / W, r2 = u * u + v * v;
      if (r2 < 1) { // carapace: vertebral, costal and marginal scutes
        const r = Math.sqrt(r2);
        if (r > 0.8) { if (r < 0.84) return 12; const seg = (Math.atan2(v, u) / (2 * PI) + 1) * 24; return seg - Math.floor(seg) < 0.14 ? 4 : 3; }
        const av = Math.abs(v);
        if (av < 0.32) { for (const b of VB) if (Math.abs(u - b) < LW) return 2; return av > 0.28 ? 11 : 1; }
        const uu = u + (av - 0.3) * 0.3; for (const b of CB) if (Math.abs(uu - b) < LW) return 2;
        return 1;
      }
      const hx = x - hcx, hy = y - hcy, hu = (hx * fx + hy * fy) / hl, hv = (hx * sx + hy * sy) / hw;
      if (hu * hu + hv * hv < 1) {
        const ahv = Math.abs(hv);
        if ((hu - 0.2) ** 2 + (ahv - 0.6) ** 2 < 0.05) return 7;
        if (pal.ear && (hu + 0.45) ** 2 + (ahv - 0.72) ** 2 < 0.08) return 8;
        return Math.abs(Math.sin(hv * 6.5 + hu * 1.5)) > 0.82 ? 6 : 5;
      }
      for (const l of limbs) { const t = capsule(x, y, l); if (t >= 0) return l.claw && t > 0.86 ? 9 : Math.abs(Math.sin(t * 11)) > 0.9 ? 6 : 5; }
      return 0;
    };
    const shellM = (i, x, y) => {
      const dx = x - c.x, dy = y - c.y, u = (dx * fx + dy * fy) / L, v = (dx * sx + dy * sy) / W, r = Math.sqrt(u * u + v * v);
      // each scute gets its own tone so the plates read even without lines
      const av = Math.abs(v), sc = av < 0.32 ? VB.filter((b) => u > b).length : 10 + CB.filter((b) => u + (av - 0.3) * 0.3 > b).length + (v < 0 ? 5 : 0);
      const sh = (0.7 + 0.42 * (1 - r) + u * 0.05 - v * 0.04) * (0.9 + 0.2 * N.hash2(sc, 3, c.id)), col = this.ctint(c, mul(pal.shell, sh), i, fade);
      return { base: col, bg: col, fg: this.ctint(c, pal.line, i, fade), ch: 32 };
    };
    const across = { line: () => h + PI / 2 }, along = { line: () => h };
    const radial = { line: (x, y) => Math.atan2(y - c.y, x - c.x) }, ring = { line: (x, y) => Math.atan2(y - c.y, x - c.x) + PI / 2 };
    const mats = [null, (i, x, y) => ({ ...shellM(i, x, y), base: this.ctint(c, mul(pal.shell, 0.55), i, fade) }), this.mat(c, fade, pal.line, mul(pal.shell, 0.7), pal.line, '+', across),
      this.mat(c, fade, pal.rimBg, pal.rimBg, pal.rim, ' '), this.mat(c, fade, pal.rim, pal.rimBg, pal.rim, '|', radial),
      this.mat(c, fade, pal.skin, pal.skin, pal.stripe, ' '), this.mat(c, fade, pal.stripe, pal.skin, pal.stripe, '='),
      this.mat(c, fade, [14, 14, 10], pal.skin, [14, 14, 10], 'o'), this.mat(c, fade, pal.ear || pal.skin, mul(pal.ear || pal.skin, 0.85), null, ' '),
      this.mat(c, fade, [215, 205, 175], mul(pal.skin, 0.7), [225, 215, 185], "'"), null,
      this.mat(c, fade, pal.line, mul(pal.shell, 0.7), pal.line, '|', along), this.mat(c, fade, pal.line, pal.rimBg, pal.line, '-', ring)];
    mats[7] = this.mat(c, fade, [14, 14, 10], pal.skin, [14, 14, 10], 'o', { glyph: true });
    const R = S0 * 0.95;
    this.shape(c.x - R, c.y - R, c.x + R, c.y + R, z, sample, mats);
  };

  // ---------------------------------------------------------------- frog
  P.critFrog = function (c) {
    const jump = c.state === 1, k = 1 + (jump ? c.a * 0.3 : 0), S0 = c.size * k, h = c.h;
    const fx = Math.cos(h), fy = Math.sin(h), sx = -fy, sy = fx;
    const x = c.x - (jump ? c.a * 8 : 0), y = c.y - (jump ? c.a * 16 : 0);
    const pal = FROG[c.v % 3], fade = c.state === 2 ? 0.35 : 0, z = jump ? 7 : c.state === 2 ? 3 : 6;
    const ext = jump ? 1 : c.state === 2 ? (Math.sin(c.phase) + 1) / 2 : 0;
    const lerp = (a, b) => a + (b - a) * ext;
    const legs = [], feet = [];
    const seg = (ax, ay, ang, len, r0, r1) => { const l = { ax, ay, dx: Math.cos(ang) * len, dy: Math.sin(ang) * len, r0, r1, ang, len }; legs.push(l); return [ax + l.dx, ay + l.dy]; };
    for (const side of [-1, 1]) {
      const hx = x - fx * S0 * 0.22 + sx * S0 * 0.14 * side, hy = y - fy * S0 * 0.22 + sy * S0 * 0.14 * side;
      const [kx, ky] = seg(hx, hy, h + side * lerp(PI * 0.72, PI - 0.28), S0 * lerp(0.28, 0.36), S0 * 0.075, S0 * 0.055);
      const sa = h + side * lerp(PI * 0.2, PI - 0.12);
      const [ax, ay] = seg(kx, ky, sa, S0 * lerp(0.27, 0.33), S0 * 0.05, S0 * 0.035);
      feet.push({ ax, ay, ang: sa + side * lerp(0.35, 0), len: S0 * 0.2, w: S0 * 0.085 });
      const [wx, wy] = seg(x + fx * S0 * 0.14 + sx * S0 * 0.13 * side, y + fy * S0 * 0.14 + sy * S0 * 0.13 * side, h + side * lerp(0.85, 0.4), S0 * 0.2, S0 * 0.038, S0 * 0.03);
      feet.push({ ax: wx, ay: wy, ang: h + side * lerp(0.6, 0.3), len: S0 * 0.08, w: S0 * 0.045 });
    }
    const eyes = [-1, 1].map((sd) => [x + fx * S0 * 0.24 + sx * S0 * 0.165 * sd, y + fy * S0 * 0.24 + sy * S0 * 0.165 * sd]);
    const tymp = c.v % 3 === 2 ? [-1, 1].map((sd) => [x + fx * S0 * 0.11 + sx * S0 * 0.2 * sd, y + fy * S0 * 0.11 + sy * S0 * 0.2 * sd]) : [];
    const er = S0 * 0.085;
    const sample = (px, py) => {
      for (const [ex, ey] of eyes) { const d = Math.hypot(px - ex, py - ey); if (d < er) return d < er * 0.45 ? 6 : 5; }
      const dx = px - x, dy = py - y, U = (dx * fx + dy * fy) / S0, V = (dx * sx + dy * sy) / S0;
      if (((U + 0.06) / 0.34) ** 2 + (V / 0.25) ** 2 < 1 || ((U - 0.2) / 0.17) ** 2 + (V / 0.2) ** 2 < 1) {
        for (const [tx, ty] of tymp) if (Math.hypot(px - tx, py - ty) < S0 * 0.055) return 7;
        if (pal.ridge && Math.abs(Math.abs(V) - 0.15) < 0.022 && U > -0.32 && U < 0.2) return 3;
        if (pal.spots && N.noise3(U * 8, V * 8, c.id * 0.37) > 0.42 - pal.spots * 0.22) return 2;
        return 1;
      }
      for (const f of feet) {
        const ox = px - f.ax, oy = py - f.ay, t = (ox * Math.cos(f.ang) + oy * Math.sin(f.ang)) / f.len;
        if (t >= 0 && t <= 1 && Math.abs(oy * Math.cos(f.ang) - ox * Math.sin(f.ang)) < f.w * (0.25 + t)) return 9;
      }
      for (let n = 0; n < legs.length; n++) { const t = capsule(px, py, legs[n]); if (t >= 0) return pal.bars && Math.sin(t * 12) > 0.6 ? 2 : 13 + n; }
      return 0;
    };
    const legC = mul(pal.body, 0.85);
    const outline = mul(pal.body, 0.5);
    const mats = [null, this.mat(c, fade, outline, pal.body, pal.dark, ' '), this.mat(c, fade, pal.dark, pal.dark, pal.dark, ' '),
      this.mat(c, fade, pal.ridge || pal.body, pal.body, pal.ridge || pal.body, ':', { line: () => h }), null,
      this.mat(c, fade, pal.eye, mul(pal.eye, 0.8), [20, 20, 14], 'o', { glyph: true }), this.mat(c, fade, [12, 12, 10], pal.eye, [12, 12, 10], 'o', { glyph: true }),
      this.mat(c, fade, mul(pal.body, 0.7), mul(pal.body, 0.8), mul(pal.body, 0.55), 'O'), null,
      this.mat(c, fade, mul(legC, 0.75), mul(legC, 0.7), mul(legC, 0.5), ' '), this.mat(c, fade, legC, legC, pal.dark, ' '), null, null];
    legs.forEach((l, n) => { mats[13 + n] = this.mat(c, fade, mul(legC, 0.75), legC, pal.dark, ' ', { edge: l.ang }); });
    const R = S0 * 0.85;
    this.shape(x - R, y - R, x + R, y + R, z, sample, mats);
    for (const [ex, ey] of eyes) { const i = this.idx(Math.floor(ex / this.cw), Math.floor(ey / this.ch)); if (i >= 0) this.put(i, 111, this.ctint(c, [16, 16, 12], i, fade), this.ctint(c, pal.eye, i, fade), z); }
    if (c.state === 3 && c.b > 0) { // croak: vocal sac + text
      const sx0 = x + fx * S0 * 0.4, sy0 = y + fy * S0 * 0.4, rr = S0 * (0.05 + 0.08 * Math.abs(Math.sin(c.b * PI * 3)));
      this.blob(sx0, sy0, rr, z, (px, py) => ((px - sx0) ** 2 + (py - sy0) ** 2 < rr * rr ? 1 : 0), (i, full, e) => this.put(i, full ? 32 : e, this.lit([235, 235, 205]), full ? this.lit([215, 215, 185]) : null, z));
      const text = c.v === 2 ? 'jug-o-rum' : 'ribbit';
      if (this.pixel) this.textOverlay.push({ text, x, y: y - S0 * 0.75 - c.b * 18, col: '#ebf5cd', alpha: 1 - c.b * 0.75 });
      const gx = Math.floor(x / this.cw - text.length / 2), gy = Math.floor((y - S0 * 0.7) / this.ch) - 1 - Math.floor(c.b * 1.5);
      if (!this.pixel) for (let t = 0; t < text.length; t++) {
        const i = this.idx(gx + t, gy); if (i < 0) continue;
        this.put(i, C(text[t]), mix(this.lit([235, 245, 205]), this.wb(i), c.b * 0.75), null, 10);
      }
    }
    if (c.state === 4 && c.b > 3) this.stroke(x + fx * S0 * 0.38, y + fy * S0 * 0.38, h, c.b, z + 1, this.lit([235, 120, 140]), 111);
  };

  // ---------------------------------------------------------------- insects & co
  P.critStrider = function (c) {
    const h = c.h, fx = Math.cos(h), fy = Math.sin(h);
    const leg = (k, i) => mix(this.lit([185, 175, 150]), this.wb(i), 0.15 + k * 0.3);
    for (const side of [-1, 1]) for (const [a, l] of [[0.45, 7], [1.35, 16], [2.45, 14]]) {
      const ang = h + side * (a + Math.sin(c.phase * 3 + a) * 0.08 * c.b);
      this.stroke(c.x, c.y, ang, l, 3, leg, null, { start: 3, water: true });
      if (l > 10) { const i = this.idx(Math.floor((c.x + Math.cos(ang) * l) / this.cw), Math.floor((c.y + Math.sin(ang) * l) / this.ch)); if (i >= 0 && this.Z[i] < 3) this.put(i, 46, mix(this.wb(i), this.theme.foam, 0.45), null, 3); }
    }
    this.stroke(c.x - fx * 4, c.y - fy * 4, h, 9, 3, this.ctint(c, [196, 164, 112], 0, 0), null);
  };
  P.critWhirligig = function (c) {
    const i = this.idx(Math.floor(c.x / this.cw), Math.floor(c.y / this.ch));
    if (i < 0 || this.BANK[i]) return;
    const t = this.idx(Math.floor((c.x - Math.cos(c.h) * 9) / this.cw), Math.floor((c.y - Math.sin(c.h) * 9) / this.ch));
    if (t >= 0 && t !== i && this.Z[t] < 3) this.put(t, 46, mix(this.wb(t), this.theme.foam, 0.35), null, 2);
    this.put(i, Math.sin(c.phase) > 0 ? 111 : 48, this.ctint(c, [215, 225, 235], i, 0), this.ctint(c, [12, 14, 18], i, 0), 3);
  };
  P.critDragonfly = function (c) {
    const fly = c.state !== 1, z = fly ? 8 : 6, h = c.h, fx = Math.cos(h), fy = Math.sin(h), col = DRAGON[c.v % 3];
    const flick = Math.sin(c.phase);
    const S0 = c.size;
    if (!fly || flick > -0.4) {
      const wing = (k, i) => mix(this.wb(i), this.lit([215, 232, 245]), (fly ? 0.45 + 0.2 * flick : 0.6) * (1 - k * 0.3));
      for (const side of [-1, 1]) {
        this.stroke(c.x + fx * S0 * 0.1, c.y + fy * S0 * 0.1, h + side * (PI / 2 - 0.15 - (fly ? flick * 0.2 : 0)), S0 * 0.58, z, wing, null, { start: 2 });
        this.stroke(c.x - fx * S0 * 0.08, c.y - fy * S0 * 0.08, h + side * (PI / 2 + 0.25 + (fly ? flick * 0.2 : 0)), S0 * 0.54, z, wing, null, { start: 2 });
      }
    }
    this.stroke(c.x + fx * S0 * 0.12, c.y + fy * S0 * 0.12, h + PI, S0 * 0.85, z, (k, i) => this.ctint(c, mul(col, Math.floor(k * 9) % 2 ? 0.6 : 1 - k * 0.2), i, 0), C('-'));
    this.putW(c.x, c.y, C('#'), this.ctint(c, mul(col, 0.8), 0, 0), null, z);
    this.putW(c.x + fx * S0 * 0.22, c.y + fy * S0 * 0.22, 79, this.ctint(c, mix(col, [255, 255, 255], 0.35), 0, 0), this.ctint(c, mul(col, 0.5), 0, 0), z);
  };
  P.critSnail = function (c) {
    const i = this.idx(Math.floor(c.x / this.cw), Math.floor(c.y / this.ch));
    if (i < 0 || this.BANK[i]) return;
    this.put(i, 64, this.ctint(c, [168, 126, 72], i, 0.3), null, 1);
    this.putW(c.x + Math.cos(c.h) * 7, c.y + Math.sin(c.h) * 7, 45, this.ctint(c, [150, 150, 130], i, 0.4), null, 1);
  };
  P.critTadpole = function (c) {
    const fx = Math.cos(c.h), fy = Math.sin(c.h), sx = -fy, sy = fx;
    const i = this.idx(Math.floor(c.x / this.cw), Math.floor(c.y / this.ch));
    if (i < 0 || this.BANK[i]) return;
    for (let k = 2; k >= 1; k--) {
      const w = Math.sin(c.phase - k * 1.4) * 2.5 * k;
      const j = this.idx(Math.floor((c.x - fx * k * 6 + sx * w) / this.cw), Math.floor((c.y - fy * k * 6 + sy * w) / this.ch));
      if (j >= 0 && j !== i && !this.BANK[j]) this.put(j, 126, this.ctint(c, [96, 92, 66], j, 0.3), null, 2);
    }
    this.put(i, c.size > 12 ? 79 : 111, this.ctint(c, [124, 112, 78], i, 0.1), null, 2);
  };
  P.critSpawn = function (c) {
    const n = 9;
    for (let k = 0; k < n; k++) {
      const a = N.hash2(c.id, k, 1) * 2 * PI, r = Math.sqrt(N.hash2(c.id, k, 2)) * c.size * 0.8;
      const i = this.idx(Math.floor((c.x + Math.cos(a) * r) / this.cw), Math.floor((c.y + Math.sin(a) * r * 0.8) / this.ch));
      if (i < 0 || this.BANK[i]) continue;
      this.put(i, c.a > 0.7 && k % 3 === 0 ? 101 : 111, this.ctint(c, [210, 220, 205], i, 0.45), null, 3);
    }
  };

  // ---------------------------------------------------------------- picking & labels
  P.pickCritter = function (x, y) {
    let best = null, bd = Infinity;
    for (const c of this.lastCrit || []) { const d = Math.hypot(c.x - x, c.y - y) - Math.max(8, c.size * 0.5); if (d < bd) { bd = d; best = c; } }
    return best && bd < 14 ? best.id : null;
  };
  P.critName = function (id) {
    const m = this.critMeta && this.critMeta.get(id);
    if (m) return m.name;
    const c = (this.lastCrit || []).find((q) => q.id === id);
    return c ? byCode[c.code].name.replace(/s$/, '') : null;
  };
  P.critLabels = function (list) {
    for (const c of list) {
      if (c.id !== this.selectedId && c.id !== this.hoverId) continue;
      const text = ' ' + this.critName(c.id) + ' ';
      if (this.pixel) { this.textOverlay.push({ text, x: c.x, y: c.y - c.size * 0.6 - 16, box: true }); continue; }
      const gx = Math.floor(c.x / this.cw - text.length / 2), gy = Math.floor((c.y - c.size * 0.6) / this.ch) - 2;
      for (let k = 0; k < text.length; k++) this.put(this.idx(gx + k, gy), C(text[k]), [255, 250, 230], [20, 28, 36], 10);
    }
  };
})(self);
