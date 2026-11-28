# Pixel Cape Lab — 2D Verlet cloth × pixel art

[日本語](README.md) | **English**

A cape and a washing line full of laundry, simulated with **Verlet integration + distance constraints** and redrawn every frame as **crisp pixel art**.
Plain JavaScript, no dependencies, no build step. Everything is drawn by a small software rasterizer into a 320×180 framebuffer.

### ▶ [Play in your browser (GitHub Pages)](https://kumi0708.github.io/pixel-art-cloth-physics-lab/)

![Demo: running through the laundry, turning around, a gust of wind](docs/images/hero.png)

> Every image in this README, including the animation above, is rendered by the game's own drawing code running in Node (`npm run images`).

Based on the technique in [2D cape & cloth physics with Verlet (SpriteCook)](https://www.spritecook.ai/blog/2d-cape-cloth-physics-verlet-pixel-art), which explains a Godot 4 / GDScript version. This repo ports it to browser JavaScript and adds a full illustrated scene, a character, and shading.

---

## Controls

| Key | Action |
|---|---|
| `←` `→` / `A` `D` | Run |
| `Space` / `↑` | Jump |
| `W` / `Q` | Wind to the right / left (115 px/s while held) |
| `1` | Debug view (points, links, player box, cape limits) |
| `2` | Cycle outline (selout → black → none) |
| `3` | UV checker (see how textures are mapped) |
| `4` | Rigid cape (no simulation, for comparison) |
| `5` | Automatic gusts |
| `6` | Slow motion (×0.25) |
| `7` | Shading on/off |

Touch buttons (◀ ▶ wind ▲) appear on phones.

Run locally (ES modules do not work from `file://`):

```bash
python3 -m http.server 8000
```

---

## How it works

### 0. The loop

![Tick order and draw order](docs/images/tick.svg)

- **Physics runs at a fixed 120 Hz** (`dt = 1/120 s`). Leftover frame time is accumulated and the sim advances in 1/120 s steps, whatever the display rate is ([`src/main.js`](src/main.js)). Feeding a variable `dt` to Verlet skews the implicit velocity.
- Tick order follows the article: **wind → hero → laundry integrate + solve → soft push from the player → cape** (`tick` in [`src/world.js`](src/world.js)).
- All units are **art pixels**, y down. The hero is 46 px tall and runs at 96 px/s.

### 1. Verlet integration — no stored velocity

![One Verlet step](docs/images/verlet-step.svg)

Each point stores only its position `pos` and its previous position `old`. Velocity is implicit: `pos − old` (`step` in [`src/verlet.js`](src/verlet.js)).

```js
const vx = x - ox, vy = y - oy;          // implicit velocity
ox = x; oy = y;
const ax = drag * (wind * air - vx / dt) + pushX * air;
const ay = gravity - drag * (vy / dt)    + pushY * air;
x += vx + ax * dt * dt;
y += vy + ay * dt * dt;
```

- **Wind is an air speed.** Drag pulls each point's velocity toward the wind speed, so a strong wind never accelerates points without limit.
- `air` is how much wind a point catches. `inv` is inverse mass, and `0` pins the point.
- When the constraint solver moves a point, that move becomes velocity on the next step. **You never fix velocities by hand**, which is the big win of Verlet.

| | gravity | drag | solver passes |
|---|---|---|---|
| laundry | 380 px/s² | 3.0 /s | 8 |
| cape | 430 px/s² | 2.2 /s | 10 |

### 2. Distance constraints — exact and minimum-only

![Two kinds of link](docs/images/constraints.svg)

The core of the technique is two kinds of link (`solve` in [`src/verlet.js`](src/verlet.js)):

- **Exact links** restore the rest length whether the link is too long or too short. They are the skeleton that keeps cloth from stretching.
- **Minimum-only links** push apart **only when shorter** than their length, and do nothing when longer. Cloth bends freely but **never folds flat**.

```js
const f = (d - len) / (d * (invA + invB));
A += Δ * f * invA;   B -= Δ * f * invB;   // applied immediately (Gauss-Seidel)
```

- **Each fix is applied immediately.** Summing every link's fix from the same old positions overshoots and explodes.
- The quilt grid (9×9 points, 3 px apart) is linked like this:
  - across / down: exact 3 px (across, except on the rope row)
  - diagonals: **no exact diagonals**, only minimum-only `3·√2·0.7`. Soft in shear, so it drapes
  - two apart: minimum-only `3·1.35` (down) / `3·1.45` (across). This gives bending stiffness
- Below is the live debug view: **blue = exact, pink = minimum-only, yellow = pinned, orange = heavy rope points, green = player box** (key `1`).

![Debug overlay animation](docs/images/debug.png)

### 3. Laundry — a heavy rope and shared points

- The rope is 31 points across an 88 px gap, with 30 links of 2.97 px (89.1 px total). The slack makes it sag naturally.
- Inner rope points are **heavy (`inv = 0.06`)**, so the cloth's weight barely drags the line down. Measured sag: **10.2 px** with the heavy rope, **20.8 px** with `inv = 1`.
- **The top row of the quilt, the towel and the sock IS the rope**: the points are shared. No pin logic is needed, and rope and cloth move as one.
- On load the sim runs **300 steps, setting `old = pos` after each**, so nothing jumps when the game starts.

### 4. The cape — an 8-point chain pinned at the neck

![Cape structure](docs/images/cape-structure.svg)

[`src/cape.js`](src/cape.js)

- **8 points, 4.2 px apart.** Minimum-only `i → i+2` links (`4.2·1.95`) stop it from kinking at the root.
- Point 0 is written to **the neck** (`x − 4·facing, feet − 34`) every step, both `pos` and `old`.
- **Air push**: −3.6 × the hero's velocity (×0.5 vertically) is added as an acceleration, so the cape streams back when running.
- **Behind-the-back limit**: each point may sit at most `[0, −1.5, −3, −4.5, −6, −7, −7.5, −8]` px forward of the neck. Only **2.5 %** of any overshoot is corrected per step, so the hem can still swing past the legs.
- **Turning**: on a facing flip, every point (and its `old` position) is **mirrored across the neck**. Without this the cape whips straight through the body.
- Measured while running: neck-to-hem angle **48.7°–59.1° (avg 52.9°)**. That matches the article's 48–60° (avg 53°).

**Rigid cape (left) vs Verlet cape (right)**, same input. The rigid one is what a cape baked into sprite frames looks like.

![Rigid vs Verlet cape](docs/images/rigid-vs-verlet.png)

### 5. Player collision — a soft push, not a wall

![The hero pushing through the laundry](docs/images/soft-push.png)

`push` in [`src/laundry.js`](src/laundry.js)

Cloth points inside the hero's box (14 px wide, 46 px tall) get two small nudges:

1. their velocity moves **14 %** toward the hero's velocity
2. they slide **0.12 px** sideways, away from the hero's middle

The result is written back as `old = pos − v`, so the nudge is kept as velocity. **A hard wall folds the cloth into a lump around the box.** The soft push lets the cloth peel around the body and fall back behind it.

### 6. Drawing it as pixel art

Points move with sub-pixel precision, but the art always lands on whole pixels. This is the second half of the technique.

#### 6-1. Pixel snapping

Every point is rounded with `Math.floor(v + 0.5)` before drawing (`snap` in [`src/render.js`](src/render.js)). There is no sub-pixel smearing and no anti-aliasing.

#### 6-2. Cloth: inverse bilinear mapping + nearest texel

![Quilt rendering pipeline](docs/images/quilt-pipeline.png)

*Top left: physics grid → top right: UV checker shows the mapping → bottom left: texture, nearest texel → bottom right: fold shading + outline + scene*

- Each grid cell (4 points) is a **quad** with snapped corners.
- For every pixel center inside a quad, **inverse bilinear interpolation** (Inigo Quilez's method) gives its `(u, v)` within the cell. The **single nearest texel** is copied (`invBilinear` / `rasterQuad` in [`src/fb.js`](src/fb.js)).
- Colors are never blended, so the art **stays crisp** however the cloth bends.
- **Transparent texels are skipped.** A rectangular grid can carry non-rectangular shapes, like the towel fringe and the sock.
- These tiny textures are all the art the cloth needs (left to right: quilt 24×24, towel 12×21, sock 6×12, UV checker). One cell = 3×3 texels.

![Textures](docs/images/textures.png)

- **Shading (added here)**: the more a cell is squashed sideways (the cloth is folded and turned away), the darker the texture copy it uses. The darker copies are precomputed, so shading is **just a palette swap**, with no blending. Shadows are shifted slightly toward purple (`shade` in [`src/fb.js`](src/fb.js)).

#### 6-3. Cape: turning a chain of points into a ribbon

![Cape rendering pipeline](docs/images/cape-pipeline.png)

*Left to right: ① Verlet points and links → ② ribbon edges offset along the normal → ③ flat fill → ④ shading → ⑤ outline + hero sprite + scene*

- At each point, the tangent comes from its neighbours. The ribbon is offset along the normal by a half width of `1.6 + 4.8·(i/7)^0.7` (thin at the neck, wide at the hem).
- The edges of each pair of neighbouring points make a quad, filled with the same `rasterQuad` as the cloth. Each quad gives `(u, v)`, which drives the shading.
  - The article fills one polygon with the even-odd rule. Filling quad by quad means a strongly twisted cape never gets holes.
- **Shading (added here)**: the edge facing the light (the setting sun, upper right) gets a highlight, the far half is one shade darker, and segments at a sharp bend (more than about 37° from the next) are darker still. The hem has a gold trim.
- Base colors are the article's `Color8(175, 50, 38)` (lit) and `Color8(100, 24, 40)` (shade), plus a highlight and a deep shadow: 4 tones in all.

#### 6-4. Outline, rebuilt every frame

![No outline / black / selout](docs/images/outline-modes.png)

*Left: none · middle: 1 px black · right: selout (the default here)*

After each layer is filled (cape, cloth, hero), **every empty pixel 4-adjacent to a filled one** becomes a 1 px outline (`outline` in [`src/fb.js`](src/fb.js)). Cloth changes shape every frame but always gets a hand-drawn-looking edge.
This repo also implements **selout (selective outline)**, which uses a darkened version of the neighbouring color. It is softer than black and looks more like hand-pixelled art.

#### 6-5. Draw order

Cape → hero → laundry. The cape is **behind** the body and the laundry is **in front**, so the cloth drapes over the hero as they run through.

### 7. Art direction (added here)

The article focuses on physics and cloth drawing. To make a showcase, everything below is drawn in code (there are no image files):

- **Sunset sky**: an 8-color gradient joined with **4×4 Bayer ordered dithering**, the classic pixel-art way to look smooth without adding colors
- **Sun**: dithered glow and retro horizontal bands cut out of it
- **Three mountain layers**: a 1 px rim light only on the sunlit side
- **Pine silhouettes and a windmill**: the blades spin with the wind speed
- **Clouds**: overlapping circles, dithered in 3 tones, drifting with the wind
- **Grass and flowers**: each blade bends in the wind (back and front layers)
- **Particles**: landing and footstep dust, leaves carried by gusts, wind streaks (dithered to look translucent)
- **Hero**: run, jump, fall and idle poses generated procedurally, with body bob when running, breathing at idle, and separate lit and shadow colors

---

## Verification (`npm test`)

Headless checks based on the article's verification targets ([`tools/test.mjs`](tools/test.mjs)):

```
PASS  settles: fastest point after 2 s < 0.001 px/step  6.84e-4
PASS  heavy rope (inv 0.06) sags less than light rope (inv 1)  10.2 px vs 20.8 px
PASS  running cape angle stays in the article 48..60 deg band  min 48.7 max 59.1 avg 52.9 deg
PASS  minimum-only link: ignores stretch, fixes compression  far 10 near 5.000
PASS  turn: hem stays behind the back across a turn  -17.8 -> -17.0 px
PASS  11 s scripted run: finite, pixel-identical across runs  hash 4017b06b
```

Randomness is seeded (mulberry32), so the same input always produces **pixel-identical frames**.

## Files

| File | Role |
|---|---|
| [`src/verlet.js`](src/verlet.js) | points, links, integration, constraint solver, grid builder |
| [`src/cape.js`](src/cape.js) | cape: 8-point chain, air push, behind limit, turn mirror |
| [`src/laundry.js`](src/laundry.js) | rope, quilt, towel, sock, soft push from the player |
| [`src/render.js`](src/render.js) | snapping, textured grid, cape ribbon, debug overlay |
| [`src/fb.js`](src/fb.js) | framebuffer, lines, dithering, outline, inverse bilinear |
| [`src/textures.js`](src/textures.js) | quilt / towel / sock / UV texture generation |
| [`src/hero.js`](src/hero.js) | hero controls and procedural sprite |
| [`src/scene.js`](src/scene.js) | background, clouds, windmill, grass, particles |
| [`src/world.js`](src/world.js) | ties it all together (tick order, draw order) |
| [`src/main.js`](src/main.js) | browser loop, input, integer scaling |
| [`tools/render-readme.mjs`](tools/render-readme.mjs) | README image generator (with a small APNG encoder, [`tools/png.mjs`](tools/png.mjs)) |
| [`tools/test.mjs`](tools/test.mjs) | headless checks |

```bash
npm test          # physics checks
npm run images    # regenerate docs/images/
```

## References

- SpriteCook — [2D cape & cloth physics with Verlet](https://www.spritecook.ai/blog/2d-cape-cloth-physics-verlet-pixel-art) (the technique and numbers this is based on)
- Thomas Jakobsen — *Advanced Character Physics* (the classic on Verlet + constraint relaxation)
- Müller et al. — *Position Based Dynamics*
- Inigo Quilez — *Inverse bilinear interpolation*

## License

MIT
