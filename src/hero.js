import { Layer, hex, outline } from './fb.js';

export const GROUND = 150;
export const RUN_SPEED = 96;

const C = {
  skin: hex('#f5c9a0'), skinS: hex('#d9926e'), blush: hex('#ee8f7d'),
  hair: hex('#6b3a2a'), hairH: hex('#a8613d'), eye: hex('#1b1426'),
  tunic: hex('#3f63c8'), tunicH: hex('#6b9cf2'), tunicS: hex('#283d86'),
  belt: hex('#5a3626'), buckle: hex('#ffd26b'), gold: hex('#ffd26b'), goldS: hex('#c98a3a'),
  pants: hex('#3b3355'), pantsS: hex('#28223d'),
  boot: hex('#7a4a33'), bootS: hex('#4f2e22'),
};

export class Hero {
  constructor(x) {
    this.x = x;
    this.feet = GROUND;
    this.vx = 0; this.vy = 0;
    this.facing = 1;
    this.onGround = true;
    this.phase = 0;
    this.t = 0;
    this.events = []; // 'jump' | 'land' | 'step'
    this.sprite = new Layer(40, 56);
  }

  update(dt, input) {
    this.t += dt;
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (dir) this.facing = dir;
    const target = dir * RUN_SPEED;
    const acc = this.onGround ? 1100 : 650;
    const dv = target - this.vx;
    this.vx += Math.sign(dv) * Math.min(Math.abs(dv), acc * dt);

    if (input.jump && this.onGround) {
      this.vy = -300;
      this.onGround = false;
      this.events.push('jump');
    }
    input.jump = false;
    if (!this.onGround) this.vy += 980 * dt;
    this.x += this.vx * dt;
    this.feet += this.vy * dt;
    if (this.feet >= GROUND) {
      if (!this.onGround) this.events.push('land');
      this.feet = GROUND; this.vy = 0; this.onGround = true;
    }
    if (this.x < 10) { this.x = 10; this.vx = Math.max(0, this.vx); }
    if (this.x > 310) { this.x = 310; this.vx = Math.min(0, this.vx); }

    const sp = Math.abs(this.vx);
    if (this.onGround && sp > 4) {
      const before = Math.floor(this.phase / Math.PI);
      this.phase += dt * sp * 0.115;
      if (Math.floor(this.phase / Math.PI) !== before) this.events.push('step');
    } else if (this.onGround) {
      // ease the legs back together
      const k = Math.round(this.phase / Math.PI) * Math.PI;
      this.phase += (k - this.phase) * Math.min(1, dt * 12);
    }
  }

