/* Draws the app / tray icon (a koi in a round pond) procedurally, so no binary assets are needed.
   `node electron/icon.js` writes assets/icon.png (256px) for packaging. */
const zlib = require('zlib');

function draw(N) {
  const px = new Float32Array(N * N * 4), SS = 4;
  const C = N / 2, R = N * 0.47;
  const koi = (x, y) => { // coords in -1..1; fish swims toward the upper right, gently curved
    const a = 0.75, u0 = x * Math.cos(a) + y * Math.sin(a), v0 = -x * Math.sin(a) + y * Math.cos(a);
    const u = u0 + 0.05, v = v0 + 0.18 * (u - 0.1) ** 2; // slight S-bend
    // body profile: rounded head at u=0.62, tapering to the tail root at u=-0.38
    if (u < 0.62 && u > -0.38) {
      const t = (0.62 - u) / 1.0;
      const w = 0.21 * (t < 0.22 ? Math.sqrt(1 - ((0.22 - t) / 0.22) ** 2) : 1 - ((t - 0.22) / 0.78) ** 1.4 * 0.78);
      if (Math.abs(v) < w) {
        if (N >= 64 && ((u - 0.5) ** 2 + (Math.abs(v) - 0.1) ** 2) < 0.0009) return [18, 18, 22];
        if ((u - 0.4) ** 2 / 0.012 + v ** 2 / 0.011 < 1) return [224, 52, 36]; // tancho spot
        const shade = 0.88 + 0.12 * (1 - Math.abs(v) / w);
        return [246 * shade, 242 * shade, 234 * shade];
      }
    }
    // pectoral fins
    const fu = u - 0.28, fv = Math.abs(v) - 0.2;
    if (fu < 0 && fu > -0.2 && fv > 0 && fv < -fu * 0.75) return [235, 230, 222];
    // forked tail
    if (u <= -0.36 && u > -0.72) {
      const k = (-0.36 - u) / 0.36, spread = 0.05 + k * 0.3, notch = k > 0.55 ? (k - 0.55) * 0.4 : 0;
      if (Math.abs(v) < spread && Math.abs(v) > notch) return [238, 232, 224];
    }
    return null;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const X = x + (sx + 0.5) / SS - C, Y = y + (sy + 0.5) / SS - C, d = Math.hypot(X, Y);
      if (d > R) continue;
      let col;
      const k = koi(X / R, Y / R);
      if (k) col = k;
      else if (d > R - Math.max(1, N * 0.05)) col = [120, 200, 190];
      else { const t = d / R; col = [10 + 22 * (1 - t), 52 + 44 * (1 - t), 64 + 34 * (1 - t)]; const rr = Math.hypot(X + R * 0.35, Y - R * 0.3) / R; if (N >= 32 && Math.abs(Math.sin(rr * 14)) > 0.96 && rr < 1.1) col = [70, 150, 160]; }
      r += col[0]; g += col[1]; b += col[2]; a += 1;
    }
    const n = SS * SS, o = (y * N + x) * 4;
    if (a) { px[o] = r / a; px[o + 1] = g / a; px[o + 2] = b / a; }
    px[o + 3] = (a / n) * 255;
  }
  return px;
}

function png(N) {
  const px = draw(N), raw = Buffer.alloc(N * (N * 4 + 1));
  for (let y = 0; y < N; y++) {
    raw[y * (N * 4 + 1)] = 0;
    for (let x = 0; x < N * 4; x++) raw[y * (N * 4 + 1) + 1 + x] = Math.round(px[y * N * 4 + x]);
  }
  const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcT[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(N, 0); ihdr.writeUInt32BE(N, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// nativeImage with 1x / 2x representations
function nativeIcon(nativeImage, size) {
  const img = nativeImage.createFromBuffer(png(size), { scaleFactor: 1 });
  img.addRepresentation({ scaleFactor: 2, dataURL: 'data:image/png;base64,' + png(size * 2).toString('base64') });
  return img;
}

module.exports = { png, nativeIcon };

if (require.main === module) {
  const path = require('path'), fs = require('fs');
  const out = path.join(__dirname, '..', 'assets', 'icon.png');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, png(256));
  console.log('wrote', out);
}
