/* Pure Node.js GIF89a encoder with median-cut 255-color palette, 5-5-5 RGB LUT,
   and transparent delta bounding-box compression (disposal method 1). */
'use strict';

function buildPalette(frames, width, height) {
  const nPx = width * height;
  const hist = new Map();
  const fStride = Math.max(1, Math.floor(frames.length / 18));
  const pStride = nPx > 120000 ? 4 : 2;
  for (let fi = 0; fi < frames.length; fi += fStride) {
    const D = frames[fi].rgba;
    for (let i = 0; i < nPx; i += pStride) {
      const o = i * 4;
      const key = ((D[o] >> 3) << 10) | ((D[o + 1] >> 3) << 5) | (D[o + 2] >> 3);
      hist.set(key, (hist.get(key) || 0) + 1);
    }
  }
  const pts = [];
  for (const [k, count] of hist) {
    pts.push({
      r: ((k >> 10) & 31) * 8 + 4,
      g: ((k >> 5) & 31) * 8 + 4,
      b: (k & 31) * 8 + 4,
      count,
    });
  }
  if (!pts.length) pts.push({ r: 0, g: 0, b: 0, count: 1 });

  let boxes = [pts];
  const stats = (box) => {
    let r0 = 255, r1 = 0, g0 = 255, g1 = 0, b0 = 255, b1 = 0, pop = 0;
    for (const p of box) {
      if (p.r < r0) r0 = p.r; if (p.r > r1) r1 = p.r;
      if (p.g < g0) g0 = p.g; if (p.g > g1) g1 = p.g;
      if (p.b < b0) b0 = p.b; if (p.b > b1) b1 = p.b;
      pop += p.count;
    }
    return { r0, r1, g0, g1, b0, b1, span: Math.max(r1 - r0, g1 - g0, b1 - b0), pop };
  };

  while (boxes.length < 254) {
    let bestI = -1, bestScore = 0, bestSt = null;
    for (let i = 0; i < boxes.length; i++) {
      if (boxes[i].length < 2) continue;
      const st = stats(boxes[i]);
      const score = st.span * Math.log2(st.pop + 1);
      if (st.span > 0 && score > bestScore) { bestScore = score; bestI = i; bestSt = st; }
    }
    if (bestI < 0) break;
    const box = boxes.splice(bestI, 1)[0];
    const ch = bestSt.r1 - bestSt.r0 >= bestSt.g1 - bestSt.g0 && bestSt.r1 - bestSt.r0 >= bestSt.b1 - bestSt.b0
      ? 'r' : bestSt.g1 - bestSt.g0 >= bestSt.b1 - bestSt.b0 ? 'g' : 'b';
    box.sort((a, b) => a[ch] - b[ch]);
    let half = bestSt.pop / 2, acc = 0, mid = 1;
    while (mid < box.length - 1 && acc < half) { acc += box[mid - 1].count; mid++; }
    boxes.push(box.slice(0, mid), box.slice(mid));
  }

  const pal = new Uint8Array(256 * 3);
  const used = Math.min(255, boxes.length);
  for (let i = 0; i < used; i++) {
    let rs = 0, gs = 0, bs = 0, w = 0;
    for (const p of boxes[i]) { rs += p.r * p.count; gs += p.g * p.count; bs += p.b * p.count; w += p.count; }
    pal[i * 3] = Math.round(rs / w);
    pal[i * 3 + 1] = Math.round(gs / w);
    pal[i * 3 + 2] = Math.round(bs / w);
  }
  const lut = new Uint8Array(32768);
  for (let k = 0; k < 32768; k++) {
    const r = ((k >> 10) & 31) * 8 + 4, g = ((k >> 5) & 31) * 8 + 4, b = (k & 31) * 8 + 4;
    let best = 0, bd = 1e9;
    for (let i = 0; i < used; i++) {
      const dr = r - pal[i * 3], dg = g - pal[i * 3 + 1], db = b - pal[i * 3 + 2];
      const d = dr * dr * 2 + dg * dg * 4 + db * db;
      if (d < bd) { bd = d; best = i; }
    }
    lut[k] = best;
  }
  return { pal, lut, transparent: 255 };
}

