// Monte Carlo localisation of the robot: each particle is a full pose guess
// (x, y, heading). Motion comes from the robot's (noisy) wheel odometry, in
// its own frame; readings from three range sensors fixed to the robot, so
// they turn with it. Same beam model and tempering as the cursor filter;
// resampled every step, systematic.

import { World, gauss, logLikelihood, rand, TEMPER } from "../particle-filter/mcl";

// Sensor directions relative to the robot's heading.
export const SENSOR_ANGLES = [0, (2 * Math.PI) / 3, (-2 * Math.PI) / 3];

// Odometry noise per particle: relative to the motion, plus a floor.
const DS_REL = 0.06, DS_ABS = 0.25; // px per step
const DTH_REL = 0.1, DTH_ABS = 0.004; // rad per step

export class PoseFilter {
  n: number;
  x: Float32Array;
  y: Float32Array;
  th: Float32Array;
  private w: Float32Array;
  private lw: Float32Array;
  private nx: Float32Array;
  private ny: Float32Array;
  private nth: Float32Array;
  bestFit = 0;
  mean = { x: 0, y: 0, th: 0 };
  cov = { xx: 0, yy: 0, xy: 0 };

  constructor(readonly capacity: number) {
    this.n = capacity;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.th = new Float32Array(capacity);
    this.w = new Float32Array(capacity);
    this.lw = new Float32Array(capacity);
    this.nx = new Float32Array(capacity);
    this.ny = new Float32Array(capacity);
    this.nth = new Float32Array(capacity);
  }

  // Known starting pose (with a little spread).
  init(x: number, y: number, th: number, spread = 4) {
    for (let i = 0; i < this.n; i++) {
      this.x[i] = x + gauss() * spread;
      this.y[i] = y + gauss() * spread;
      this.th[i] = th + gauss() * 0.05;
    }
    this.w.fill(1 / this.n);
    this.estimate();
  }

  // No idea where it is: anywhere on the page, facing anywhere.
  scatter(width: number, height: number) {
    for (let i = 0; i < this.n; i++) {
      this.x[i] = rand() * width;
      this.y[i] = rand() * height;
      this.th[i] = rand() * Math.PI * 2;
    }
    this.w.fill(1 / this.n);
    this.estimate();
  }

  diffuse(sd: number, width: number, height: number) {
    for (let i = 0; i < this.n; i++) {
      this.x[i] = Math.min(width - 1, Math.max(0, this.x[i] + gauss() * sd));
      this.y[i] = Math.min(height - 1, Math.max(0, this.y[i] + gauss() * sd));
      this.th[i] += gauss() * 0.3;
    }
  }

  setCount(count: number) {
    const k = Math.max(1, Math.min(this.capacity, Math.round(count)));
    for (let i = this.n; i < k; i++) {
      const j = (rand() * this.n) | 0;
      this.x[i] = this.x[j];
      this.y[i] = this.y[j];
      this.th[i] = this.th[j];
    }
    this.n = k;
    this.w.fill(1 / k);
  }

  // Motion update from odometry: drove ds forward and turned dth.
  predict(ds: number, dth: number, width: number, height: number) {
    const { x, y, th, n } = this;
    const sdS = DS_ABS + DS_REL * Math.abs(ds);
    const sdT = DTH_ABS + DTH_REL * Math.abs(dth);
    for (let i = 0; i < n; i++) {
      const dsi = ds + gauss() * sdS;
      const dti = dth + gauss() * sdT;
      const mid = th[i] + dti / 2;
      x[i] = Math.min(width - 1, Math.max(0, x[i] + dsi * Math.cos(mid)));
      y[i] = Math.min(height - 1, Math.max(0, y[i] + dsi * Math.sin(mid)));
      th[i] += dti;
    }
  }

  // Measurement update + resample. ranges[b] is sensor b's reading.
  correct(world: World, ranges: Float32Array, valid: Uint8Array) {
    const { x, y, th, w, lw, n } = this;
    let beams = 0;
    for (let b = 0; b < SENSOR_ANGLES.length; b++) beams += valid[b];
    if (beams === 0) {
      this.estimate();
      return;
    }
    let maxL = -Infinity;
    for (let i = 0; i < n; i++) {
      let l = 0;
      for (let b = 0; b < SENSOR_ANGLES.length; b++) {
        if (!valid[b]) continue;
        const a = th[i] + SENSOR_ANGLES[b];
        l += logLikelihood(ranges[b], world.raycast(x[i], y[i], Math.cos(a), Math.sin(a)));
      }
      lw[i] = l;
      if (l > maxL) maxL = l;
    }
    this.bestFit = Math.exp(maxL / beams);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += w[i] *= Math.exp((lw[i] - maxL) * TEMPER);
    for (let i = 0; i < n; i++) w[i] /= sum;
    this.estimate();
    this.resample();
  }

  private estimate() {
    const { x, y, th, w, n } = this;
    let mx = 0, my = 0, sc = 0, ss = 0;
    for (let i = 0; i < n; i++) {
      mx += w[i] * x[i];
      my += w[i] * y[i];
      sc += w[i] * Math.cos(th[i]);
      ss += w[i] * Math.sin(th[i]);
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
    this.mean.th = Math.atan2(ss, sc);
    this.cov.xx = sxx;
    this.cov.yy = syy;
    this.cov.xy = sxy;
  }

  private resample() {
    const { x, y, th, w, n, nx, ny, nth } = this;
    const step = 1 / n;
    let u = rand() * step, c = w[0], j = 0;
    for (let i = 0; i < n; i++) {
      while (u > c && j < n - 1) c += w[++j];
      nx[i] = x[j];
      ny[i] = y[j];
      nth[i] = th[j];
      u += step;
    }
    this.x = nx; this.nx = x;
    this.y = ny; this.ny = y;
    this.th = nth; this.nth = th;
    w.fill(step);
  }
}
