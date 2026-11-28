// Minimal PNG / APNG encoder (no dependencies). Uses an indexed palette when the
// image has <= 256 colors, which pixel art almost always does.
import { deflateSync } from 'node:zlib';

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };

// Nearest-neighbour upscale of a Uint32Array image.
export function upscale(d, w, h, k) {
  const out = new Uint32Array(w * k * h * k);
  for (let y = 0; y < h * k; y++) {
    const sy = ((y / k) | 0) * w, oy = y * w * k;
    for (let x = 0; x < w * k; x++) out[oy + x] = d[sy + ((x / k) | 0)];
  }
  return out;
}

export function crop(d, w, x0, y0, cw, ch) {
  const out = new Uint32Array(cw * ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) out[y * cw + x] = d[(y0 + y) * w + x0 + x];
  return out;
}

function buildPalette(frames) {
  const map = new Map();
  for (const f of frames)
    for (let i = 0; i < f.length; i++) {
      const c = f[i] | 0xff000000;
      if (!map.has(c)) { map.set(c, map.size); if (map.size > 256) return null; }
    }
  return map;
}

function raw(f, w, h, pal) {
  const bpp = pal ? 1 : 4;
  const out = Buffer.alloc((w * bpp + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (w * bpp + 1);
    out[o] = 0;
    for (let x = 0; x < w; x++) {
      const c = f[y * w + x] | 0xff000000;
      if (pal) out[o + 1 + x] = pal.get(c);
      else {
        const p = o + 1 + x * 4;
        out[p] = c & 255; out[p + 1] = (c >>> 8) & 255; out[p + 2] = (c >>> 16) & 255; out[p + 3] = 255;
      }
    }
  }
  return deflateSync(out, { level: 9 });
}

// frames: Uint32Array[] (0xAABBGGRR). delayMs per frame. One frame = plain PNG.
export function encodePNG(frames, w, h, delayMs = 33) {
  if (!Array.isArray(frames)) frames = [frames];
  const pal = buildPalette(frames);
  const parts = [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])];
  parts.push(chunk('IHDR', Buffer.concat([u32(w), u32(h), Buffer.from([8, pal ? 3 : 6, 0, 0, 0])])));
  if (pal) {
    const p = Buffer.alloc(pal.size * 3);
    for (const [c, i] of pal) { p[i * 3] = c & 255; p[i * 3 + 1] = (c >>> 8) & 255; p[i * 3 + 2] = (c >>> 16) & 255; }
    parts.push(chunk('PLTE', p));
  }
  const anim = frames.length > 1;
  if (anim) parts.push(chunk('acTL', Buffer.concat([u32(frames.length), u32(0)])));
  let seq = 0;
  frames.forEach((f, i) => {
    if (anim)
      parts.push(chunk('fcTL', Buffer.concat([u32(seq++), u32(w), u32(h), u32(0), u32(0), u16(Math.round(delayMs)), u16(1000), Buffer.from([0, 0])])));
    const data = raw(f, w, h, pal);
    if (i === 0) parts.push(chunk('IDAT', data));
    else parts.push(chunk('fdAT', Buffer.concat([u32(seq++), data])));
  });
  parts.push(chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}