function lzwEncode(indices, minCodeSize) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const out = [];
  let bitBuf = 0, bitCnt = 0;
  let block = [];

  const emitByte = (b) => {
    block.push(b);
    if (block.length === 255) {
      out.push(255, ...block);
      block = [];
    }
  };
  const writeBits = (code, width) => {
    bitBuf |= code << bitCnt;
    bitCnt += width;
    while (bitCnt >= 8) {
      emitByte(bitBuf & 255);
      bitBuf >>= 8;
      bitCnt -= 8;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  let dict = new Map();
  const reset = () => {
    writeBits(clearCode, codeSize);
    dict.clear();
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  reset();
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const c = indices[i];
    const key = (prefix << 8) | c;
    const hit = dict.get(key);
    if (hit !== undefined) {
      prefix = hit;
    } else {
      writeBits(prefix, codeSize);
      if (nextCode < 4096) {
        dict.set(key, nextCode++);
        if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++;
      } else {
        reset();
      }
      prefix = c;
    }
  }
  writeBits(prefix, codeSize);
  writeBits(eoiCode, codeSize);
  if (bitCnt > 0) emitByte(bitBuf & 255);
  if (block.length) out.push(block.length, ...block);
  out.push(0); // block terminator
  return Buffer.from(out);
}

function encodeGif(frames, width, height, opts) {
  if (!frames.length) throw new Error('encodeGif: no frames');
  const { pal, lut, transparent } = buildPalette(frames, width, height);
  const chunks = [];

  // Header
  chunks.push(Buffer.from('GIF89a', 'ascii'));
  // Logical Screen Descriptor (7 bytes): width, height, GCT=1 + 7 bits (256 colors), bg=0, aspect=0
  const lsd = Buffer.alloc(7);
  lsd.writeUInt16LE(width, 0);
  lsd.writeUInt16LE(height, 2);
  lsd[4] = 0xF7;
  lsd[5] = 0;
  lsd[6] = 0;
  chunks.push(lsd);
  chunks.push(Buffer.from(pal));

  // Netscape 2.0 Application Extension (infinite loop)
  const loop = opts && opts.loop != null ? opts.loop : 0;
  chunks.push(Buffer.from([
    0x21, 0xFF, 0x0B,
    0x4E, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2E, 0x30,
    0x03, 0x01, loop & 255, (loop >> 8) & 255, 0x00,
  ]));

  const prev = new Uint8Array(width * height);
  const mapFrame = (rgba) => {
    const out = new Uint8Array(width * height);
    for (let i = 0, n = width * height; i < n; i++) {
      const o = i * 4;
      out[i] = lut[((rgba[o] >> 3) << 10) | ((rgba[o + 1] >> 3) << 5) | (rgba[o + 2] >> 3)];
    }
    return out;
  };

  for (let fi = 0; fi < frames.length; fi++) {
    const fr = frames[fi];
    const mapped = mapFrame(fr.rgba);
    const delayCs = Math.max(2, Math.round(fr.delayCs || 9));
    let x0 = 0, y0 = 0, x1 = width - 1, y1 = height - 1;
    let useTrans = false;

    if (fi > 0) {
      x0 = width; y0 = height; x1 = -1; y1 = -1;
      for (let y = 0; y < height; y++) {
        const row = y * width;
        for (let x = 0; x < width; x++) {
          const i = row + x;
          if (mapped[i] !== prev[i]) {
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        }
      }
      if (x1 < x0) { x0 = 0; y0 = 0; x1 = 0; y1 = 0; }
      useTrans = true;
    }

    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    const sub = new Uint8Array(bw * bh);
    for (let y = 0; y < bh; y++) {
      const srcRow = (y0 + y) * width + x0;
      const dstRow = y * bw;
      for (let x = 0; x < bw; x++) {
        const si = srcRow + x;
        const idx = mapped[si];
        if (useTrans && idx === prev[si]) {
          sub[dstRow + x] = transparent;
        } else {
          sub[dstRow + x] = idx;
          prev[si] = idx;
        }
      }
    }
    if (fi === 0) prev.set(mapped);

    // Graphic Control Extension
    const gce = Buffer.alloc(8);
    gce[0] = 0x21; gce[1] = 0xF9; gce[2] = 0x04;
    gce[3] = 0x04 | (useTrans ? 0x01 : 0x00); // disposal 1 (do not dispose)
    gce.writeUInt16LE(delayCs, 4);
    gce[6] = transparent;
    gce[7] = 0x00;
    chunks.push(gce);

    // Image Descriptor
    const id = Buffer.alloc(10);
    id[0] = 0x2C;
    id.writeUInt16LE(x0, 1);
    id.writeUInt16LE(y0, 3);
    id.writeUInt16LE(bw, 5);
    id.writeUInt16LE(bh, 7);
    id[9] = 0x00;
    chunks.push(id);

    chunks.push(Buffer.from([8])); // LZW min code size
    chunks.push(lzwEncode(sub, 8));
  }

  chunks.push(Buffer.from([0x3B])); // Trailer
  return Buffer.concat(chunks);
}

module.exports = { encodeGif };
