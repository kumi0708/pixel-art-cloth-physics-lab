import { hex, rasterQuad, shade } from './fb.js';
import { CAPE_N } from './cape.js';
import { CELL } from './laundry.js';

// Pixel snap: every simulated point lands on a whole pixel before drawing.
export const snap = (v) => Math.floor(v + 0.5);

// Textured cloth grid. Each grid cell is a quad with snapped corners; for every
// pixel inside we find its (u,v) inside the cell with inverse bilinear
// interpolation and copy the NEAREST texel, so the art bends but never blurs.
// shades = [lit, mid, dark] copies of the texture. A cell that is squashed
// sideways (a fold) uses a darker copy.
export function drawClothGrid(L, v, grid, shades, opts = {}) {
  const rows = grid.length, cols = grid[0].length;
  const S = opts.snap === false ? (a) => a : snap;
  for (let j = 0; j + 1 < rows; j++)
    for (let i = 0; i + 1 < cols; i++) {
      const a = grid[j][i], b = grid[j][i + 1], c = grid[j + 1][i + 1], d = grid[j + 1][i];
      const q = [S(v.x[a]), S(v.y[a]), S(v.x[b]), S(v.y[b]), S(v.x[c]), S(v.y[c]), S(v.x[d]), S(v.y[d])];
      let lvl = 0;
      if (opts.shading !== false) {
        const wTop = Math.abs(v.x[b] - v.x[a]), wBot = Math.abs(v.x[c] - v.x[d]);
        const r = (wTop + wBot) / (2 * CELL);
        lvl = r > 0.82 ? 0 : r > 0.55 ? 1 : 2;
      }
      const t = shades[lvl];
      rasterQuad(L, q, (x, y, u, w) => {
        const tx = Math.min(t.w - 1, Math.floor((i + u) * CELL));
        const ty = Math.min(t.h - 1, Math.floor((j + w) * CELL));
        const col = t.d[ty * t.w + tx];
        if (col) L.set(x, y, col);
      });
    }
}

export const CAPE_COL = {
  hi: hex('#e2603a'),
  lit: hex('#af3226'), // Color8(175, 50, 38)
  shade: hex('#641828'), // Color8(100, 24, 40)
  deep: hex('#3e0e26'),
  gold: hex('#ffd26b'),
  goldS: hex('#c98a3a'),
};
const LIGHT = (() => { const l = Math.hypot(1, -0.7); return [1 / l, -0.7 / l]; })();

export const capeHalfWidth = (i) => 1.6 + 4.8 * Math.pow(i / (CAPE_N - 1), 0.7);

// Build the left/right edges of the ribbon around the point chain.
export function capeRibbon(v) {
  const L = [], Rt = [], P = [], N = [];
  for (let i = 0; i < CAPE_N; i++) {
    const a = Math.max(0, i - 1), b = Math.min(CAPE_N - 1, i + 1);
    let tx = v.x[b] - v.x[a], ty = v.y[b] - v.y[a];
    const tl = Math.hypot(tx, ty) || 1;
    tx /= tl; ty /= tl;
    const nx = -ty, ny = tx;
    const px = snap(v.x[i]), py = snap(v.y[i]);
    const h = capeHalfWidth(i);
    P.push([px, py]); N.push([nx, ny]);
    L.push([px + nx * h, py + ny * h]);
    Rt.push([px - nx * h, py - ny * h]);
  }
  return { L, R: Rt, P, N };
}

// Cape ribbon: one quad per segment. Shading:
//  - the half of the ribbon facing away from the light is one shade darker
//  - the edge facing the light gets a highlight rim
//  - segments at a sharp bend get darker (a crease)
//  - the last segment has a gold hem
// mode: 'flat' (one color), 'shaded' (full).
export function drawCape(Lay, v, mode = 'shaded') {
  const rb = capeRibbon(v);
  for (let i = 0; i + 1 < CAPE_N; i++) {
    const a = rb.L[i], b = rb.L[i + 1], c = rb.R[i + 1], d = rb.R[i];
    const nx = (rb.N[i][0] + rb.N[i + 1][0]) / 2, ny = (rb.N[i][1] + rb.N[i + 1][1]) / 2;
    const facing = nx * LIGHT[0] + ny * LIGHT[1]; // >0: the L edge faces the light
    let crease = 0;
    if (i > 0 && i + 1 < CAPE_N - 1) {
      const ax = v.x[i] - v.x[i - 1], ay = v.y[i] - v.y[i - 1];
      const bx = v.x[i + 2] - v.x[i + 1], by = v.y[i + 2] - v.y[i + 1];
      const cos = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by) || 1);
      crease = cos < 0.8 ? 1 : 0;
    }
    rasterQuad(Lay, [a[0], a[1], b[0], b[1], c[0], c[1], d[0], d[1]], (x, y, u, w) => {
      if (mode === 'flat') return Lay.set(x, y, CAPE_COL.lit);
      // w = 0 on the L edge, 1 on the R edge. "away" = distance from the lit edge.
      const away = facing > 0 ? w : 1 - w;
      let tone = away > 0.55 ? 2 : 1; // 1 = lit, 2 = shade
      if (away < 0.18 && Math.abs(facing) > 0.15) tone = 0; // rim highlight
      tone += crease;
      if (i === 0) tone = Math.max(tone, 2);
      if (i === CAPE_N - 2 && u > 0.62) return Lay.set(x, y, tone >= 2 ? CAPE_COL.goldS : CAPE_COL.gold);
      Lay.set(x, y, [CAPE_COL.hi, CAPE_COL.lit, CAPE_COL.shade, CAPE_COL.deep][Math.min(3, tone)]);
    });
  }
}

// Debug overlay: points, exact links, minimum-only links, pins, player box.
export const DBG = {
  link: hex('#29adff'), min: hex('#ff77a8'), point: hex('#ffffff'), pin: hex('#ffec27'),
  box: hex('#00e436'), limit: hex('#ffa300'),
};
export function drawVerletDebug(fb, v, { links = true, minLinks = true, points = true } = {}) {
  if (minLinks)
    for (const L of v.links) if (L.min) fb.line(v.x[L.a], v.y[L.a], v.x[L.b], v.y[L.b], DBG.min);
  if (links)
    for (const L of v.links) if (!L.min) fb.line(v.x[L.a], v.y[L.a], v.x[L.b], v.y[L.b], DBG.link);
  if (points)
    for (let i = 0; i < v.x.length; i++) {
      const x = snap(v.x[i]), y = snap(v.y[i]);
      if (v.inv[i] === 0) fb.rect(x - 1, y - 1, 3, 3, DBG.pin);
      else fb.set(x, y, v.inv[i] < 0.5 ? DBG.limit : DBG.point);
    }
}

export function drawBox(fb, x0, y0, x1, y1, c) {
  fb.line(x0, y0, x1, y0, c); fb.line(x0, y1, x1, y1, c);
  fb.line(x0, y0, x0, y1, c); fb.line(x1, y0, x1, y1, c);
}

export { shade };
