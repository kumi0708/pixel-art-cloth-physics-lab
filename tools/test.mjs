// Headless checks, modelled on the verification targets in the original article.
import { Laundry, ROPE_N } from '../src/laundry.js';
import { Verlet } from '../src/verlet.js';
import { World } from '../src/world.js';
import { Layer } from '../src/fb.js';

let fail = 0;
const check = (name, ok, info) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${info}`);
  if (!ok) fail++;
};
const DT = 1 / 120;

// 1. At rest (no wind, no player) the cloth goes still.
{
  const l = new Laundry(136, 224, 96);
  for (let i = 0; i < 240; i++) l.step(DT, 0);
  const m = l.v.maxSpeed();
  check('settles: fastest point after 2 s < 0.001 px/step', m < 0.001, m.toExponential(2));
}

// 2. A heavy rope sags much less than a light one under the same quilt.
{
  const heavy = new Laundry(136, 224, 96).sag();
  const light = new Laundry(136, 224, 96);
  for (let i = 1; i < ROPE_N - 1; i++) light.v.inv[light.rope[i]] = 1;
  for (let i = 0; i < 600; i++) light.step(DT, 0);
  const ls = light.sag();
  check('heavy rope (inv 0.06) sags less than light rope (inv 1)', heavy < ls - 4, `${heavy.toFixed(1)} px vs ${ls.toFixed(1)} px`);
}

// 3. Running cape angle: article reports 48..60 deg (avg 53) between 1.5 s and 2.7 s.
{
  const w = new World(1);
  const input = { right: true };
  const angles = [];
  for (let i = 0; i < 120 * 2.7; i++) {
    w.wind = 0;
    w.tick(input);
    w.wind = 0;
    if (i >= 120 * 1.5) angles.push(w.cape.angle());
  }
  const lo = Math.min(...angles), hi = Math.max(...angles), avg = angles.reduce((a, b) => a + b) / angles.length;
  check('running cape angle stays in the article 48..60 deg band', lo > 47.5 && hi < 60.5, `min ${lo.toFixed(1)} max ${hi.toFixed(1)} avg ${avg.toFixed(1)} deg`);
}

// 4. Minimum-only links push apart but never pull together.
{
  const v = new Verlet();
  const a = v.add(0, 0, 1), b = v.add(10, 0, 1);
  v.link(a, b, 5, true);
  v.solve(1);
  const far = v.x[b] - v.x[a];
  v.x[b] = 2; v.solve(1);
  const near = v.x[b] - v.x[a];
  check('minimum-only link: ignores stretch, fixes compression', far === 10 && Math.abs(near - 5) < 1e-9, `far ${far} near ${near.toFixed(3)}`);
}

// 5. Turning mirrors the cape across the neck instead of whipping through the body.
{
  const w = new World(2);
  const input = { right: true };
  for (let i = 0; i < 120; i++) w.tick(input);
  const behindBefore = (w.cape.v.x[7] - w.cape.neckX) * w.hero.facing;
  input.right = false; input.left = true;
  w.tick(input);
  const behindAfter = (w.cape.v.x[7] - w.cape.neckX) * w.hero.facing;
  check('turn: hem stays behind the back across a turn', behindBefore < 0 && behindAfter < 0, `${behindBefore.toFixed(1)} -> ${behindAfter.toFixed(1)} px`);
}

// 6. Determinism + full 11 s scripted run (run through quilt, turn, back, gust) stays finite.
{
  const run = () => {
    const w = new World(3);
    const fb = new Layer(320, 180);
    const input = {};
    for (let i = 0; i < 120 * 11; i++) {
      const t = i / 120;
      input.right = t > 0.5 && t < 4.5;
      input.left = t > 5 && t < 8.5;
      input.windR = t > 8.5;
      if (Math.abs(t - 2) < 0.004) input.jump = true;
      w.tick(input);
    }
    w.render(fb);
    let h = 0;
    for (let i = 0; i < fb.d.length; i++) h = (Math.imul(h, 31) + fb.d[i]) >>> 0;
    const finite = [...w.laundry.v.x, ...w.cape.v.x].every(Number.isFinite);
    return { h, finite };
  };
  const a = run(), b = run();
  check('11 s scripted run: finite, pixel-identical across runs', a.finite && a.h === b.h, `hash ${a.h.toString(16)}`);
}

console.log(fail ? `\n${fail} check(s) failed` : '\nall checks passed');
process.exit(fail ? 1 : 0);
