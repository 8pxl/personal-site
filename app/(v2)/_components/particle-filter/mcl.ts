// Monte Carlo localisation of the mouse cursor, treated as a robot that can't
// see where it is. All it gets is:
//   - odometry: the frame-to-frame mouse delta, corrupted with noise
//     (dead reckoning), and
//   - a few time-of-flight range readings (BEAM_ANGLES), cast from the true
//     cursor in fixed directions, that stop at text or the edge of the screen.
//
// Performance: particles never raycast. Each reading is scored with a
// likelihood field (Thrun, Probabilistic Robotics 6.4; what ROS AMCL uses): a
// grid holding, per cell, the log-likelihood of a beam ending there, derived
// from the distance to the nearest obstacle. Scoring a particle is BEAMS array
// lookups. The grid is rebuilt only when the obstacles move (scroll, resize,
// layout), with an O(cells) exact distance transform. No allocation per frame.

// Beam directions in radians (0 = right, PI / 2 = down). Two orthogonal beams
// pin down x and y only where the walls/text make them unambiguous, so the
// filter converges slowly and visibly. Use [Math.PI / 2] for a single beam.
const BEAM_ANGLES = [0, Math.PI / 2];
export const BEAMS = BEAM_ANGLES.length;
export const MAX_RANGE = 1400; // px; longer readings count as "no return"

export const BEAM_COS = new Float32Array(BEAM_ANGLES.map(Math.cos));
export const BEAM_SIN = new Float32Array(BEAM_ANGLES.map(Math.sin));

// ---- random numbers ----------------------------------------------------------
// xorshift32 plus a precomputed table of standard normals: a few ns per draw.

let state = (Math.random() * 0xffffffff) >>> 0 || 1;
export function rand() {
  state ^= state << 13;
  state ^= state >>> 17;
  state ^= state << 5;
  return (state >>> 0) / 4294967296;
}

const GAUSS_SIZE = 8192;
const GAUSS = new Float32Array(GAUSS_SIZE);
for (let i = 0; i < GAUSS_SIZE; i += 2) {
  const u = 1 - Math.random(), v = Math.random();
  const m = Math.sqrt(-2 * Math.log(u));
  GAUSS[i] = m * Math.cos(2 * Math.PI * v);
  GAUSS[i + 1] = m * Math.sin(2 * Math.PI * v);
}
export const gauss = () => GAUSS[(rand() * GAUSS_SIZE) | 0];

// ---- the world: obstacles + likelihood field ------------------------------------

export type Rect = { left: number; top: number; right: number; bottom: number };

const CELL = 4; // px per grid cell
const SIGMA_HIT = 10; // px: how far a reading may land from an obstacle
const Z_HIT = 0.95;
const Z_RAND = 0.05; // floor, so one bad beam can't zero a good particle
const INF = 1e20;

// Grid distances are whole cells, so squared distance is an integer and the
// log-likelihood can come from a table instead of exp/log per cell. Past
// ~4.5 sigma it has flattened to the Z_RAND floor.
const LUT_SIZE = Math.ceil(((4.5 * SIGMA_HIT) / CELL) ** 2) + 1;
const LOG_LIK_LUT = new Float32Array(LUT_SIZE);
for (let d2 = 0; d2 < LUT_SIZE; d2++) {
  LOG_LIK_LUT[d2] = Math.log(Z_HIT * Math.exp((-d2 * CELL * CELL) / (2 * SIGMA_HIT * SIGMA_HIT)) + Z_RAND);
}
const LOG_LIK_FAR = Math.log(Z_RAND);

export class World {
  width = 0;
  height = 0;
  rects: Rect[] = [];
  private cols = 0;
  private rows = 0;
  private logLik = new Float32Array(0);
  private readonly outside = LOG_LIK_FAR;
  // Distance-transform scratch, reused across rebuilds.
  private f = new Float32Array(0);
  private d = new Float32Array(0);
  private z = new Float32Array(0);
  private v = new Int32Array(0);

