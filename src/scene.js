import { Layer, hex, mix, bayer, shade } from './fb.js';
import { GROUND } from './hero.js';

export const W = 320, H = 180;

const SKY = ['#1d1b3f', '#2c2a5e', '#4b3a7d', '#7a4a8f', '#b75f8a', '#e67f74', '#ffb27a', '#ffd89a'].map(hex);
const SUN = { x: 252, y: 122, r: 30 };

// Ordered-dither gradient between a list of colors: t in 0..1.
function ditherRamp(ramp, t, x, y) {
  const f = Math.max(0, Math.min(0.9999, t)) * (ramp.length - 1);
  const i = Math.floor(f);
  return f - i > bayer(x, y) ? ramp[Math.min(i + 1, ramp.length - 1)] : ramp[i];
}

function ridge(x, base, amps) {
  let y = base;
  for (const [a, f, p] of amps) y += a * Math.sin(x * f + p);
  return y;
}

export class Scene {
  constructor(rng) {
    this.rng = rng;
    this.bg = new Layer(W, H);
    this.paintStatic();
    this.stars = [];
    for (let i = 0; i < 70; i++)
      this.stars.push({ x: (rng() * W) | 0, y: (rng() * 60) | 0, p: rng() * 6.28, b: rng() });
    this.clouds = [];
    for (let i = 0; i < 6; i++) this.clouds.push(this.makeCloud(rng() * W, 14 + rng() * 52, 0.6 + rng() * 0.6));
    this.mill = { x: 58, y: 96, a: 0 };
    this.grass = [];
    for (let x = 0; x < W; x += 2) {
      if (rng() < 0.55) this.grass.push({ x: x + ((rng() * 2) | 0), h: 2 + ((rng() * 4) | 0), p: rng() * 6.28, front: rng() < 0.35 });
    }
    const fc = ['#ff6b81', '#ffe066', '#c3a6ff', '#ffffff'].map(hex);
    this.flowers = [];
    for (let i = 0; i < 22; i++)
      this.flowers.push({ x: (rng() * W) | 0, h: 4 + ((rng() * 4) | 0), c: fc[(rng() * fc.length) | 0], p: rng() * 6.28, front: rng() < 0.4 });
  }

  makeCloud(x, y, scale) {
    const rng = this.rng;
    const w = Math.round(30 + 40 * scale), h = Math.round(10 + 8 * scale);
    const L = new Layer(w, h + 2);
    const blobs = [];
    for (let i = 0; i < 6; i++) blobs.push([4 + rng() * (w - 8), h - 2 - rng() * h * 0.5, 3 + rng() * h * 0.55]);
    const top = hex('#ffd2c2'), mid = hex('#e59aa8'), low = hex('#9c6a9a');
    for (let py = 0; py < h; py++)
      for (let px = 0; px < w; px++) {
        let inside = false;
        for (const [bx, by, br] of blobs) if ((px - bx) ** 2 + (py - by) ** 2 * 1.6 < br * br) inside = true;
        if (!inside || py > h - 2) continue;
        const t = py / h;
        L.set(px, py, t < 0.35 ? top : t < 0.7 ? (t - 0.35 > bayer(px, py) * 0.35 ? mid : top) : (t - 0.7 > bayer(px, py) * 0.3 ? low : mid));
      }
    return { L, x, y, speed: 3 + 5 * scale };
  }

