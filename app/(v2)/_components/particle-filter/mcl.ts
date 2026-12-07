// Monte Carlo localisation of the mouse cursor, treated as a robot that can't
// see where it is. All it gets is:
//   - odometry: the frame-to-frame mouse delta, corrupted with noise and a
//     slowly drifting bias (dead reckoning), and
//   - a few time-of-flight range readings (`beams`), cast from the true
//     cursor in fixed directions, that stop at text or the edge of the screen
//     (or read "no return" past `maxRange`).
//
// Measurement model: the beam model (Thrun, Probabilistic Robotics 6.3). Each
// particle raycasts every beam against the obstacles and is scored on how far
// its expected range is from the reading. With only a couple of beams this is
// both exact and cheap (~0.25ms/frame for 1500 particles and 30 text boxes);
// the likelihood-field shortcut ignores whether the beam's path is clear and
// locks onto walls and text edges when there are this few beams.
// No allocation per frame.

// Beam directions: `beams.n` of them, evenly spread starting at 0 (right).
// Three by default, 120 degrees apart: on this page it locks on everywhere
// (two beams settle confidently on mirror-image spots) but more hesitantly
// than four, so the search shows. Awesome mode changes the count (setBeams).
export const MAX_BEAMS = 16;
// Snapped so cos(PI / 2) is exactly 0, not 6e-17: axis-aligned beams then
// take the fast path in World.raycast.
const snap = (v: number) => (Math.abs(v) < 1e-9 ? 0 : Math.abs(Math.abs(v) - 1) < 1e-9 ? Math.sign(v) : v);
export const beams = { n: 0, cos: new Float32Array(MAX_BEAMS), sin: new Float32Array(MAX_BEAMS) };
export function setBeams(n: number) {
  beams.n = Math.max(0, Math.min(MAX_BEAMS, Math.round(n)));
  for (let b = 0; b < beams.n; b++) {
    const a = (2 * Math.PI * b) / beams.n;
    beams.cos[b] = snap(Math.cos(a));
    beams.sin[b] = snap(Math.sin(a));
  }
}
setBeams(3);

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

// ---- the world: obstacles -------------------------------------------------------

export type Rect = { left: number; top: number; right: number; bottom: number };

export class World {
  width = 0;
  height = 0;
  rects: Rect[] = [];
  // The same boxes as flat arrays: the ray casts below are the hottest loop
  // in the filter (particles x beams x boxes per frame).
  private count = 0;
  private left = new Float32Array(0);
  private top = new Float32Array(0);
  private right = new Float32Array(0);
  private bottom = new Float32Array(0);

  build(width: number, height: number, rects: Rect[]) {
    this.width = width;
    this.height = height;
    this.rects = rects;
    const n = (this.count = rects.length);
    if (this.left.length < n) {
      this.left = new Float32Array(n);
      this.top = new Float32Array(n);
      this.right = new Float32Array(n);
      this.bottom = new Float32Array(n);
    }
    for (let i = 0; i < n; i++) {
      this.left[i] = rects[i].left;
      this.top[i] = rects[i].top;
      this.right[i] = rects[i].right;
      this.bottom[i] = rects[i].bottom;
    }
  }

  // Distance from (x, y) along (c, s) to the first text box or screen edge.
  raycast(x: number, y: number, c: number, s: number) {
    // Axis-aligned beams (the default four): no divisions, one comparison
    // chain per box. Starting inside a box (cursor over text) sees out of it.
    const { count, left, top, right, bottom } = this;
    if (s === 0 && c === 1) {
      let t = this.width - x;
      for (let i = 0; i < count; i++) if (y >= top[i] && y <= bottom[i] && left[i] > x && left[i] - x < t) t = left[i] - x;
      return t;
    }
    if (s === 0 && c === -1) {
      let t = x;
      for (let i = 0; i < count; i++) if (y >= top[i] && y <= bottom[i] && right[i] < x && x - right[i] < t) t = x - right[i];
      return t;
    }
    if (c === 0 && s === 1) {
      let t = this.height - y;
      for (let i = 0; i < count; i++) if (x >= left[i] && x <= right[i] && top[i] > y && top[i] - y < t) t = top[i] - y;
      return t;
    }
    if (c === 0 && s === -1) {
      let t = y;
      for (let i = 0; i < count; i++) if (x >= left[i] && x <= right[i] && bottom[i] < y && y - bottom[i] < t) t = y - bottom[i];
      return t;
    }
    // Any other angle: slab test.
    let t = Infinity;
    if (c > 0) t = (this.width - x) / c;
    else if (c < 0) t = -x / c;
    if (s > 0) t = Math.min(t, (this.height - y) / s);
    else if (s < 0) t = Math.min(t, -y / s);
    const ic = 1 / c, is = 1 / s;
    for (let i = 0; i < count; i++) {
      const tx1 = (left[i] - x) * ic, tx2 = (right[i] - x) * ic;
      const ty1 = (top[i] - y) * is, ty2 = (bottom[i] - y) * is;
      const near = Math.max(Math.min(tx1, tx2), Math.min(ty1, ty2));
      const far = Math.min(Math.max(tx1, tx2), Math.max(ty1, ty2));
      if (far >= near && near > 0 && near < t) t = near;
    }
    return t;
  }
}

