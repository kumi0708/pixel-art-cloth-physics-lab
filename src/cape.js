import { Verlet } from './verlet.js';

export const CAPE_N = 8;
export const CAPE_SEG = 4.2;
// How far forward (in the facing direction) each point may sit relative to the neck.
// Negative = must stay behind the back. Enforced softly so the hem can still swing.
export const BEHIND = [0, -1.5, -3, -4.5, -6, -7, -7.5, -8];
const AIR_PUSH = 3.6;
const BEHIND_SOFT = 0.025;

export class Cape {
  constructor(hero) {
    this.v = new Verlet({ gravity: 430, drag: 2.2, iterations: 10 });
    this.facing = hero.facing;
    const [nx, ny] = this.neck(hero);
    this.neckX = nx;
    for (let i = 0; i < CAPE_N; i++)
      this.v.add(nx - this.facing * 1.5 * i, ny + CAPE_SEG * i, i === 0 ? 0 : 1);
    for (let i = 0; i + 1 < CAPE_N; i++) this.v.link(i, i + 1, CAPE_SEG);
    // minimum-only links two apart: lets the cape curve but never crumple flat
    for (let i = 0; i + 2 < CAPE_N; i++) this.v.link(i, i + 2, CAPE_SEG * 1.95, true);
  }

  // Neck sits 4 px behind the body's middle, 34 px above the feet.
  neck(hero) {
    return [hero.x - 4 * hero.facing, hero.feet - 34];
  }

  update(dt, hero, wind, rigid = false) {
    const v = this.v;
    const [nx, ny] = this.neck(hero);

    // Turning: mirror every point (and its old position) across the neck, so the
    // cape flips with the body instead of whipping through it.
    if (hero.facing !== this.facing) {
      for (let i = 0; i < CAPE_N; i++) {
        v.x[i] = nx - (v.x[i] - this.neckX);
        v.ox[i] = nx - (v.ox[i] - this.neckX);
      }
      this.facing = hero.facing;
    }

    if (rigid) {
      // Reference: a cape pinned at fixed offsets = a cape baked into the sprite.
      for (let i = 0; i < CAPE_N; i++) {
        v.x[i] = v.ox[i] = nx - this.facing * 1.5 * i;
        v.y[i] = v.oy[i] = ny + CAPE_SEG * i;
      }
      this.neckX = nx;
      return;
    }

    v.x[0] = v.ox[0] = nx;
    v.y[0] = v.oy[0] = ny;
    v.wind = wind;
    // Air pushes back against the body's motion.
    v.step(dt, -AIR_PUSH * hero.vx, -AIR_PUSH * 0.5 * hero.vy);
    v.solve();

    // Behind-the-back limit.
    for (let i = 1; i < CAPE_N; i++) {
      const off = (v.x[i] - nx) * this.facing;
      if (off > BEHIND[i]) v.x[i] -= this.facing * (off - BEHIND[i]) * BEHIND_SOFT;
    }
    this.neckX = nx;
  }

  // Angle from straight down of the neck->hem line, in degrees.
  angle() {
    const v = this.v;
    const dx = v.x[CAPE_N - 1] - v.x[0], dy = v.y[CAPE_N - 1] - v.y[0];
    return (Math.atan2(Math.abs(dx), dy) * 180) / Math.PI;
  }
}