  paintStatic() {
    const L = this.bg;
    // sky: dithered vertical gradient
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) L.set(x, y, ditherRamp(SKY, y / 140, x, y));
    // sun with halo and retro bands
    const halo = hex('#ffcf8a'), sunA = hex('#fff2b8'), sunB = hex('#ffd36e'), sunC = hex('#ff9e5e');
    for (let y = SUN.y - SUN.r - 18; y < SUN.y + SUN.r; y++)
      for (let x = SUN.x - SUN.r - 18; x < SUN.x + SUN.r + 18; x++) {
        const d = Math.hypot(x + 0.5 - SUN.x, y + 0.5 - SUN.y);
        if (d < SUN.r) {
          const band = y > SUN.y + 4 && (y - SUN.y) % 6 < Math.min(3, 1 + (y - SUN.y) / 10);
          if (band) continue;
          const t = (y - (SUN.y - SUN.r)) / (2 * SUN.r);
          L.set(x, y, ditherRamp([sunA, sunB, sunC], t, x, y));
        } else if (d < SUN.r + 18) {
          L.dset(x, y, halo, 0.42 * (1 - (d - SUN.r) / 18));
        }
      }
    // mountain layers (far -> near), each with a 1 px rim light on the sun side
    const layers = [
      { base: 108, amps: [[9, 0.021, 1], [4, 0.067, 2], [2, 0.17, 0]], c: '#6b4a86', rim: '#c98aa0' },
      { base: 122, amps: [[7, 0.032, 4], [3, 0.09, 1], [1.5, 0.23, 3]], c: '#4a3a6e', rim: '#a8708e' },
      { base: 134, amps: [[5, 0.045, 2], [2.5, 0.12, 5]], c: '#33305a', rim: '#7d5a80' },
    ];
    for (const m of layers) {
      const col = hex(m.c), rim = hex(m.rim);
      for (let x = 0; x < W; x++) {
        const top = Math.round(ridge(x, m.base, m.amps));
        const next = Math.round(ridge(x + 1, m.base, m.amps));
        for (let y = top; y < GROUND; y++) L.set(x, y, col);
        if (next >= top || x > SUN.x - 40) L.set(x, top, rim);
        // haze: dither the color of the layer above toward the sky near the base
      }
    }
    // pine tree line
    const pine = hex('#232546'), pineH = hex('#3b3a63');
    for (let i = 0; i < 26; i++) {
      const tx = 6 + i * 12.4 + Math.sin(i * 3.1) * 4;
      const th = 10 + ((i * 7) % 6);
      const by = 147;
      for (let k = 0; k < th; k++) {
        const hw = Math.floor((k / th) * 4) + (k % 3 === 0 ? 0 : 1) - (k < 2 ? 1 : 0);
        for (let dx = -hw; dx <= hw; dx++) L.set(Math.round(tx + dx), by - th + k, dx === hw && k % 3 ? pineH : pine);
      }
      L.rect(Math.round(tx), by, 1, 3, pine);
    }
    // windmill tower (blades are animated)
    const tw = hex('#e8d2c0'), twS = hex('#a98aa0'), roof = hex('#a84a5a');
    const mx = 58, my = 96;
    for (let y = my; y < 132; y++) {
      const hw = 3 + Math.floor((y - my) / 9);
      for (let dx = -hw; dx <= hw; dx++) L.set(mx + dx, y, dx < -hw + 2 ? twS : tw);
    }
    for (let k = 0; k < 5; k++) L.rect(mx - 4 + k, my - 4 + k, 9 - k * 2, 1, roof);
    L.rect(mx - 1, my + 14, 2, 4, hex('#3b2a44'));
    L.rect(mx + 2, my + 6, 2, 2, hex('#ffe08a'));

    // ground: grass band + dithered soil with pebbles
    const g = ['#5fae4a', '#4a9142', '#3b763b', '#2e5a36'].map(hex);
    const soil = ['#6b4532', '#553828', '#3f2a26', '#2a1c22'].map(hex);
    const peb = hex('#8a6a58');
    for (let y = GROUND; y < H; y++)
      for (let x = 0; x < W; x++) {
        const d = y - GROUND;
        if (d < 5) L.set(x, y, ditherRamp(g, d / 5 + ((x * 7) % 5 === 0 ? 0.15 : 0), x, y));
        else L.set(x, y, ditherRamp(soil, (d - 5) / 26, x, y));
      }
    for (let i = 0; i < 40; i++) {
      const px = (i * 53) % W, py = GROUND + 8 + ((i * 29) % 20);
      L.set(px, py, peb); L.set(px + 1, py, shade(peb, 0.7));
    }
    for (let x = 0; x < W; x++) if ((x * 13) % 7 < 3) L.set(x, GROUND - 1, g[0]);
  }

  update(dt, wind, time) {
    for (const c of this.clouds) {
      c.x += (c.speed + wind * 0.12) * dt;
      if (c.x > W + 4) c.x = -c.L.w - 4;
      if (c.x < -c.L.w - 8) c.x = W;
    }
    this.mill.a += dt * (0.4 + Math.abs(wind) * 0.03) * (wind < -5 ? -1 : 1);
    this.time = time;
  }

  drawBack(fb, time) {
    fb.copyFrom(this.bg);
    const starC = hex('#fff6d6'), starD = hex('#9d8fc9');
    for (const s of this.stars) {
      const tw = Math.sin(time * (1.5 + s.b * 2) + s.p);
      if (tw > 0.2) fb.set(s.x, s.y, tw > 0.85 && s.b > 0.7 ? starC : starD);
      if (tw > 0.97 && s.b > 0.85) { fb.set(s.x + 1, s.y, starD); fb.set(s.x - 1, s.y, starD); fb.set(s.x, s.y - 1, starD); fb.set(s.x, s.y + 1, starD); }
    }
    for (const c of this.clouds) fb.blit(c.L, c.x, c.y);
    // windmill blades
    const { x, y, a } = this.mill;
    const blade = hex('#f6e6d8'), bladeS = hex('#b8a0b8');
    for (let k = 0; k < 4; k++) {
      const ang = a + (k * Math.PI) / 2;
      const ex = x + Math.cos(ang) * 15, ey = y + 2 + Math.sin(ang) * 15;
      fb.line(x, y + 2, ex, ey, bladeS);
      const px = Math.cos(ang + 0.18), py = Math.sin(ang + 0.18);
      fb.line(x + px * 5, y + 2 + py * 5, x + px * 15, y + 2 + py * 15, blade);
    }
    fb.rect(x - 1, y + 1, 2, 2, hex('#7a4a5a'));
  }

  // Grass blades and flowers bend with the wind; front ones are drawn after the actors.
  drawGrass(fb, wind, time, front) {
    const g1 = hex('#79c75a'), g2 = hex('#4a9142'), g3 = hex('#2e5a36');
    const lean = Math.max(-1, Math.min(1, wind / 115));
    for (const b of this.grass) {
      if (b.front !== front) continue;
      const sway = lean * 2.2 + Math.sin(time * 3 + b.x * 0.21 + b.p) * (0.5 + Math.abs(lean));
      const by = GROUND + (front ? 2 : 0);
      for (let k = 0; k < b.h; k++) {
        const t = (k + 1) / b.h;
        fb.set(Math.round(b.x + sway * t * t), by - k - 1, k === b.h - 1 ? g1 : k < 1 ? g3 : g2);
      }
    }
    for (const f of this.flowers) {
      if (f.front !== front) continue;
      const sway = lean * 2.5 + Math.sin(time * 2.4 + f.p) * 0.7;
      const by = GROUND + (front ? 2 : 0);
      for (let k = 0; k < f.h; k++) fb.set(Math.round(f.x + (sway * k) / f.h), by - k - 1, g2);
      const hx = Math.round(f.x + sway), hy = by - f.h - 1;
      fb.set(hx, hy, f.c); fb.set(hx - 1, hy, f.c); fb.set(hx + 1, hy, f.c); fb.set(hx, hy - 1, f.c); fb.set(hx, hy + 1, f.c);
      fb.set(hx, hy, hex('#ffe9a8'));
    }
  }

  // Wind streaks: short dithered lines that travel with the air.
  drawStreaks(fb, streaks) {
    const c = hex('#fff1e0');
    for (const s of streaks) {
      const a = Math.min(1, s.life * 2) * 0.55;
      for (let k = 0; k < s.len; k++) fb.dset(Math.round(s.x - Math.sign(s.vx) * k), Math.round(s.y + Math.sin(s.x * 0.08) * 1.2), c, a * (1 - k / s.len));
    }
  }
}