// Probability of a reading given the expected range: Gaussian around it,
// widening with distance, over a small floor so one bad reading (sensor bias,
// a beam grazing a corner) can't zero a good particle. Tabulated over the
// normalised error, so scoring costs no exp/log.
const SIGMA_HIT = 8; // px
const SIGMA_HIT_PER_PX = 0.02;
const Z_HIT = 0.95;
const Z_RAND = 0.05;
const LL_RES = 64; // table steps per sigma
const LL_MAX = 6; // sigmas; beyond this it's the floor
const LL_TABLE = new Float32Array(LL_RES * LL_MAX + 1);
for (let i = 0; i < LL_TABLE.length; i++) {
  const e = i / LL_RES;
  LL_TABLE[i] = Math.log(Z_HIT * Math.exp(-0.5 * e * e) + Z_RAND);
}
const LL_FLOOR = Math.log(Z_RAND);
const logLikelihood = (reading: number, expected: number) => {
  const e = Math.abs(reading - expected) / (SIGMA_HIT + SIGMA_HIT_PER_PX * expected);
  return e < LL_MAX ? LL_TABLE[(e * LL_RES + 0.5) | 0] : LL_FLOOR;
};

// ---- the filter -----------------------------------------------------------------

// Process noise. Each particle carries its own dead-reckoning error velocity
// (px/s): random acceleration, damped back toward zero (an Ornstein-Uhlenbeck
// process). It's integrated every frame, so the cloud widens between readings
// even while the cursor is still, and the readings pull it back in. Its
// resting width is where the two balance, roughly sqrt(process x sensor
// noise), so the cloud keeps breathing instead of collapsing to a point.
const ERR_SIGMA = 15; // px/s: spread of the error velocity (sets how tight the cloud rests: ~12-15px rms)
const ERR_TAU = 0.8; // s: how long an error velocity persists
// Readings arrive every frame and aren't independent (sensor bias drifts
// slowly), so each frame's log-likelihood is tempered (Mcl.temper). Sets the
// pace: at 0.03 the cloud locks on in ~1.5s and rests ~30px wide (rms); lower
// is slower and wider.
// Resampled every step, not only when the effective sample size drops below
// N/2: every dot is drawn alike, so particles drifting off while their weight
// fades would visibly widen the cloud until a delayed resample snapped it
// back (a sawtooth at steady speeds). Resampling each step keeps the drawn
// cloud equal to the belief.
// No roughening (Gordon et al.'s post-resample jitter): resampling happens
// every step, and jitter proportional to the cloud's own width compounds,
// ~+20%/s when the short-range sensors aren't pinning it, so the cloud ran
// away from the cursor. Each particle's own process noise already keeps the
// copies apart.
// No continuous random-particle injection (augmented MCL): its likelihood
// trigger also fires on fast moves and odometry drift, spraying particles
// across the screen. The one real "kidnapping", the cursor leaving and
// re-entering the window, is a known event; the caller re-scatters then.

export class Mcl {
  x: Float32Array;
  y: Float32Array;
  private vx: Float32Array;
  private vy: Float32Array;
  private w: Float32Array;
  private lw: Float32Array;
  private nx: Float32Array;
  private ny: Float32Array;
  private nvx: Float32Array;
  private nvy: Float32Array;
  // How well the best particle explains the last readings: its per-beam
  // likelihood, 1 = every beam exactly as expected, ~0.05 = nothing matches.
  bestFit = 0;
  // Weighted mean and covariance of the cloud: the position estimate.
  mean = { x: 0, y: 0 };
  cov = { xx: 0, yy: 0, xy: 0 };

  // Particles in use; at most `capacity` (see setCount).
  n: number;
  // Likelihood tempering (see above) and the beams' reach: a reading at
  // maxRange means "no return", and a particle expecting a wall beyond it
  // expects that too.
  temper = 0.03;
  maxRange = Infinity;

  constructor(readonly capacity: number) {
    const n = (this.n = capacity);
    this.x = new Float32Array(n);
    this.y = new Float32Array(n);
    this.vx = new Float32Array(n);
    this.vy = new Float32Array(n);
    this.w = new Float32Array(n);
    this.lw = new Float32Array(n);
    this.nx = new Float32Array(n);
    this.ny = new Float32Array(n);
    this.nvx = new Float32Array(n);
    this.nvy = new Float32Array(n);
  }

  // Changes how many particles are in use (for adapting to slow devices).
  // Growing fills the new slots with copies of random existing particles,
  // so the belief is unchanged; shrinking keeps the first k (after a
  // resample they're an unbiased sample of the cloud).
  setCount(count: number) {
    const k = Math.max(1, Math.min(this.capacity, Math.round(count)));
    const { x, y, vx, vy, n } = this;
    for (let i = n; i < k; i++) {
      const j = (rand() * n) | 0;
      x[i] = x[j];
      y[i] = y[j];
      vx[i] = vx[j];
      vy[i] = vy[j];
    }
    this.n = k;
    this.w.fill(1 / k);
  }

