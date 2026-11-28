import { Layer, hex, outline, makeRng, shade } from './fb.js';
import { Hero, GROUND } from './hero.js';
import { Cape, BEHIND, CAPE_N } from './cape.js';
import { Laundry } from './laundry.js';
import { Scene, Particles, W, H } from './scene.js';
import { quiltTexture, towelTexture, sockTexture, uvTexture, withShades } from './textures.js';
import { drawClothGrid, drawCape, drawVerletDebug, drawBox, snap, DBG } from './render.js';

export const DT = 1 / 120;
export { W, H };

const POLE_L = 136, POLE_R = 224, ROPE_Y = 96;

export class World {
  constructor(seed = 7) {
    this.rng = makeRng(seed);
    this.time = 0;
    this.wind = 0;
    this.windTarget = 0;
    this.gust = 0;
    this.hero = new Hero(56);
    this.cape = new Cape(this.hero);
    this.laundry = new Laundry(POLE_L, POLE_R, ROPE_Y);
    this.scene = new Scene(this.rng);
    this.fx = new Particles(this.rng);
    this.settings = {
      debug: false, outline: 'selout', uv: false, rigid: false, autoGust: false,
      shading: true, snap: true,
    };
    this.tex = {
      quilt: withShades(quiltTexture()), towel: withShades(towelTexture()), sock: withShades(sockTexture()),
      quiltUV: [uvTexture(24, 24)], towelUV: [uvTexture(12, 21)], sockUV: [uvTexture(6, 12)],
    };
    this.capeLayer = new Layer(W, H);
    this.clothLayer = new Layer(W, H);
    this.poleLayer = new Layer(W, H);
    this.paintPoles();
    this.dustTimer = 0;
  }

  paintPoles() {
    const L = this.poleLayer;
    const wood = hex('#8a5a3a'), woodH = hex('#b9824f'), woodS = hex('#5c3a2a');
    for (const px of [POLE_L, POLE_R]) {
      for (let y = ROPE_Y - 6; y < GROUND + 2; y++) {
        L.set(px - 1, y, woodS); L.set(px, y, wood); L.set(px + 1, y, woodH);
        if ((y * 7) % 11 === 0) L.set(px, y, woodS);
      }
      L.rect(px - 2, ROPE_Y - 7, 5, 2, woodS);
      L.rect(px - 1, ROPE_Y - 8, 3, 1, woodH);
    }
    outline(L, 'selout');
  }

  tick(input) {
    const dt = DT;
    this.time += dt;
    const s = this.settings;

    // wind: gentle breeze + held gusts + optional automatic gusts
    const breeze = 8 + 6 * Math.sin(this.time * 0.7) + 3 * Math.sin(this.time * 1.9);
    let target = breeze;
    if (s.autoGust) {
      this.gust -= dt;
      if (this.gust < -2.5 - this.rng() * 3) this.gust = 1.2 + this.rng() * 1.8;
      if (this.gust > 0) target = 115 * (Math.sin(this.time * 0.13) > -0.3 ? 1 : -1);
    }
    if (input.windR) target = 115;
    if (input.windL) target = -115;
    this.wind += (target - this.wind) * Math.min(1, dt * 3);

    const h = this.hero;
    h.update(dt, input);
    // article order: laundry step -> push from player -> cape
    this.laundry.step(dt, this.wind);
    this.laundry.push(h, dt);
    this.cape.update(dt, h, this.wind, s.rigid);

    // effects
    for (const e of h.events) {
      if (e === 'land') this.fx.dust(h.x, GROUND, 10);
      if (e === 'jump') this.fx.dust(h.x, GROUND, 6);
      if (e === 'step') this.fx.dust(h.x - h.facing * 3, GROUND, 2, h.facing);
    }
    h.events.length = 0;
    const aw = Math.abs(this.wind);
    if (aw > 50 && this.rng() < dt * aw * 0.02) this.fx.leaf(this.wind);
    if (aw > 35 && this.rng() < dt * aw * 0.12) this.fx.streak(this.wind);
    this.fx.update(dt, this.wind, this.time);
    this.scene.update(dt, this.wind, this.time);
  }

