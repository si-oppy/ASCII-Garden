/* Drawing for pond-management things: floating leaves, twigs and driftwood, and equipment. */
(function (root) {
  'use strict';
  const P = root.PondRenderer.prototype, N = root.PondNoise;
  const { dirChar, mix, mul, clamp, C } = root.PondRenderUtil;
  const DS = root.PondSim.DSTRIDE, PI = Math.PI;
  const wrap = (a) => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
  const LEAF = [[200, 122, 40], [176, 72, 32], [206, 172, 62], [116, 136, 52], [146, 94, 52], [190, 150, 70]];

  P.interpDebris = function (a, b, al) {
    const A = a.deb, B = b.deb, out = [];
    if (!A) return out;
    if (!b.dmap) { b.dmap = new Map(); for (let o = 0; o < B.length; o += DS) b.dmap.set(B[o], o); }
    for (let o = 0; o < A.length; o += DS) {
      const q = b.dmap.get(A[o]), F = q === undefined ? A : B, k = q === undefined ? o : q;
      const seed = Math.floor(A[o + 6] / 2), soak = A[o + 6] - seed * 2;
      out.push({ id: A[o], kind: A[o + 1], x: A[o + 2] + (F[k + 2] - A[o + 2]) * al, y: A[o + 3] + (F[k + 3] - A[o + 3]) * al,
        rot: A[o + 4] + wrap(F[k + 4] - A[o + 4]) * al, size: A[o + 5], seed, soak });
    }
    return out;
  };

  P.drawDebris = function (list) {
    for (const d of list) {
      const fx = Math.cos(d.rot), fy = Math.sin(d.rot), sx = -fy, sy = fx, sink = clamp((d.soak - 0.6) / 0.4, 0, 1) * 0.7;
      if (d.kind === 0) { // leaf: pointed oval with a midrib
        const col = mul(LEAF[d.seed % LEAF.length], 1 - d.soak * 0.35), L = d.size * 0.5, W = d.size * 0.28;
        this.blob(d.x, d.y, L + 2, 3, (x, y) => { const u = ((x - d.x) * fx + (y - d.y) * fy) / L, v = ((x - d.x) * sx + (y - d.y) * sy) / W; return u * u + v * v * (1 + Math.max(0, u) * 0.6) < 1 ? 1 : 0; },
          (i, full, e) => { if (this.BANK[i]) return; const c = mix(this.lit(col), this.wb(i), sink); this.put(i, full ? dirChar(d.rot) : e, full ? mul(c, 0.7) : c, full ? c : null, 3); });
      } else if (d.kind === 1) { // twig with a couple of side shoots
        const col = (k, i) => mix(this.lit(mul([118, 86, 54], 1 - d.soak * 0.3)), this.wb(i), sink);
        this.stroke(d.x - fx * d.size * 0.5, d.y - fy * d.size * 0.5, d.rot, d.size, 3, col, null, { water: true });
        for (const [t, side] of [[0.35, 1], [0.6, -1]]) this.stroke(d.x + fx * d.size * (t - 0.5), d.y + fy * d.size * (t - 0.5), d.rot + side * 0.7, d.size * 0.28, 3, col, null, { water: true });
      } else { // driftwood: a log with bark grain and pale cut ends
        const L = d.size * 0.5, W = Math.max(5, d.size * 0.09), bark = [96, 74, 50], end = [176, 148, 106];
        this.shape(d.x - L - W, d.y - L - W, d.x + L + W, d.y + L + W, 4, (x, y) => {
          const u = (x - d.x) * fx + (y - d.y) * fy, v = (x - d.x) * sx + (y - d.y) * sy;
          if (Math.abs(u) > L || Math.abs(v) > W * (1 - 0.15 * Math.abs(u) / L)) return 0;
          if (Math.abs(u) > L - 3) return 3;
          return Math.abs(Math.sin(v * 1.3 + N.noise1(u * 0.08 + d.seed) * 2)) > 0.85 ? 2 : 1;
        }, [null,
          (i) => ({ base: this.lit(mul(bark, 0.6)), bg: this.lit(bark), fg: this.lit(mul(bark, 0.7)), ch: 32 }),
          (i) => ({ base: this.lit(mul(bark, 0.6)), bg: this.lit(bark), fg: this.lit(mul(bark, 0.62)), ch: 32, line: dirChar(d.rot) }),
          (i) => ({ base: this.lit(end), bg: this.lit(end), fg: this.lit(mul(end, 0.7)), ch: C('@') })], { water: false });
      }
    }
  };

  P.drawDevices = function (t) {
    for (const d of this.devices || []) {
      if (d.kind === 'aerator') { // air stone: a ring of rising bubbles
        for (let k = 0; k < 10; k++) {
          const ph = ((t * 0.9 + k / 10) % 1), a = k * 2.4 + N.noise1(k + t * 0.3) * 0.6, r = 4 + ph * 22;
          const i = this.idx(Math.floor((d.x + Math.cos(a) * r) / this.cw), Math.floor((d.y + Math.sin(a) * r * 0.8) / this.ch));
          if (i < 0 || this.BANK[i]) continue;
          this.put(i, ph < 0.3 ? 79 : ph < 0.7 ? 111 : 46, mix(this.wb(i), this.theme.foam, 0.9 - ph * 0.5), null, 3);
        }
        this.putW(d.x, d.y, C('@'), this.lit([150, 160, 165]), this.lit([70, 80, 90]), 3);
      } else if (d.kind === 'filter') { // box filter with a splashing return
        const W = 14, H = 9, clog = d.clog || 0, body = mix([58, 74, 68], [96, 78, 50], clog);
        this.shape(d.x - W, d.y - H, d.x + W, d.y + H, 5, (x, y) => (Math.abs(x - d.x) < W && Math.abs(y - d.y) < H ? (Math.abs(x - d.x) > W - 3 || Math.abs(y - d.y) > H - 3 ? 2 : 1) : 0),
          [null, (i) => ({ base: this.lit(body), bg: this.lit(body), fg: this.lit(mul(body, 0.6)), ch: C('#') }), (i) => ({ base: this.lit(mul(body, 1.4)), bg: this.lit(mul(body, 1.25)), fg: this.lit(mul(body, 1.6)), ch: 32 })]);
        const flow = 1 - clog * 0.85;
        for (let k = 0; k < 5; k++) {
          const ph = (t * 1.5 + k / 5) % 1, i = this.idx(Math.floor((d.x + W + 3 + ph * 16 * flow) / this.cw), Math.floor((d.y + (N.hash2(k, 3, d.id) - 0.5) * 10) / this.ch));
          if (i >= 0 && !this.BANK[i] && flow > 0.2) this.put(i, ph < 0.5 ? 126 : 46, mix(this.wb(i), this.theme.foam, (1 - ph) * flow), null, 3);
        }
      } else if (d.kind === 'uv') { // UV clarifier with a violet glow
        this.stroke(d.x - 10, d.y, 0, 20, 5, this.lit([156, 158, 168]), null);
        this.putW(d.x, d.y, C('*'), [196, 140, 255], this.lit([70, 50, 110]), 5);
      }
    }
  };
})(self);
