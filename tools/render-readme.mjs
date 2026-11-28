// Generates every image in docs/images with the same renderer the game uses.
//   node tools/render-readme.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { World, W, H } from '../src/world.js';
import { Layer, hex, outline } from '../src/fb.js';
import { drawCape, drawVerletDebug, capeRibbon, DBG } from '../src/render.js';
import { quiltTexture, towelTexture, sockTexture, uvTexture } from '../src/textures.js';
import { encodePNG, upscale, crop } from './png.mjs';

const OUT = new URL('../docs/images/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const BG = hex('#1d1b3f');
const GAP = hex('#120e1f');

function save(name, frames, w, h, k, delay = 33) {
  frames = Array.isArray(frames) ? frames : [frames];
  const big = frames.map((f) => upscale(f, w, h, k));
  const buf = encodePNG(big, w * k, h * k, delay);
  writeFileSync(OUT + name, buf);
  console.log(`${name.padEnd(24)} ${w * k}x${h * k}  ${frames.length} frame(s)  ${(buf.length / 1024).toFixed(0)} KB`);
}

// Put panels (same size) side by side with a 1 px gap.
function row(panels, w, h) {
  const n = panels.length, RW = n * w + (n - 1);
  const out = new Uint32Array(RW * h).fill(GAP);
  panels.forEach((p, i) => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * RW + i * (w + 1) + x] = p[y * w + x];
  });
  return [out, RW];
}

function script(t) {
  return {
    right: t > 0.3 && t < 3.4,
    left: t > 3.9 && t < 6.2,
    windR: t > 6.4,
    jump: Math.abs(t - 1.0) < 0.004,
  };
}
function runTo(w, seconds, input = {}, scriptFn = null, onTick = null) {
  const n = Math.round(seconds * 120);
  for (let i = 0; i < n; i++) {
    const t = w.time;
    if (scriptFn) Object.assign(input, scriptFn(t));
    w.tick(input);
    if (onTick) onTick(i);
  }
}
const fb = new Layer(W, H);

// 1. Hero animation: the whole scene, scripted run through the laundry + gust.
{
  const w = new World(11);
  const frames = [];
  runTo(w, 8.6, {}, script, (i) => {
    if (i % 4 === 0 && i >= 120 * 0.2) { w.render(fb); frames.push(fb.d.slice()); }
  });
  save('hero.png', frames, W, H, 2, 33);
}

// 2. Debug overlay animation (cropped around the line).
{
  const w = new World(11);
  const frames = [];
  const cx = 100, cy = 70, cw = 160, ch = 84;
  runTo(w, 8.6, {}, script, (i) => {
    if (i % 4 === 0 && i >= 120 * 1.2) {
      w.render(fb, { debug: true });
      frames.push(crop(fb.d, W, cx, cy, cw, ch));
    }
  });
  save('debug.png', frames, cw, ch, 3, 33);
}

// 3. Cape pipeline: points -> ribbon -> flat fill -> shading -> outline + sprite.
{
  const w = new World(5);
  const h = w.hero;
  h.x = 130;
  runTo(w, 0.95, { left: true });
  const cw = 56, ch = 54, cx = Math.round(h.x) - 18, cy = Math.round(h.feet) - 50;
  const panel = (draw) => {
    const L = new Layer(W, H);
    L.clear(BG);
    draw(L);
    return crop(L.d, W, cx, cy, cw, ch);
  };
  const v = w.cape.v;
  const ghost = (L) => { // faint hero silhouette for orientation
    h.drawSprite('none');
    const [ox, oy] = h.spriteOrigin();
    const s = new Layer(W, H); s.blit(h.sprite, ox, oy, h.facing < 0);
    for (let i = 0; i < s.d.length; i++) if (s.d[i] && L.d[i] === BG) L.d[i] = hex('#2e2a55');
  };
  const p1 = panel((L) => { ghost(L); drawVerletDebug(L, v); });
  const p2 = panel((L) => {
    ghost(L);
    const rb = capeRibbon(v);
    for (let i = 0; i + 1 < rb.L.length; i++) {
      L.line(rb.L[i][0], rb.L[i][1], rb.L[i + 1][0], rb.L[i + 1][1], DBG.link);
      L.line(rb.R[i][0], rb.R[i][1], rb.R[i + 1][0], rb.R[i + 1][1], DBG.min);
      L.line(rb.L[i][0], rb.L[i][1], rb.R[i][0], rb.R[i][1], hex('#5f574f'));
    }
    for (const [x, y] of rb.P) L.set(x, y, DBG.point);
  });
  const capeOnly = (mode, ol) => panel((L) => {
    ghost(L);
    const C = new Layer(W, H); drawCape(C, v, mode); outline(C, ol); L.blit(C, 0, 0);
  });
  const p3 = capeOnly('flat', 'none');
  const p4 = capeOnly('shaded', 'none');
  w.render(fb);
  const p5 = crop(fb.d, W, cx, cy, cw, ch);
  const [img, rw] = row([p1, p2, p3, p4, p5], cw, ch);
  save('cape-pipeline.png', img, rw, ch, 4);
}