  // stage controls what is drawn; used by the README image generator.
  render(fb, stage = {}) {
    const s = { ...this.settings, ...stage };
    const sc = this.scene, h = this.hero, t = this.time;
    if (s.bg !== false) {
      sc.drawBack(fb, t);
      sc.drawGrass(fb, this.wind, t, false);
    } else fb.clear(hex('#1d1b3f'));

    fb.blit(this.poleLayer, 0, 0);

    // hero shadow (dithered)
    const air = GROUND - h.feet;
    const sw = Math.max(4, 8 - air * 0.06);
    for (let x = -sw; x <= sw; x++)
      for (let y = 0; y < 2; y++) fb.dset(Math.round(h.x + x), GROUND + y, hex('#1d2a24'), 0.55 * (1 - Math.abs(x) / (sw + 1)));

    // cape: behind the player
    if (s.cape !== false) {
      const C = this.capeLayer;
      C.clear();
      drawCape(C, this.cape.v, s.capeMode || (s.shading ? 'shaded' : 'flat'));
      outline(C, s.outline);
      fb.blit(C, 0, 0);
    }
    if (s.hero !== false) {
      h.drawSprite(s.outline);
      const [ox, oy] = h.spriteOrigin();
      fb.blit(h.sprite, ox, oy, h.facing < 0);
    }

    // cloth: in front of the player, on the line
    if (s.cloth !== false) {
      const L = this.clothLayer, lv = this.laundry.v, T = this.tex;
      L.clear();
      const o = { shading: s.shading, snap: s.snap };
      drawClothGrid(L, lv, this.laundry.quilt, s.uv ? T.quiltUV.concat(T.quiltUV, T.quiltUV) : T.quilt, o);
      drawClothGrid(L, lv, this.laundry.towel, s.uv ? T.towelUV.concat(T.towelUV, T.towelUV) : T.towel, o);
      drawClothGrid(L, lv, this.laundry.sock, s.uv ? T.sockUV.concat(T.sockUV, T.sockUV) : T.sock, o);
      // rope + clothespins
      const rope = hex('#efdcae');
      const r = this.laundry.rope;
      for (let i = 0; i + 1 < r.length; i++)
        L.line(snap(lv.x[r[i]]), snap(lv.y[r[i]]), snap(lv.x[r[i + 1]]), snap(lv.y[r[i + 1]]), rope);
      const pin = hex('#d9a066'), pinS = hex('#8f5b3a');
      for (const k of [3, 5, 10, 14, 18, 21, 25]) {
        const x = snap(lv.x[r[k]]), y = snap(lv.y[r[k]]);
        L.rect(x, y - 2, 2, 4, pin);
        L.set(x + 1, y - 2, pinS); L.set(x + 1, y + 1, pinS);
      }
      outline(L, s.outline);
      fb.blit(L, 0, 0);
    }

    if (s.bg !== false) {
      sc.drawGrass(fb, this.wind, t, true);
      sc.drawStreaks(fb, this.fx.streaks);
      this.fx.draw(fb);
    }
    if (s.debug) this.renderDebug(fb, s);
  }

  renderDebug(fb, s = {}) {
    const h = this.hero;
    drawVerletDebug(fb, this.laundry.v, s);
    drawVerletDebug(fb, this.cape.v, s);
    drawBox(fb, Math.round(h.x - 7), Math.round(h.feet - 46), Math.round(h.x + 7), Math.round(h.feet), DBG.box);
    if (s.limits !== false) {
      const nx = this.cape.neckX, v = this.cape.v;
      for (let i = 1; i < CAPE_N; i++) {
        const lx = Math.round(nx + BEHIND[i] * this.cape.facing);
        fb.set(lx, snap(v.y[i]), DBG.limit);
      }
    }
    // wind gauge
    const wx = 8, wy = 8, len = Math.round((this.wind / 115) * 24);
    fb.line(wx + 24, wy, wx + 24 + len, wy, DBG.limit);
    fb.set(wx + 24, wy - 1, DBG.point); fb.set(wx + 24, wy + 1, DBG.point);
  }

  stats() {
    const lv = this.laundry.v, cv = this.cape.v;
    return {
      points: lv.x.length + cv.x.length,
      links: lv.links.length + cv.links.length,
      wind: this.wind,
      capeAngle: this.cape.angle(),
    };
  }
}

export { shade };
