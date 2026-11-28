// Position-based Verlet cloth: points + distance links.
// Units are art pixels, y points down, time in seconds. Velocity is implicit
// (pos - oldPos), so constraints that move a point also change its velocity.

export class Verlet {
  constructor({ gravity = 380, drag = 3.0, iterations = 8 } = {}) {
    this.x = []; this.y = []; this.ox = []; this.oy = [];
    this.inv = []; // inverse mass: 0 = pinned, small = heavy
    this.air = []; // how much of the wind / air push this point catches
    this.links = []; // {a, b, len, min}
    this.gravity = gravity;
    this.drag = drag;
    this.iterations = iterations;
    this.wind = 0;
  }

  add(x, y, inv = 1, air = 1) {
    this.x.push(x); this.y.push(y); this.ox.push(x); this.oy.push(y);
    this.inv.push(inv); this.air.push(air);
    return this.x.length - 1;
  }

  // min = true: a "minimum-only" link. It only pushes points apart when they get
  // closer than len, so cloth can bend freely but not fold flat on itself.
  link(a, b, len = null, min = false) {
    if (len == null) len = Math.hypot(this.x[b] - this.x[a], this.y[b] - this.y[a]);
    this.links.push({ a, b, len, min });
  }

  // Verlet integration with drag toward the wind speed.
  // ax = drag * (wind*air - vx/dt) + pushX*air
  step(dt, pushX = 0, pushY = 0) {
    const { x, y, ox, oy, inv, air } = this;
    const dt2 = dt * dt;
    for (let i = 0; i < x.length; i++) {
      if (inv[i] === 0) continue;
      const vx = x[i] - ox[i], vy = y[i] - oy[i];
      ox[i] = x[i]; oy[i] = y[i];
      const ax = this.drag * (this.wind * air[i] - vx / dt) + pushX * air[i];
      const ay = this.gravity - this.drag * (vy / dt) + pushY * air[i];
      x[i] += vx + ax * dt2;
      y[i] += vy + ay * dt2;
    }
  }

  // Gauss-Seidel relaxation: each link fix is applied immediately, so later links
  // see the corrected positions. (Summing every fix from the same old positions
  // overshoots and explodes.)
  solve(iterations = this.iterations) {
    const { x, y, inv, links } = this;
    for (let it = 0; it < iterations; it++) {
      for (let k = 0; k < links.length; k++) {
        const L = links[k];
        const dx = x[L.b] - x[L.a], dy = y[L.b] - y[L.a];
        const d = Math.hypot(dx, dy);
        const w = inv[L.a] + inv[L.b];
        if (d < 1e-9 || w === 0 || (L.min && d >= L.len)) continue;
        const f = (d - L.len) / (d * w);
        x[L.a] += dx * f * inv[L.a]; y[L.a] += dy * f * inv[L.a];
        x[L.b] -= dx * f * inv[L.b]; y[L.b] -= dy * f * inv[L.b];
      }
    }
  }

  // Run the sim before play and drop all velocity, so nothing jumps on load.
  settle(steps, dt) {
    for (let s = 0; s < steps; s++) {
      this.step(dt);
      this.solve();
      for (let i = 0; i < this.x.length; i++) { this.ox[i] = this.x[i]; this.oy[i] = this.y[i]; }
    }
  }

  maxSpeed() {
    let m = 0;
    for (let i = 0; i < this.x.length; i++)
      m = Math.max(m, Math.hypot(this.x[i] - this.ox[i], this.y[i] - this.oy[i]));
    return m;
  }

  // Build a cloth grid hanging under an existing row of points (the rope).
  // Returns grid[row][col] -> point index.
  addGrid(topRow, rows, spacing, inv = 1) {
    const cols = topRow.length;
    const grid = [topRow.slice()];
    for (let j = 1; j < rows; j++) {
      const row = [];
      for (let i = 0; i < cols; i++) {
        const t = topRow[i];
        row.push(this.add(this.x[t], this.y[t] + j * spacing, inv));
      }
      grid.push(row);
    }
    const s = spacing;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        // structural: exact across (not on the rope row) and down
        if (i + 1 < cols && j > 0) this.link(grid[j][i], grid[j][i + 1], s);
        if (j + 1 < rows) this.link(grid[j][i], grid[j + 1][i], s);
        // shear: minimum-only diagonals (no exact diagonals -> soft, drapey cloth)
        if (i + 1 < cols && j + 1 < rows) {
          this.link(grid[j][i], grid[j + 1][i + 1], s * Math.SQRT2 * 0.7, true);
          this.link(grid[j][i + 1], grid[j + 1][i], s * Math.SQRT2 * 0.7, true);
        }
        // bending: minimum-only two-apart links
        if (j + 2 < rows) this.link(grid[j][i], grid[j + 2][i], s * 1.35, true);
        if (i + 2 < cols && j > 0) this.link(grid[j][i], grid[j][i + 2], s * 1.45, true);
      }
    return grid;
  }
}
