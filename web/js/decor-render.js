/* Decorations (stones, boulders, flagstones, pebbles, roots, brush piles, shrubs, fallen trees and limbs)
   and crawfish. In pixel-art mode objects are "pixel stacked": drawn as layers one pixel row apart,
   darker at the base and lit on top, so they read as solid 3D shapes with cast shadows. */
(function (root) {
  'use strict';
  const P = root.PondRenderer.prototype, N = root.PondNoise;
  const { dirChar, mix, mul, clamp, C } = root.PondRenderUtil;
  const PI = Math.PI;

  P.layers = function (heightPx) { return this.pixel ? Math.max(0, Math.round(heightPx / this.ch)) : 0; };
  P.castShadow = function (x, y, rx, ry, rot, height) {
    if (!this.settings.shadows) return;
    const off = 3 + height * 0.55;
    this.shadeEllipse(x + off, y + off * 0.55, rx, ry, rot, 0.7);
  };

  // ---------------------------------------------------------------- rocks
  P.drawRock = function (x, y, R, seed, o) {
    o = o || {};
    const z = o.z || 5, ph = (seed % 1000) / 37, base = o.color || [122, 118, 110], moss = this.lit([92, 132, 60]);
    const flat = !!o.flat, sq = o.squash || 1.12;
    const rad = (a) => R * (0.8 + 0.25 * N.noise1(ph + Math.cos(a) * 1.3 + 2) + 0.12 * N.noise1(ph + a * 2));
    const height = o.height != null ? o.height : flat ? R * 0.22 : R * 0.75;
    if (!o.noShadow) this.castShadow(x, y, R, R * 0.85, 0, this.pixel ? height : 4);
    const L = this.layers(height);
    for (let k = 0; k <= L; k++) {
      const f = L ? k / L : 1, top = k === L, sc = 1 - f * f * (flat ? 0.06 : 0.4), yy = y - k * this.ch;
      const inside = (px, py) => { const dx = (px - x) / sc, dy = ((py - yy) * sq) / sc; return dx * dx + dy * dy < rad(Math.atan2(dy, dx)) ** 2 ? 1 : 0; };
      this.blob(x, yy, R * 1.3 * sc, z, inside, (i, full, edgeCh, px, py) => {
        if (o.water && this.BANK[i]) return;
        const dx = (px - x) / R, dy = (py - yy) / R;
        if (!top) { // stacked side wall
          const side = this.lit(mul(base, 0.45 + 0.35 * f + (dx < 0 ? 0.05 : -0.05)));
          this.put(i, full ? 32 : edgeCh, side, full ? side : null, z);
          return;
        }
        const l = clamp(0.78 - dx * 0.28 - dy * 0.36, 0.38, 1.25);
        let col = this.lit(mul(base, l));
        if (o.dim) col = mix(col, this.wb(i), o.dim);
        if (!full) { this.put(i, edgeCh, col, null, z); return; }
        const h = N.hash2(Math.floor(px), Math.floor(py), seed);
        const mossy = o.moss !== false && N.noise3(px * 0.06, py * 0.06, ph) > 0.22 && dy < 0.3;
        this.put(i, h < 0.12 ? 46 : h < 0.2 ? 58 : 32, mossy ? moss : mul(col, 1.15), mossy ? mix(col, moss, 0.5) : mul(col, 0.8), z);
      });
    }
  };
  P.plant_stone = function (p) { this.drawRock(p.x, p.y, p.size / 2, p.seed); };
  P.plant_boulder = function (p) { this.drawRock(p.x, p.y, p.size / 2, p.seed, { color: [116, 112, 106] }); };
  P.plant_flagstone = function (p) { this.drawRock(p.x, p.y, p.size / 2, p.seed, { flat: true, squash: 1.35, color: [150, 138, 116], moss: false }); };
  P.plant_pebbles = function (p, t, r) { // a bed of small rounded stones on the bottom
    const n = Math.round(p.size / 3.2), cols = [[150, 140, 120], [120, 116, 108], [170, 150, 120], [100, 96, 92], [180, 170, 150]];
    for (let k = 0; k < n; k++) {
      const a = r() * 2 * PI, d = Math.sqrt(r()) * p.size * 0.55, R = 2.5 + r() * 4.5;
      this.drawRock(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d * 0.8, R, p.seed + k, { z: 1, height: R * 0.6, color: cols[k % cols.length], moss: false, dim: 0.3, noShadow: true, water: true });
    }
  };

  // ---------------------------------------------------------------- wood
  const BARK = [98, 76, 52], DEADWOOD = [124, 110, 92];
  // a trunk / branch as a stacked cylinder from (ax,ay) to (bx,by)
  P.drawLog = function (ax, ay, bx, by, w0, w1, z, col, seed) {
    const ang = Math.atan2(by - ay, bx - ax), len = Math.hypot(bx - ax, by - ay), fx = Math.cos(ang), fy = Math.sin(ang), sx = -fy, sy = fx;
    const L = this.layers(w0 * 1.5);
    for (let k = 0; k <= L; k++) {
      const f = L ? k / L : 1, top = k === L, dy = k * this.ch, sc = 1 - Math.pow(Math.abs(f * 2 - 1), 3) * 0.25;
      const x0 = Math.min(ax, bx) - w0, x1 = Math.max(ax, bx) + w0, y0 = Math.min(ay, by) - w0 - dy, y1 = Math.max(ay, by) + w0 - dy;
      this.shape(x0, y0, x1, y1, z, (px, py) => {
        const ux = px - ax, uy = py + dy - ay, u = ux * fx + uy * fy, v = ux * sx + uy * sy;
        if (u < 0 || u > len) return 0;
        const w = (w0 + (w1 - w0) * (u / len)) * sc;
        if (Math.abs(v) > w) return 0;
        if (!top) return 4;
        if (u > len - 2.5 || u < 2.5) return 3;
        return Math.abs(Math.sin(v * 1.1 + N.noise1(u * 0.07 + seed) * 2.5)) > 0.86 ? 2 : 1;
      }, [null,
        () => ({ base: this.lit(mul(col, 0.7)), bg: this.lit(mul(col, 1.05)), fg: this.lit(mul(col, 0.8)), ch: 32 }),
        () => ({ base: this.lit(mul(col, 0.7)), bg: this.lit(col), fg: this.lit(mul(col, 0.62)), ch: 32, line: dirChar(ang) }),
        () => ({ base: this.lit([176, 148, 106]), bg: this.lit([176, 148, 106]), fg: this.lit([130, 104, 70]), ch: C('@') }),
        () => ({ base: this.lit(mul(col, 0.45 + 0.4 * f)), bg: this.lit(mul(col, 0.45 + 0.4 * f)), fg: this.lit(mul(col, 0.4)), ch: 32 })]);
    }
    return L * this.ch;
  };
  // a wobbly root / branch drawn as a tapering polyline
  P.drawRoot = function (x, y, ang, len, w, col, z, seed, lift) {
    let px = x, py = y, a = ang;
    const steps = Math.max(3, Math.round(len / 6));
    for (let s = 0; s < steps; s++) {
      const u = s / steps, seg = len / steps;
      a += N.noise1(seed * 0.7 + s * 0.4) * 0.35;
      const nx = px + Math.cos(a) * seg, ny = py + Math.sin(a) * seg, ww = Math.max(0.6, w * (1 - u));
      const ly = lift ? lift * (1 - u) : 0;
      this.blob((px + nx) / 2, (py + ny) / 2 - ly, ww + 1, z, (qx, qy) => {
        const t = clamp(((qx - px) * (nx - px) + (qy + ly - py) * (ny - py)) / (seg * seg), 0, 1);
        return Math.hypot(qx - (px + (nx - px) * t), qy + ly - (py + (ny - py) * t)) < ww ? 1 : 0;
      }, (i, full, e) => { const c = this.BANK[i] ? this.lit(col) : mix(this.lit(col), this.wb(i), 0.25 + u * 0.4); this.put(i, full ? dirChar(a) : e, full ? mul(c, 0.75) : c, full ? c : null, z); });
      px = nx; py = ny;
    }
  };
  P.plant_roots = function (p, t, r) {
    const dir = p.rot, bx = p.x - Math.cos(dir) * p.size * 0.22, by = p.y - Math.sin(dir) * p.size * 0.22;
    const n = 6 + Math.floor(r() * 3), lift = this.pixel ? 6 : 0;
    for (let k = 0; k < n; k++) {
      const a = dir + (k / (n - 1) - 0.5) * 1.9 + (r() - 0.5) * 0.3;
      this.drawRoot(bx, by, a, p.size * (0.45 + r() * 0.5), p.size * (0.04 + r() * 0.025), mul(BARK, 0.85 + r() * 0.25), 5, p.seed + k * 13, lift);
    }
    this.blob(bx, by - lift, p.size * 0.09, 5, (x, y) => ((x - bx) ** 2 + (y - by + lift) ** 2 < (p.size * 0.09) ** 2 ? 1 : 0), (i, full, e) => this.put(i, full ? 64 : e, this.lit([84, 64, 44]), full ? this.lit([110, 84, 56]) : null, 5));
  };
  P.plant_brush = function (p, t, r) { // a tangle of fallen branches: good cover for small fish and crawfish
    const R = p.size * 0.5, L = this.layers(R * 0.5);
    this.castShadow(p.x, p.y, R * 0.9, R * 0.7, 0, this.pixel ? R * 0.5 : 3);
    const twigs = [];
    for (let k = 0; k < 28; k++) twigs.push([p.x + (r() - 0.5) * R * 1.2, p.y + (r() - 0.5) * R * 0.9, r() * 2 * PI, R * (0.4 + r() * 0.6), r()]);
    for (let k = 0; k <= L; k++) {
      const f = L ? k / L : 1, dy = k * this.ch;
      for (let q = Math.floor(k * twigs.length / (L + 1)); q < twigs.length; q += 1 + (k > 0 ? 1 : 0)) {
        const [x, y, a, len, sh] = twigs[q];
        const col = mul(sh > 0.5 ? DEADWOOD : BARK, 0.55 + 0.45 * f + sh * 0.1);
        this.stroke(x - Math.cos(a) * len / 2, y - Math.sin(a) * len / 2 - dy, a, len, 5, (kk, i) => this.lit(col), null);
      }
    }
    for (let k = 0; k < 10; k++) this.putW(p.x + (r() - 0.5) * R, p.y + (r() - 0.5) * R * 0.8 - L * this.ch, C(','), this.lit([150, 110, 50]), null, 5);
  };
  P.plant_shrub = function (p, t, r) { // a rounded bush, stacked into a dome in pixel mode
    const R = p.size * 0.5, L = this.layers(R * 0.8), lobes = [];
    for (let k = 0; k < 7; k++) { const a = r() * 2 * PI, d = r() * R * 0.5; lobes.push([Math.cos(a) * d, Math.sin(a) * d * 0.8, R * (0.4 + r() * 0.3)]); }
    this.castShadow(p.x, p.y, R, R * 0.8, 0, this.pixel ? R * 0.8 : 4);
    const green = [62, 112, 52], sway = Math.sin(t * 0.6 + p.seed) * 1.2;
    for (let k = 0; k <= L; k++) {
      const f = L ? k / L : 1, sc = 1 - f * f * 0.5, yy = p.y - k * this.ch, top = k === L;
      const inside = (x, y) => { for (const [ox, oy, rr] of lobes) if ((x - p.x - ox * sc - sway * f) ** 2 + (y - yy - oy * sc) ** 2 < (rr * sc) ** 2) return 1; return 0; };
      this.blob(p.x, yy, R * 1.2, 5, inside, (i, full, e, x, y) => {
        const l = top ? clamp(0.85 - (x - p.x) / R * 0.25 - (y - yy) / R * 0.3, 0.5, 1.25) : 0.5 + 0.4 * f;
        const col = this.lit(mul(green, l));
        if (!full) { this.put(i, e, col, null, 5); return; }
        const h = N.hash2(Math.floor(x), Math.floor(y), p.seed);
        const berry = top && h > 0.97 && p.flower;
        this.put(i, berry ? 111 : h < 0.25 ? 34 : h < 0.4 ? 39 : 32, berry ? this.lit([200, 50, 60]) : mul(col, 1.3), mul(col, 0.85), 5);
      });
    }
  };
  P.plant_fallentree = function (p, t, r) {
    const fx = Math.cos(p.rot), fy = Math.sin(p.rot), len = p.size, w0 = len * 0.055, w1 = len * 0.022;
    const bx = p.x - fx * len * 0.5, by = p.y - fy * len * 0.5, tx = p.x + fx * len * 0.5, ty = p.y + fy * len * 0.5;
    this.castShadow(p.x, p.y, len * 0.5, w0 * 1.3, p.rot, this.pixel ? w0 * 1.5 : 4);
    // upturned root plate standing at the base
    const RP = len * 0.11, LP = this.layers(RP * 1.1);
    for (let k = 0; k <= LP; k++) {
      const f = LP ? k / LP : 1, yy = by - k * this.ch, sc = Math.sqrt(Math.max(0.05, 1 - Math.pow(f * 2 - 1, 2)));
      this.blob(bx, yy, RP, 5, (x, y) => { const u = ((x - bx) * fx + (y - yy) * fy) / (RP * 0.35), v = ((x - bx) * -fy + (y - yy) * fx) / (RP * (this.pixel ? sc : 1)); return u * u + v * v < 1 ? 1 : 0; },
        (i, full, e, x, y) => { const c = this.lit(mul([94, 72, 50], 0.6 + 0.4 * f)); this.put(i, full ? (N.hash2(Math.floor(x), Math.floor(y), 3) < 0.3 ? 37 : 32) : e, mul(c, 1.3), c, 5); });
    }
    for (let k = 0; k < 7; k++) this.drawRoot(bx, by - LP * this.ch * 0.5, p.rot + PI + (r() - 0.5) * 2.4, RP * (0.7 + r() * 0.6), 2, BARK, 5, p.seed + k, 0);
    const h = this.drawLog(bx + fx * RP * 0.3, by + fy * RP * 0.3, tx, ty, w0, w1, 5, BARK, p.seed);
    // branches from the upper trunk, weathered grey; the lift keeps them on top of the stacked trunk
    for (let k = 0; k < 9; k++) {
      const u = 0.38 + (k / 9) * 0.6, side = k % 2 ? 1 : -1, a = p.rot + side * (0.45 + r() * 0.7);
      const ox = bx + fx * len * u, oy = by + fy * len * u - h, bl = len * (0.1 + r() * 0.16) * (1.15 - u * 0.4);
      this.stroke(ox, oy, a, bl, 5, (kk, i) => this.lit(mul(DEADWOOD, 0.9 - kk * 0.2)), null);
      const ex = ox + Math.cos(a) * bl, ey = oy + Math.sin(a) * bl;
      for (const s2 of [-0.6, 0.5]) this.stroke(ex - Math.cos(a) * bl * 0.3, ey - Math.sin(a) * bl * 0.3, a + s2, bl * 0.35, 5, this.lit(mul(DEADWOOD, 0.8)), null);
    }
  };
  P.plant_limb = function (p, t, r) {
    const fx = Math.cos(p.rot), fy = Math.sin(p.rot), len = p.size, w0 = len * 0.045;
    this.castShadow(p.x, p.y, len * 0.5, w0 * 1.3, p.rot, this.pixel ? w0 * 1.5 : 3);
    const ax = p.x - fx * len * 0.5, ay = p.y - fy * len * 0.5;
    const h = this.drawLog(ax, ay, p.x + fx * len * 0.5, p.y + fy * len * 0.5, w0, w0 * 0.45, 5, mul(BARK, 1.05), p.seed);
    for (let k = 0; k < 4; k++) {
      const u = 0.35 + k * 0.17, side = k % 2 ? 1 : -1, a = p.rot + side * (0.5 + r() * 0.5);
      this.stroke(ax + fx * len * u, ay + fy * len * u - h, a, len * (0.12 + r() * 0.12), 5, this.lit(DEADWOOD), null);
    }
  };

  // ---------------------------------------------------------------- crawfish
  P.critCrawfish = function (c) {
    const S0 = c.size, h = c.h, fx = Math.cos(h), fy = Math.sin(h), sx = -fy, sy = fx;
    const turb = this.eco ? this.eco.r.turb / 100 : 0, fade = 0.22 + turb * 0.4, z = 1;
    const body = [148, 64, 42], dark = [112, 46, 32], pale = [196, 120, 84];
    const tint = (col, i) => this.ctint(c, col, i, fade);
    const leg = Math.sin(c.phase) * 0.25;
    for (const side of [-1, 1]) {
      for (let k = 0; k < 3; k++) this.stroke(c.x + fx * S0 * (0.05 - k * 0.08), c.y + fy * S0 * (0.05 - k * 0.08), h + side * (1.5 + k * 0.2 + leg * (k % 2 ? 1 : -1)), S0 * 0.2, z, (kk, i) => tint(dark, i), null, { water: true });
      this.stroke(c.x + fx * S0 * 0.28, c.y + fy * S0 * 0.28, h + side * 0.18, S0 * 0.75, z, (kk, i) => tint(mul(pale, 0.9), i), null, { water: true }); // antennae
      const cx = c.x + fx * S0 * 0.22 + sx * S0 * 0.1 * side, cy = c.y + fy * S0 * 0.22 + sy * S0 * 0.1 * side, ca = h + side * (0.45 + Math.sin(c.phase * 0.3) * 0.1);
      this.stroke(cx, cy, ca, S0 * 0.28, z, (kk, i) => tint(dark, i), null, { water: true });
      const px = cx + Math.cos(ca) * S0 * 0.34, py = cy + Math.sin(ca) * S0 * 0.34, pr = S0 * 0.09;
      this.blob(px, py, pr * 1.6, z, (x, y) => { const u = ((x - px) * Math.cos(ca) + (y - py) * Math.sin(ca)) / (pr * 1.5), v = ((x - px) * -Math.sin(ca) + (y - py) * Math.cos(ca)) / pr; return u * u + v * v < 1 ? 1 : 0; },
        (i, full, e) => { if (!this.BANK[i]) this.put(i, full ? 86 : e, tint(dark, i), full ? tint(body, i) : null, z); });
    }
    const segs = [[0.12, 0.2, 0.13], [-0.1, 0.09, 0.1], [-0.2, 0.08, 0.085], [-0.29, 0.07, 0.07], [-0.37, 0.06, 0.055]];
    this.shape(c.x - S0, c.y - S0, c.x + S0, c.y + S0, z, (x, y) => {
      const dx = x - c.x, dy = y - c.y, u = (dx * fx + dy * fy) / S0, v = (dx * sx + dy * sy) / S0;
      for (let k = 0; k < segs.length; k++) { const [cu, lu, wv] = segs[k]; if (((u - cu) / lu) ** 2 + (v / wv) ** 2 < 1) return k === 0 ? 1 : 2; }
      if (u < -0.4 && u > -0.52 && Math.abs(v) < (-0.4 - u) * 1.2 + 0.03) return 3; // tail fan
      return 0;
    }, [null, (i) => ({ base: tint(dark, i), bg: tint(body, i), fg: tint(dark, i), ch: 32 }), (i) => ({ base: tint(dark, i), bg: tint(mul(body, 0.92), i), fg: tint(dark, i), ch: 32, line: dirChar(h + PI / 2) }),
      (i) => ({ base: tint(pale, i), bg: tint(pale, i), fg: tint(body, i), ch: 32 })], { water: true });
  };
})(self);
