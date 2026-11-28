import { hex, shade } from './fb.js';

// A texture is { w, h, d: Uint32Array }. Pixel 0 = transparent.
function tex(w, h, fn) {
  const d = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[y * w + x] = fn(x, y) || 0;
  return { w, h, d };
}

// Precompute darker copies, so shading is a palette lookup, not blending.
export function withShades(t, ks = [1, 0.8, 0.62]) {
  return ks.map((k) => ({ w: t.w, h: t.h, d: t.d.map((c) => (c ? shade(c, k) : 0)) }));
}

const HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'];

// 24x24 patchwork quilt: 3x3 patches of 8x8, stitched seams, dark binding.
export function quiltTexture() {
  const P = {
    cream: hex('#f3e4c4'), creamD: hex('#e2c99b'), red: hex('#d3574a'),
    teal: hex('#2f8f8a'), tealL: hex('#4fb3a2'), star: hex('#ffe9a8'),
    must: hex('#e8b04a'), mustD: hex('#c6823a'),
    rose: hex('#d9667a'), roseL: hex('#ffc6cf'),
    navy: hex('#2f3f78'), heart: hex('#ff6b81'), heartL: hex('#ffb0bb'),
    bind: hex('#6b2d4a'), stitch: hex('#fff6dc'),
  };
  const layout = [[0, 1, 2], [3, 4, 3], [2, 1, 0]];
  const patch = (k, x, y) => {
    switch (k) {
      case 0: // gingham
        return (x & 2) && (y & 2) ? P.red : (x & 2) || (y & 2) ? P.creamD : P.cream;
      case 1: { // teal with a little star
        const cx = x - 3.5, cy = y - 3.5;
        if ((Math.abs(cx) < 0.6 || Math.abs(cy) < 0.6) && Math.abs(cx) + Math.abs(cy) < 3.2) return P.star;
        return (x + y) % 5 === 0 ? P.tealL : P.teal;
      }
      case 2: // diagonal stripes
        return (x + y) % 4 < 2 ? P.must : P.mustD;
      case 3: // polka dots
        return x % 4 === 1 && y % 4 === 1 ? P.roseL : P.rose;
      case 4: { // center: heart
        const hy = y - 1, hx = x;
        if (hy >= 0 && hy < 6 && hx < 7 && HEART[hy][hx] === '#') return hx === 1 && hy === 1 ? P.heartL : P.heart;
        return P.navy;
      }
    }
  };
  return tex(24, 24, (x, y) => {
    if (x === 0 || y === 0 || x === 23 || y === 23) return P.bind;
    const k = layout[(y / 8) | 0][(x / 8) | 0];
    const lx = x % 8, ly = y % 8;
    const c = patch(k, lx, ly);
    // dashed running stitch along the seams
    if ((lx === 0 || ly === 0) && (x + y) % 2 === 0) return P.stitch;
    if (lx === 7 || ly === 7) return shade(c, 0.85);
    return c;
  });
}

// 12x21 striped towel with a fringe: the fringe uses transparent texels.
export function towelTexture() {
  const w = hex('#e9eef5'), wd = hex('#c9d3e3'), b = hex('#3d6fb6'), bl = hex('#6c9be0');
  return tex(12, 21, (x, y) => {
    if (y >= 19) return x % 2 === 0 ? (y === 20 ? wd : w) : 0;
    if (y === 2 || y === 15) return bl;
    if (y === 3 || y === 4 || y === 16) return b;
    return (x + y) % 3 === 0 ? wd : w;
  });
}

// 6x12 sock: a non-rectangular shape inside a rectangular grid (transparency).
export function sockTexture() {
  const g = hex('#6abe30'), gd = hex('#4a8f25'), s = hex('#f2f2e8'), r = hex('#d95763');
  const shape = [
    'wwww..', 'wwww..', 'gggg..', 'ssss..', 'gggg..', 'gggg..', 'ssss..', 'ggggg.',
    'rggggg', 'rgggggg', '.rrgrr', '..rrr.',
  ];
  return tex(6, 12, (x, y) => {
    const ch = shape[y][x];
    if (!ch || ch === '.') return 0;
    return ch === 'w' ? s : ch === 's' ? s : ch === 'r' ? r : x === 0 ? gd : g;
  });
}

// Debug texture: shows how each 3x3 texel cell maps onto each grid cell.
export function uvTexture(w, h) {
  return tex(w, h, (x, y) => {
    const cx = (x / 3) | 0, cy = (y / 3) | 0;
    const r = Math.round(60 + (195 * x) / w), g = Math.round(60 + (195 * y) / h);
    const k = (cx + cy) & 1 ? 1 : 0.7;
    return ((255 << 24) | (Math.round(200 * k) << 16) | (Math.round(g * k) << 8) | Math.round(r * k)) >>> 0;
  });
}