  build(width: number, height: number, rects: Rect[]) {
    this.width = width;
    this.height = height;
    this.rects = rects;
    const cols = (this.cols = Math.ceil(width / CELL));
    const rows = (this.rows = Math.ceil(height / CELL));
    const n = cols * rows;
    if (this.logLik.length !== n) this.logLik = new Float32Array(n);
    const m = Math.max(cols, rows);
    if (this.f.length < m) {
      this.f = new Float32Array(m);
      this.d = new Float32Array(m);
      this.z = new Float32Array(m + 1);
      this.v = new Int32Array(m);
    }

    // Occupancy: 0 on obstacles, INF elsewhere. The screen edges are walls.
    const grid = this.logLik; // reuse as the squared-distance buffer
    grid.fill(INF);
    for (let x = 0; x < cols; x++) grid[x] = grid[(rows - 1) * cols + x] = 0;
    for (let y = 0; y < rows; y++) grid[y * cols] = grid[y * cols + cols - 1] = 0;
    for (const r of rects) {
      const x0 = Math.max(0, Math.floor(r.left / CELL));
      const x1 = Math.min(cols - 1, Math.floor((r.right - 1) / CELL));
      const y0 = Math.max(0, Math.floor(r.top / CELL));
      const y1 = Math.min(rows - 1, Math.floor((r.bottom - 1) / CELL));
      for (let y = y0; y <= y1; y++) grid.fill(0, y * cols + x0, y * cols + x1 + 1);
    }

    // Exact squared Euclidean distance transform (Felzenszwalb & Huttenlocher),
    // columns then rows.
    const { f, d } = this;
    for (let x = 0; x < cols; x++) {
      for (let y = 0; y < rows; y++) f[y] = grid[y * cols + x];
      this.edt1d(rows);
      for (let y = 0; y < rows; y++) grid[y * cols + x] = d[y];
    }
    for (let y = 0; y < rows; y++) {
      const o = y * cols;
      for (let x = 0; x < cols; x++) f[x] = grid[o + x];
      this.edt1d(cols);
      for (let x = 0; x < cols; x++) grid[o + x] = d[x];
    }

    // Squared cell distance -> log-likelihood of a beam ending in that cell.
    for (let i = 0; i < n; i++) {
      const d2 = grid[i];
      grid[i] = d2 < LUT_SIZE ? LOG_LIK_LUT[d2] : LOG_LIK_FAR;
    }
  }

  private edt1d(n: number) {
    const { f, d, z, v } = this;
    let k = 0;
    v[0] = 0;
    z[0] = -INF;
    z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      while (s <= z[k]) {
        k--;
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
  }

  lookup(x: number, y: number) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return this.outside;
    return this.logLik[((y / CELL) | 0) * this.cols + ((x / CELL) | 0)];
  }

  // Exact ray cast, used only for the one true sensor: distance from (x, y)
  // along (c, s) to the first text box or screen edge.
  raycast(x: number, y: number, c: number, s: number) {
    let t = Infinity;
    if (c > 0) t = (this.width - x) / c;
    else if (c < 0) t = -x / c;
    if (s > 0) t = Math.min(t, (this.height - y) / s);
    else if (s < 0) t = Math.min(t, -y / s);
    const ic = 1 / c, is = 1 / s;
    for (const r of this.rects) {
      const tx1 = (r.left - x) * ic, tx2 = (r.right - x) * ic;
      const ty1 = (r.top - y) * is, ty2 = (r.bottom - y) * is;
      const near = Math.max(Math.min(tx1, tx2), Math.min(ty1, ty2));
      const far = Math.min(Math.max(tx1, tx2), Math.max(ty1, ty2));
      // near > 0: starting inside a box (cursor over text) sees out of it.
      if (far >= near && near > 0 && near < t) t = near;
    }
    return t;
  }
}

// ---- the filter -----------------------------------------------------------------

// The summed log-likelihood is tempered so each reading only nudges the
// cloud: lower = slower, more visible convergence.
const TEMPER = 0.35;
// Augmented MCL: short- and long-run averages of the measurement likelihood.
// When the short one drops below the long one (the cursor jumped, e.g. left
// and re-entered the window), random particles are injected to re-localise.
const ALPHA_SLOW = 0.002;
const ALPHA_FAST = 0.1;
const MAX_INJECT = 0.25;