// Small particle system: dust, leaves, streaks.
export class Particles {
  constructor(rng) { this.rng = rng; this.list = []; this.streaks = []; }
  dust(x, y, n, dir = 0) {
    const r = this.rng;
    for (let i = 0; i < n; i++)
      this.list.push({ kind: 'dust', x: x + (r() - 0.5) * 6, y: y - r() * 2, vx: (r() - 0.5) * 30 - dir * 20, vy: -10 - r() * 20, life: 0.35 + r() * 0.3 });
  }
  leaf(wind) {
    const r = this.rng;
    const cols = ['#e8b04a', '#d3574a', '#79c75a', '#c6823a'];
    this.list.push({ kind: 'leaf', x: wind > 0 ? -4 : W + 4, y: 40 + r() * 100, vx: wind * (0.8 + r() * 0.4), vy: 0, life: 6, p: r() * 6.28, c: hex(cols[(r() * cols.length) | 0]) });
  }
  streak(wind) {
    const r = this.rng;
    this.streaks.push({ x: wind > 0 ? -10 : W + 10, y: 20 + r() * 125, vx: wind * (1.6 + r()), len: 6 + ((r() * 10) | 0), life: 1.2 });
  }
  update(dt, wind, time) {
    for (const p of this.list) {
      p.life -= dt;
      if (p.kind === 'dust') { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 40 * dt; p.vx *= 0.92; }
      else { p.vx += (wind - p.vx) * dt * 1.5; p.x += p.vx * dt; p.y += (Math.sin(time * 4 + p.p) * 18 + 10) * dt; }
    }
    this.list = this.list.filter((p) => p.life > 0 && p.x > -10 && p.x < W + 10 && p.y < GROUND + 2);
    for (const s of this.streaks) { s.x += s.vx * dt; s.life -= dt; }
    this.streaks = this.streaks.filter((s) => s.life > 0 && s.x > -20 && s.x < W + 20);
  }
  draw(fb) {
    const d1 = hex('#e9d6b8'), d2 = hex('#b89a80');
    for (const p of this.list) {
      if (p.kind === 'dust') fb.dset(Math.round(p.x), Math.round(p.y), p.life > 0.25 ? d1 : d2, Math.min(1, p.life * 2.5));
      else {
        const x = Math.round(p.x), y = Math.round(p.y);
        fb.set(x, y, p.c);
        fb.set(x + (Math.sin(p.p + p.x * 0.2) > 0 ? 1 : -1), y, shade(p.c, 0.7));
      }
    }
  }
}

export { mix };
