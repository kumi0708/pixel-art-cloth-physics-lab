// Software framebuffer helpers.
// Colors are packed as 0xAABBGGRR so a Uint32Array can be handed straight to ImageData
// (little-endian RGBA) in the browser, or written to PNG in Node.

export function rgb(r, g, b, a = 255) {
  return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
}
export function hex(s) {
  const n = parseInt(s.slice(1), 16);
  return rgb((n >> 16) & 255, (n >> 8) & 255, n & 255);
}
export const R = (c) => c & 255;
export const G = (c) => (c >>> 8) & 255;
export const B = (c) => (c >>> 16) & 255;

export function mix(a, b, t) {
  return rgb(
    Math.round(R(a) + (R(b) - R(a)) * t),
    Math.round(G(a) + (G(b) - G(a)) * t),
    Math.round(B(a) + (B(b) - B(a)) * t)
  );
}

// Darken with a slight hue shift toward purple: shadows in pixel art look better
// when they are cooler, not just darker.
export function shade(c, k) {
  const r = R(c) * k, g = G(c) * k * 0.96, b = Math.min(255, B(c) * k + (1 - k) * 38);
  return rgb(Math.round(r), Math.round(g), Math.round(b));
}

// 4x4 ordered (Bayer) dithering matrix.
export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bayer = (x, y) => (BAYER4[((y & 3) << 2) | (x & 3)] + 0.5) / 16;

export const OUTLINE = hex('#140c1c');

export class Layer {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.d = new Uint32Array(w * h);
  }
  clear(c = 0) { this.d.fill(c); }
  set(x, y, c) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    this.d[(y | 0) * this.w + (x | 0)] = c;
  }
  get(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return 0;
    return this.d[(y | 0) * this.w + (x | 0)];
  }
  // Ordered-dither "alpha": draw only where the Bayer threshold is below a.
  dset(x, y, c, a) {
    if (a > bayer(x, y)) this.set(x, y, c);
  }
  rect(x, y, w, h, c) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.set(i, j, c);
  }
  line(x0, y0, x1, y1, c) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let e = dx + dy;
    for (;;) {
      this.set(x0, y0, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e;
      if (e2 >= dy) { e += dy; x0 += sx; }
      if (e2 <= dx) { e += dx; y0 += sy; }
    }
  }
  // Line stamped with an s x s square: chunky limbs for sprites.
  thick(x0, y0, x1, y1, s, c) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    const o = Math.floor(s / 2);
    for (let k = 0; k <= n; k++) {
      const x = Math.round(x0 + ((x1 - x0) * k) / n) - o;
      const y = Math.round(y0 + ((y1 - y0) * k) / n) - o;
      this.rect(x, y, s, s, c);
    }
  }
  disc(cx, cy, r, c) {
    for (let y = Math.floor(cy - r); y <= cy + r; y++)
      for (let x = Math.floor(cx - r); x <= cx + r; x++)
        if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) this.set(x, y, c);
  }
  // Copy non-transparent pixels of src onto this layer.
  blit(src, ox, oy, flip = false) {
    ox = Math.round(ox); oy = Math.round(oy);
    for (let y = 0; y < src.h; y++) {
      const ty = oy + y;
      if (ty < 0 || ty >= this.h) continue;
      for (let x = 0; x < src.w; x++) {
        const c = src.d[y * src.w + (flip ? src.w - 1 - x : x)];
        if (!c) continue;
        const tx = ox + x;
        if (tx < 0 || tx >= this.w) continue;
        this.d[ty * this.w + tx] = c;
      }
    }
  }
  copyFrom(src) { this.d.set(src.d); }
}

// 1 px outline: every empty pixel 4-adjacent to a filled one gets an outline color.
// mode 'black' = flat dark outline, 'selout' = selective outline (a dark version of
// the neighbouring color), 'none' = skip.
export function outline(layer, mode = 'selout') {
  if (mode === 'none') return;
  const { w, h, d } = layer;
  const out = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (d[i]) continue;
      let n = 0;
      if (x > 0 && d[i - 1]) n = d[i - 1];
      else if (x < w - 1 && d[i + 1]) n = d[i + 1];
      else if (y > 0 && d[i - w]) n = d[i - w];
      else if (y < h - 1 && d[i + w]) n = d[i + w];
      if (n) out.push(i, mode === 'black' ? OUTLINE : mix(n, OUTLINE, 0.72));
    }
  }
  for (let k = 0; k < out.length; k += 2) d[out[k]] = out[k + 1];
}

// Inverse bilinear interpolation (after Inigo Quilez).
// Quad corners: a=(0,0) b=(1,0) c=(1,1) d=(0,1). Returns [u,v] or null if outside.
const cross = (ax, ay, bx, by) => ax * by - ay * bx;
export function invBilinear(px, py, ax, ay, bx, by, cx, cy, dx, dy) {
  const ex = bx - ax, ey = by - ay;
  const fx = dx - ax, fy = dy - ay;
  const gx = ax - bx + cx - dx, gy = ay - by + cy - dy;
  const hx = px - ax, hy = py - ay;
  const k2 = cross(gx, gy, fx, fy);
  const k1 = cross(ex, ey, fx, fy) + cross(hx, hy, gx, gy);
  const k0 = cross(hx, hy, ex, ey);
  const solveU = (v) => {
    const denx = ex + gx * v, deny = ey + gy * v;
    return Math.abs(denx) > Math.abs(deny) ? (hx - fx * v) / denx : (hy - fy * v) / deny;
  };
  const E = 1e-4;
  const ok = (u, v) => u >= -E && u <= 1 + E && v >= -E && v <= 1 + E;
  if (Math.abs(k2) < 1e-7) {
    if (Math.abs(k1) < 1e-9) return null;
    const v = -k0 / k1, u = solveU(v);
    return ok(u, v) ? [u, v] : null;
  }
  let w = k1 * k1 - 4 * k0 * k2;
  if (w < 0) return null;
  w = Math.sqrt(w);
  const ik2 = 0.5 / k2;
  let v = (-k1 - w) * ik2, u = solveU(v);
  if (ok(u, v)) return [u, v];
  v = (-k1 + w) * ik2; u = solveU(v);
  return ok(u, v) ? [u, v] : null;
}

// Rasterize a quad: call fn(x, y, u, v) for every pixel whose center lies inside.
export function rasterQuad(layer, q, fn) {
  const [ax, ay, bx, by, cx, cy, dx, dy] = q;
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx, dx)));
  const x1 = Math.min(layer.w - 1, Math.ceil(Math.max(ax, bx, cx, dx)));
  const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy, dy)));
  const y1 = Math.min(layer.h - 1, Math.ceil(Math.max(ay, by, cy, dy)));
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const uv = invBilinear(x + 0.5, y + 0.5, ax, ay, bx, by, cx, cy, dx, dy);
      if (uv) fn(x, y, uv[0], uv[1]);
    }
}

// Deterministic RNG (mulberry32) so Node renders and tests are reproducible.
export function makeRng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