export class Mcl {
  x: Float32Array;
  y: Float32Array;
  private w: Float32Array;
  private lw: Float32Array;
  private nx: Float32Array;
  private ny: Float32Array;
  private wSlow = 0;
  private wFast = 0;
  // Weighted mean and covariance of the cloud: the position estimate.
  mean = { x: 0, y: 0 };
  cov = { xx: 0, yy: 0, xy: 0 };

  constructor(readonly n: number) {
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.w = new Float32Array(n);
    this.lw = new Float32Array(n);
    this.nx = new Float32Array(n);
    this.ny = new Float32Array(n);
  }

  // Global localisation: no idea where the cursor is.
  scatter(width: number, height: number) {
    for (let i = 0; i < this.n; i++) {
      this.x[i] = rand() * width;
      this.y[i] = rand() * height;
    }
    this.mean.x = width / 2;
    this.mean.y = height / 2;
  }

  // Motion update from (noisy) odometry; each particle adds its own noise,
  // growing with speed.
  predict(dx: number, dy: number, width: number, height: number) {
    const sd = 0.8 + 0.12 * Math.hypot(dx, dy);
    const { x, y, n } = this;
    for (let i = 0; i < n; i++) {
      x[i] = Math.min(width - 1, Math.max(0, x[i] + dx + gauss() * sd));
      y[i] = Math.min(height - 1, Math.max(0, y[i] + dy + gauss() * sd));
    }
  }

  // Measurement update + resample. `ranges[b]` is beam b's reading, valid
  // where `valid[b]` is 1.
  correct(world: World, ranges: Float32Array, valid: Uint8Array) {
    const { x, y, w, lw, n } = this;
    let beams = 0;
    for (let b = 0; b < BEAMS; b++) beams += valid[b];
    if (beams === 0) return;

    let maxL = -Infinity, avg = 0;
    for (let i = 0; i < n; i++) {
      let l = 0;
      const px = x[i], py = y[i];
      for (let b = 0; b < BEAMS; b++) {
        if (!valid[b]) continue;
        const r = ranges[b];
        l += world.lookup(px + r * BEAM_COS[b], py + r * BEAM_SIN[b]);
      }
      lw[i] = l;
      if (l > maxL) maxL = l;
      avg += Math.exp(l / beams); // per-beam geometric mean likelihood
    }
    avg /= n;
    if (this.wSlow === 0) this.wSlow = this.wFast = avg;
    this.wSlow += ALPHA_SLOW * (avg - this.wSlow);
    this.wFast += ALPHA_FAST * (avg - this.wFast);

    let sum = 0;
    for (let i = 0; i < n; i++) sum += w[i] = Math.exp((lw[i] - maxL) * TEMPER);

    // Estimate: weighted mean and covariance.
    let mx = 0, my = 0;
    for (let i = 0; i < n; i++) {
      w[i] /= sum;
      mx += w[i] * x[i];
      my += w[i] * y[i];
    }
    let sxx = 0, syy = 0, sxy = 0;
    for (let i = 0; i < n; i++) {
      const ex = x[i] - mx, ey = y[i] - my;
      sxx += w[i] * ex * ex;
      syy += w[i] * ey * ey;
      sxy += w[i] * ex * ey;
    }
    this.mean.x = mx;
    this.mean.y = my;
    this.cov.xx = sxx;
    this.cov.yy = syy;
    this.cov.xy = sxy;

    // Low-variance (systematic) resampling, O(n), with random injection.
    const inject = Math.min(MAX_INJECT, Math.max(0, 1 - this.wFast / this.wSlow));
    const { nx, ny } = this;
    const step = 1 / n;
    let u = rand() * step, c = w[0], j = 0;
    for (let i = 0; i < n; i++) {
      if (inject > 0 && rand() < inject) {
        nx[i] = rand() * world.width;
        ny[i] = rand() * world.height;
      } else {
        while (u > c && j < n - 1) c += w[++j];
        nx[i] = x[j];
        ny[i] = y[j];
      }
      u += step;
    }
    this.x = nx;
    this.y = ny;
    this.nx = x;
    this.ny = y;
  }
}