  // Global localisation: no idea where the cursor is.
  scatter(width: number, height: number) {
    for (let i = 0; i < this.n; i++) {
      this.x[i] = rand() * width;
      this.y[i] = rand() * height;
      this.vx[i] = gauss() * ERR_SIGMA;
      this.vy[i] = gauss() * ERR_SIGMA;
    }
    this.w.fill(1 / this.n);
    // Spread of a uniform distribution, so anything reading the estimate
    // (e.g. fading by confidence) sees "lost" right away, before the next
    // update.
    this.mean.x = width / 2;
    this.mean.y = height / 2;
    this.cov.xx = (width * width) / 12;
    this.cov.yy = (height * height) / 12;
    this.cov.xy = 0;
  }

  // Local re-localisation: somewhere within `radius` of (cx, cy), uniformly
  // over the disc (kept on screen).
  scatterAround(cx: number, cy: number, radius: number, width: number, height: number) {
    for (let i = 0; i < this.n; i++) {
      const r = radius * Math.sqrt(rand());
      const t = rand() * 2 * Math.PI;
      this.x[i] = Math.min(width - 1, Math.max(0, cx + r * Math.cos(t)));
      this.y[i] = Math.min(height - 1, Math.max(0, cy + r * Math.sin(t)));
      this.vx[i] = gauss() * ERR_SIGMA;
      this.vy[i] = gauss() * ERR_SIGMA;
    }
    this.w.fill(1 / this.n);
    // A uniform disc's spread (see scatter).
    this.mean.x = cx;
    this.mean.y = cy;
    this.cov.xx = this.cov.yy = (radius * radius) / 4;
    this.cov.xy = 0;
  }

  // Motion update over dt seconds: the (noisy, biased) odometry delta plus
  // each particle's own drifting error velocity.
  predict(dx: number, dy: number, dt: number, width: number, height: number) {
    const decay = Math.exp(-dt / ERR_TAU);
    const kick = ERR_SIGMA * Math.sqrt(1 - decay * decay);
    const { x, y, vx, vy, n } = this;
    for (let i = 0; i < n; i++) {
      vx[i] = vx[i] * decay + gauss() * kick;
      vy[i] = vy[i] * decay + gauss() * kick;
      x[i] = Math.min(width - 1, Math.max(0, x[i] + dx + vx[i] * dt));
      y[i] = Math.min(height - 1, Math.max(0, y[i] + dy + vy[i] * dt));
    }
  }

  // Search: an extra random walk of `sd` px per particle, so a cloud that's
  // lost the cursor spreads outward from where it was until the readings
  // find it again.
  diffuse(sd: number, width: number, height: number) {
    const { x, y, n } = this;
    for (let i = 0; i < n; i++) {
      x[i] = Math.min(width - 1, Math.max(0, x[i] + gauss() * sd));
      y[i] = Math.min(height - 1, Math.max(0, y[i] + gauss() * sd));
    }
  }

  // Measurement update, then resample. `ranges[b]` is beam b's reading,
  // already capped at maxRange.
  correct(world: World, ranges: Float32Array) {
    const { x, y, w, lw, n, maxRange } = this;
    const { n: count, cos, sin } = beams;
    if (count === 0) {
      // No readings (blind): nothing to weigh or resample, but the cloud
      // moved, so the estimate still has to follow it.
      this.estimate();
      return;
    }

    let maxL = -Infinity;
    for (let i = 0; i < n; i++) {
      let l = 0;
      const px = x[i], py = y[i];
      for (let b = 0; b < count; b++) {
        l += logLikelihood(ranges[b], Math.min(maxRange, world.raycast(px, py, cos[b], sin[b])));
      }
      lw[i] = l;
      if (l > maxL) maxL = l;
    }
    this.bestFit = Math.exp(maxL / count);

    let sum = 0;
    for (let i = 0; i < n; i++) sum += w[i] *= Math.exp((lw[i] - maxL) * this.temper);
    for (let i = 0; i < n; i++) w[i] /= sum;

    this.estimate();
    this.resample();
  }

  // Weighted mean and covariance of the cloud.
  private estimate() {
    const { x, y, w, n } = this;
    let mx = 0, my = 0;
    for (let i = 0; i < n; i++) {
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
  }

  // Low-variance (systematic) resampling, O(n).
  private resample() {
    const { x, y, vx, vy, w, n, nx, ny, nvx, nvy } = this;
    const step = 1 / n;
    let u = rand() * step, c = w[0], j = 0;
    for (let i = 0; i < n; i++) {
      while (u > c && j < n - 1) c += w[++j];
      nx[i] = x[j];
      ny[i] = y[j];
      nvx[i] = vx[j];
      nvy[i] = vy[j];
      u += step;
    }

    this.x = nx; this.nx = x;
    this.y = ny; this.ny = y;
    this.vx = nvx; this.nvx = vx;
    this.vy = nvy; this.nvy = vy;
    w.fill(step);
  }
}
