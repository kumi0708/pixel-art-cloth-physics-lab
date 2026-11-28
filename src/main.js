import { World, DT, W, H } from './world.js';
import { Layer } from './fb.js';

const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
const img = ctx.createImageData(W, H);
const fb = new Layer(W, H);
// Share memory: the framebuffer IS the ImageData buffer.
fb.d = new Uint32Array(img.data.buffer);

const world = new World(Date.now() & 0xffff);
const input = { left: false, right: false, jump: false, windR: false, windL: false };
let slow = false;

// --- integer scaling so pixels stay square and crisp ---
const stage = document.getElementById('stage');
function fit() {
  const k = Math.max(1, Math.floor(Math.min(stage.clientWidth / W, stage.clientHeight / H)));
  canvas.style.width = W * k + 'px';
  canvas.style.height = H * k + 'px';
}
new ResizeObserver(fit).observe(stage);
fit();

// --- keyboard ---
const keymap = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  KeyW: 'windR', KeyQ: 'windL',
};
addEventListener('keydown', (e) => {
  if (e.code in keymap) { input[keymap[e.code]] = true; e.preventDefault(); }
  if ((e.code === 'Space' || e.code === 'ArrowUp') && !e.repeat) { input.jump = true; e.preventDefault(); }
  const n = { Digit1: 'debug', Digit2: 'outline', Digit3: 'uv', Digit4: 'rigid', Digit5: 'autoGust', Digit6: 'slow', Digit7: 'shading' }[e.code];
  if (n && !e.repeat) toggle(n);
});
addEventListener('keyup', (e) => { if (e.code in keymap) input[keymap[e.code]] = false; });
addEventListener('blur', () => { for (const k in input) input[k] = false; });

// --- toggles ---
const OUTLINES = ['selout', 'black', 'none'];
function toggle(k) {
  const s = world.settings;
  if (k === 'outline') s.outline = OUTLINES[(OUTLINES.indexOf(s.outline) + 1) % OUTLINES.length];
  else if (k === 'slow') slow = !slow;
  else s[k] = !s[k];
  syncButtons();
}
function syncButtons() {
  const s = world.settings;
  for (const b of document.querySelectorAll('.toggles button')) {
    const k = b.dataset.k;
    const on = k === 'slow' ? slow : k === 'outline' ? s.outline !== 'none' : !!s[k];
    b.classList.toggle('on', on);
  }
  document.getElementById('outline-mode').textContent = s.outline;
}
for (const b of document.querySelectorAll('.toggles button')) b.addEventListener('click', () => toggle(b.dataset.k));
syncButtons();

// --- touch buttons ---
for (const b of document.querySelectorAll('#touch button')) {
  const k = b.dataset.t;
  const down = (e) => { e.preventDefault(); if (k === 'jump') input.jump = true; else input[k] = true; b.classList.add('on'); };
  const up = (e) => { e.preventDefault(); if (k !== 'jump') input[k] = false; b.classList.remove('on'); };
  b.addEventListener('pointerdown', down);
  b.addEventListener('pointerup', up);
  b.addEventListener('pointercancel', up);
  b.addEventListener('pointerleave', up);
}

// --- fixed 120 Hz simulation, render every animation frame ---
const statsEl = document.getElementById('stats');
let last = performance.now(), acc = 0, frames = 0, fpsT = 0, fps = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt * (slow ? 0.25 : 1);
  while (acc >= DT) { world.tick(input); acc -= DT; }
  world.render(fb);
  ctx.putImageData(img, 0, 0);

  frames++; fpsT += dt;
  if (fpsT > 0.5) {
    fps = Math.round(frames / fpsT); frames = 0; fpsT = 0;
    const st = world.stats();
    statsEl.textContent = `${fps} fps · sim 120 Hz · ${st.points} points · ${st.links} links · wind ${st.wind.toFixed(0)} px/s · cape ${st.capeAngle.toFixed(0)}°`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