  // Procedural sprite, drawn facing right with the feet at row 54, column 20.
  drawSprite(outlineMode = 'selout') {
    const L = this.sprite;
    L.clear();
    const ox = 20, fy = 54;
    const running = this.onGround && Math.abs(this.vx) > 4;
    const s = Math.sin(this.phase), c = Math.cos(this.phase);
    let bob = 0;
    if (running) bob = Math.abs(s) < 0.45 ? -1 : 0;
    else if (this.onGround) bob = Math.sin(this.t * 2.2) > 0.75 ? 1 : 0;

    // leg poses: [footX, lift] for front and back leg
    let fl, bl;
    if (!this.onGround) {
      fl = this.vy < 0 ? [5, 7] : [4, 3];
      bl = this.vy < 0 ? [-3, 2] : [-5, 5];
    } else if (running) {
      fl = [Math.round(s * 7), c > 0 ? Math.round(c * 4) : 0];
      bl = [Math.round(-s * 7), c < 0 ? Math.round(-c * 4) : 0];
    } else {
      fl = [2, 0]; bl = [-2, 0];
    }
    const hipY = fy - 15 + bob;
    const leg = ([fx, lift], pants, boot) => {
      const hx = ox + (fx > 0 ? 1 : 0), footX = ox + fx, footY = fy - lift;
      const kx = (hx + footX) / 2 + 2, ky = (hipY + footY) / 2 - 1;
      L.thick(hx, hipY, kx, ky, 3, pants);
      L.thick(kx, ky, footX, footY - 3, 3, pants);
      L.rect(footX - 1, footY - 3, 4, 3, boot);
      L.rect(footX - 1, footY, 5, 1, boot);
    };

    // arms: angle from straight down, positive = forward
    let fa, ba;
    if (!this.onGround) { fa = this.vy < 0 ? 2.4 : 1.5; ba = this.vy < 0 ? -1.7 : -1.0; }
    else if (running) { fa = -s * 1.0 + 0.2; ba = s * 1.0 + 0.2; }
    else { fa = 0.15 + Math.sin(this.t * 2.2) * 0.05; ba = -0.1; }
    const shY = fy - 30 + bob;
    const arm = (a, sleeve, skin) => {
      const ex = ox + 1 + Math.sin(a) * 5, ey = shY + Math.cos(a) * 5;
      const b = a + 0.55;
      const hx = ex + Math.sin(b) * 5, hy = ey + Math.cos(b) * 5;
      L.thick(ox + 1, shY, ex, ey, 3, sleeve);
      L.thick(ex, ey, hx, hy, 2, skin);
      L.rect(Math.round(hx) - 1, Math.round(hy) - 1, 2, 2, skin);
    };

    // back arm + back leg first, in shadow
    arm(ba, C.tunicS, C.skinS);
    leg(bl, C.pantsS, C.bootS);

    // torso / tunic
    const top = fy - 32 + bob;
    L.rect(ox - 5, top, 11, 14, C.tunic);
    L.set(ox - 5, top, 0); L.set(ox + 5, top, 0);
    L.rect(ox - 6, top + 14, 13, 3, C.tunic);
    for (let y = top; y < top + 17; y++) {
      L.set(ox - (y >= top + 14 ? 6 : 5), y, C.tunicS);
      L.set(ox - (y >= top + 14 ? 5 : 4), y, C.tunicS);
      if (y > top) L.set(ox + 4, y, C.tunicH);
    }
    for (let x = ox - 6; x <= ox + 6; x += 2) L.set(x, top + 16, C.tunicS); // hem notches
    L.rect(ox - 5, fy - 20 + bob, 11, 2, C.belt);
    L.rect(ox + 1, fy - 20 + bob, 3, 2, C.buckle);
    // collar + cape clasp at the back of the neck
    L.rect(ox - 3, top, 6, 1, C.tunicS);
    L.rect(ox - 5, top, 2, 2, C.gold);
    L.set(ox - 5, top + 1, C.goldS);

    leg(fl, C.pants, C.boot);

    // neck + head
    L.rect(ox - 1, fy - 34 + bob, 3, 2, C.skinS);
    const hy = fy - 45 + bob;
    L.rect(ox - 4, hy + 1, 10, 10, C.skin);
    L.rect(ox - 3, hy, 8, 1, C.skin);
    L.rect(ox - 3, hy + 11, 7, 1, C.skin);
    // hair
    L.rect(ox - 4, hy, 9, 3, C.hair);
    L.rect(ox - 5, hy + 1, 4, 8, C.hair);
    L.rect(ox - 3, hy - 1, 6, 1, C.hair);
    L.set(ox + 5, hy + 1, C.hair); L.set(ox + 5, hy + 2, C.hair);
    L.set(ox + 1, hy + 3, C.hair); L.set(ox + 3, hy + 3, C.hair); L.set(ox - 1, hy + 3, C.hair);
    L.set(ox + 4, hy + 3, C.hair);
    L.rect(ox - 2, hy, 4, 1, C.hairH);
    L.set(ox - 4, hy + 2, C.hairH);
    L.set(ox - 6, hy + 4, C.hair); L.set(ox - 6, hy + 7, C.hair); // tufts
    // face
    L.rect(ox - 1, hy + 5, 1, 2, C.skinS); // ear
    L.rect(ox + 3, hy + 5, 1, 2, C.eye);
    L.set(ox + 2, hy + 8, C.blush);
    L.set(ox + 4, hy + 9, C.skinS);

    arm(fa, C.tunic, C.skin);

    outline(L, outlineMode);
    return L;
  }

  // Where to blit the sprite so column 20 lands on x (mirrored when facing left).
  spriteOrigin() {
    const fx = Math.round(this.x), fy = Math.round(this.feet) - 1 - 54;
    return [this.facing > 0 ? fx - 20 : fx - (this.sprite.w - 1 - 20), fy];
  }
}
