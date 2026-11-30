/* Small seeded value-noise / RNG helpers shared by the simulation (Node) and renderer (browser). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PondNoise = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2(x, y, s) {
    let h = (x * 374761393 + y * 668265263 + (s | 0) * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  const perm = new Uint8Array(512);
  (function () {
    const r = mulberry32(1337);
    const p = [];
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  })();
  const grad = new Float32Array(256);
  for (let i = 0; i < 256; i++) grad[i] = (perm[i] / 255) * 2 - 1;

  const fade = (t) => t * t * (3 - 2 * t);

  function noise1(x) {
    const xi = Math.floor(x), xf = x - xi;
    const a = grad[perm[xi & 255]], b = grad[perm[(xi + 1) & 255]];
    return a + (b - a) * fade(xf);
  }

  function noise3(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const u = fade(xf), v = fade(yf), w = fade(zf);
    const X = xi & 255, Y = yi & 255, Z = zi & 255;
    const A = perm[X] + Y, AA = perm[A] + Z, AB = perm[A + 1] + Z;
    const B = perm[X + 1] + Y, BA = perm[B] + Z, BB = perm[B + 1] + Z;
    const l = (a, b, t) => a + (b - a) * t;
    return l(
      l(l(grad[perm[AA]], grad[perm[BA]], u), l(grad[perm[AB]], grad[perm[BB]], u), v),
      l(l(grad[perm[AA + 1]], grad[perm[BA + 1]], u), l(grad[perm[AB + 1]], grad[perm[BB + 1]], u), v),
      w
    );
  }

  function fbm3(x, y, z, oct) {
    let s = 0, a = 0.5, f = 1;
    for (let i = 0; i < oct; i++) { s += a * noise3(x * f, y * f, z * f); f *= 2.03; a *= 0.5; }
    return s;
  }

  return { mulberry32, hash2, noise1, noise3, fbm3 };
});
