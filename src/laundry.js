import { Verlet } from './verlet.js';

export const ROPE_N = 31;
export const QUILT = { from: 10, cols: 9, rows: 9 };
export const TOWEL = { from: 21, cols: 5, rows: 8 };
export const SOCK = { from: 3, cols: 3, rows: 5 };
export const CELL = 3;

const HERO_HALF_W = 7;
const HERO_H = 46;
const PUSH_VEL = 0.14;
const PUSH_SIDE = 0.12;

// Washing line: a heavy rope between two poles, with a quilt, a towel and a sock
// sharing points with the rope.
export class Laundry {
  constructor(leftX, rightX, topY) {
    this.leftX = leftX; this.rightX = rightX; this.topY = topY;
    const v = (this.v = new Verlet({ gravity: 380, drag: 3.0, iterations: 8 }));
    const gap = rightX - leftX;
    this.rope = [];
    for (let i = 0; i < ROPE_N; i++) {
      const u = i / (ROPE_N - 1);
      const end = i === 0 || i === ROPE_N - 1;
      // inner rope points are heavy (inv 0.06): the line sags a little, not a lot
      this.rope.push(v.add(leftX + gap * u, topY + 12 * u * (1 - u), end ? 0 : 0.06));
    }
    const segLen = 2.97; // 30 links * 2.97 = 89.1 px of rope across an 88 px gap
    for (let i = 0; i + 1 < ROPE_N; i++) v.link(this.rope[i], this.rope[i + 1], segLen);

    const top = (spec) => this.rope.slice(spec.from, spec.from + spec.cols);
    this.quilt = v.addGrid(top(QUILT), QUILT.rows, CELL);
    this.towel = v.addGrid(top(TOWEL), TOWEL.rows, CELL);
    this.sock = v.addGrid(top(SOCK), SOCK.rows, CELL);
    v.settle(300, 1 / 120);
  }

  step(dt, wind) {
    this.v.wind = wind;
    this.v.step(dt);
    this.v.solve();
  }

  // Soft push from the player's box: nudge velocity toward the player's and slide
  // points sideways a little. A hard wall would fold the cloth into a lump.
  push(hero, dt) {
    const v = this.v;
    const mid = hero.x, feet = hero.feet;
    const pvx = hero.vx * dt, pvy = hero.vy * dt;
    for (let i = 0; i < v.x.length; i++) {
      const inv = v.inv[i];
      if (inv === 0) continue;
      const x = v.x[i], y = v.y[i];
      if (!(x > mid - HERO_HALF_W && x < mid + HERO_HALF_W && y > feet - HERO_H && y < feet)) continue;
      let vx = x - v.ox[i], vy = y - v.oy[i];
      vx += (pvx - vx) * PUSH_VEL * inv;
      vy += (pvy - vy) * PUSH_VEL * inv;
      v.x[i] += Math.sign(x - mid || 1) * PUSH_SIDE * inv;
      v.ox[i] = v.x[i] - vx;
      v.oy[i] = v.y[i] - vy;
    }
  }

  sag() {
    const mid = this.rope[(ROPE_N - 1) >> 1];
    return this.v.y[mid] - this.topY;
  }
}