// 4. Quilt pipeline: grid -> UV checker -> nearest texels -> fold shading + outline.
{
  const w = new World(9);
  runTo(w, 2.2, { windR: true });
  const cx = 130, cy = 82, cw = 100, ch = 52;
  const shot = (stage) => { w.render(fb, stage); return crop(fb.d, W, cx, cy, cw, ch); };
  const p1 = (() => {
    const L = new Layer(W, H); L.clear(BG); drawVerletDebug(L, w.laundry.v); return crop(L.d, W, cx, cy, cw, ch);
  })();
  const base = { bg: false, hero: false, cape: false };
  const p2 = shot({ ...base, uv: true, shading: false, outline: 'none' });
  const p3 = shot({ ...base, shading: false, outline: 'none' });
  const p4 = shot({ hero: false, cape: false });
  const [a] = row([p1, p2], cw, ch);
  const [b, rw] = row([p3, p4], cw, ch);
  const out = new Uint32Array(rw * (ch * 2 + 1)).fill(GAP);
  out.set(a, 0); out.set(b, rw * (ch + 1));
  save('quilt-pipeline.png', out, rw, ch * 2 + 1, 3);
}

// 5. Texture sheet: the only "art" the cloth needs.
{
  const ts = [quiltTexture(), towelTexture(), sockTexture(), uvTexture(24, 24)];
  const pad = 3, hgt = 24 + pad * 2;
  const wid = ts.reduce((s, t) => s + t.w + pad, pad);
  const out = new Uint32Array(wid * hgt).fill(BG);
  let x0 = pad;
  for (const t of ts) {
    for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) {
      const c = t.d[y * t.w + x];
      out[(pad + y) * wid + x0 + x] = c || (((x + y) & 1) ? hex('#2a2650') : hex('#24204a'));
    }
    x0 += t.w + pad;
  }
  save('textures.png', out, wid, hgt, 8);
}

// 6. Outline modes: none / black / selective outline.
{
  const w = new World(5);
  w.hero.x = 130;
  runTo(w, 0.95, { left: true });
  const h = w.hero, cw = 56, ch = 54, cx = Math.round(h.x) - 18, cy = Math.round(h.feet) - 50;
  const ps = ['none', 'black', 'selout'].map((m) => { w.render(fb, { outline: m }); return crop(fb.d, W, cx, cy, cw, ch); });
  const [img, rw] = row(ps, cw, ch);
  save('outline-modes.png', img, rw, ch, 4);
}

// 7. Rigid (baked) cape vs simulated cape, same input.
{
  const a = new World(21), b = new World(21);
  b.settings.rigid = true;
  const frames = [];
  const cw = 70, ch = 60;
  const inputA = {}, inputB = {};
  const s = (t) => ({ right: t > 0.2 && t < 1.6, left: t > 2.0 && t < 3.3, jump: Math.abs(t - 0.9) < 0.004 || Math.abs(t - 2.6) < 0.004, windR: t > 3.6 });
  for (let i = 0; i < 120 * 4.6; i++) {
    Object.assign(inputA, s(a.time)); Object.assign(inputB, s(b.time));
    a.tick(inputA); b.tick(inputB);
    if (i % 4 === 0) {
      const grab = (w) => {
        w.render(fb, { cloth: false });
        const cx = Math.max(0, Math.min(W - cw, Math.round(w.hero.x) - cw / 2));
        return crop(fb.d, W, cx, 150 - ch + 4, cw, ch);
      };
      const [img] = row([grab(b), grab(a)], cw, ch);
      frames.push(img);
    }
  }
  save('rigid-vs-verlet.png', frames, cw * 2 + 1, ch, 3, 33);
}

// 8. Soft push: walking through the quilt, with the player box shown.
{
  const w = new World(13);
  const frames = [];
  const cx = 120, cy = 86, cw = 120, ch = 68;
  runTo(w, 0.6, {}, () => ({}));
  w.hero.x = 120;
  runTo(w, 2.4, {}, (t) => ({ right: true }), (i) => {
    if (i % 3 === 0) {
      w.render(fb);
      w.renderDebug(fb, { links: false, minLinks: false, points: false, limits: false });
      frames.push(crop(fb.d, W, cx, cy, cw, ch));
    }
  });
  save('soft-push.png', frames, cw, ch, 3, 25);
}

console.log('done ->', OUT);
