// How the particle cloud is drawn: evenly spaced dots while the filter
// searches, fading out as it converges, under two rings enclosing 90% and 50%
// of the particles (highest-density regions). Draws into a canvas already
// scaled for devicePixelRatio. Other looks explored along the way (halftone,
// trails, ghosts, topo, beads...) are in git history.
//
// Performance: the cloud covers a small patch of a large canvas, so work is
// confined to it. The density grid, blur, levels and contour tracing only
// visit cells near the particles (plus cells still easing out); the trail
// layer fades, and the canvas is cleared and composited, only inside the area
// drawn in the last ~second; hidden layers (dots once converged, rings while
// fully spread) cost nothing. No per-frame allocation in the hot loops.

export type Scene = {
  vw: number;
  vh: number;
  dt: number; // s since the last draw
  n: number;
  x: Float32Array; // drawn (gliding) particle positions
  y: Float32Array;
  cov: { xx: number; yy: number; xy: number };
  fg: string;
  // Text line boxes (viewport px): the cloud is partly erased behind them.
  text: readonly { left: number; top: number; right: number; bottom: number }[];
  // Pop-ups showing right now (viewport px): the cloud is faded there like
  // behind text.
  covers: readonly { left: number; top: number; right: number; bottom: number }[];
  // Fade the rings out (the cursor is over the subdomain box).
  noRings?: boolean;
};

// Keep drawing this long after the cloud settles, so fades finish.
export const LINGER_MS = 2000;

// ---- helpers ----------------------------------------------------------------------

const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// Cloud spread: rms distance of the particles from the estimate.
const spread = (s: Scene) => Math.sqrt(s.cov.xx + s.cov.yy);

// Axis-aligned box in CSS px; empty when x0 >= x1.
type Box = { x0: number; y0: number; x1: number; y1: number };
const emptyBox = (): Box => ({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
const isEmpty = (b: Box) => b.x0 >= b.x1 || b.y0 >= b.y1;
const unionInto = (into: Box, b: Box) => {
  if (b.x0 < into.x0) into.x0 = b.x0;
  if (b.y0 < into.y0) into.y0 = b.y0;
  if (b.x1 > into.x1) into.x1 = b.x1;
  if (b.y1 > into.y1) into.y1 = b.y1;
};
// Grown to whole pixels with a margin for antialiasing, clipped to the view.
const snapBox = (b: Box, pad: number, s: Scene): Box => ({
  x0: Math.max(0, Math.floor(b.x0 - pad)),
  y0: Math.max(0, Math.floor(b.y0 - pad)),
  x1: Math.min(s.vw, Math.ceil(b.x1 + pad)),
  y1: Math.min(s.vh, Math.ceil(b.y1 + pad)),
});

// Round dot pre-rendered at 2x; drawn with drawImage per particle.
let dotSpriteCache: { key: string; canvas: HTMLCanvasElement } | null = null;
function dotSprite(color: string, radius: number) {
  const key = `${color}:${radius}`;
  if (dotSpriteCache?.key !== key) {
    const c = document.createElement("canvas");
    c.width = c.height = Math.ceil(radius * 4);
    const g = c.getContext("2d")!;
    g.fillStyle = color;
    g.beginPath();
    g.arc(c.width / 2, c.height / 2, radius * 2, 0, Math.PI * 2);
    g.fill();
    dotSpriteCache = { key, canvas: c };
  }
  return dotSpriteCache.canvas;
}

// ---- dots: Poisson-disk thinned so they sit evenly spaced ------------------------
// A particle is drawn only if no other drawn particle is within DOT_SPACING,
// so the dots spread evenly (blue noise) instead of clumping. Particles drawn
// last frame get first claim, so the set doesn't flicker as resampling
// shuffles them.

const DOT_SPACING = 7; // px
const DOT_RADIUS = 1.2; // px

class PoissonThin {
  private grid = new Int32Array(0);
  private prev = new Uint8Array(0);
  mask = new Uint8Array(0);

  constructor(private radius: number) {}

  update(s: Scene) {
    const r = this.radius, cell = r / Math.SQRT2;
    const cols = Math.ceil(s.vw / cell) + 1, rows = Math.ceil(s.vh / cell) + 1;
    const cells = cols * rows;
    if (this.grid.length < cells) this.grid = new Int32Array(cells);
    this.grid.fill(-1, 0, cells);
    if (this.mask.length !== s.n) {
      this.mask = new Uint8Array(s.n);
      this.prev = new Uint8Array(s.n);
    }
    const { grid, mask, prev } = this;
    prev.set(mask);
    mask.fill(0);
    const r2 = r * r;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < s.n; i++) {
        if (mask[i] || (pass === 0) !== (prev[i] === 1)) continue;
        const px = s.x[i], py = s.y[i];
        const cx = Math.min(cols - 1, Math.max(0, (px / cell) | 0));
        const cy = Math.min(rows - 1, Math.max(0, (py / cell) | 0));
        if (grid[cy * cols + cx] !== -1) continue;
        let ok = true;
        const yEnd = Math.min(rows - 1, cy + 2), xEnd = Math.min(cols - 1, cx + 2);
        for (let y = Math.max(0, cy - 2); ok && y <= yEnd; y++) {
          for (let x = Math.max(0, cx - 2); x <= xEnd; x++) {
            const j = grid[y * cols + x];
            if (j !== -1) {
              const ddx = s.x[j] - px, ddy = s.y[j] - py;
              if (ddx * ddx + ddy * ddy < r2) {
                ok = false;
                break;
              }
            }
          }
        }
        if (ok) {
          grid[cy * cols + cx] = i;
          mask[i] = 1;
        }
      }
    }
    return mask;
  }
}

// An offscreen layer that fades toward transparent over time, so whatever is
// drawn into it leaves a trail. It remembers where it drew over the last
// ~TRAIL_WINDOW time constants (after which a trail has faded to nothing) and
// only fades and composites inside that area.
// Two things keep faded trails from leaving ghosts (8-bit alpha: a fade of k
// per step can't lower a pixel below ~0.5/k of 255, so faint pixels get
// stuck; barely visible on the light page, plain to see on the dark one):
// - The fade is applied in steps of at least MIN_STEP (the elapsed time is
//   saved up between steps; the overall rate is unchanged), which lowers the
//   level pixels can get stuck at to under 1%.
// - Dots go into one of two buffers, switching every GENERATION; a buffer is
//   cleared outright before it takes dots again, so whatever got stuck in it
//   is gone within two generations, and can't reappear when the region grows
//   back over an old spot.
const TRAIL_WINDOW = 8; // time constants
const MIN_STEP = 0.2; // smallest fade applied at once
const GENERATION = 1; // s per buffer

class TrailLayer {
  private canvases: HTMLCanvasElement[] = [];
  private ctxs: CanvasRenderingContext2D[] = [];
  private current = 0;
  private switchedAt = 0;
  private pending = 0; // s of fade saved up
  private lastDraw = 0;
  private history: (Box & { t: number })[] = [];
  readonly region = emptyBox();

  constructor(private tau: number) {}

  // The area holding trails that haven't fully faded yet.
  private updateRegion(now: number) {
    const keep = now - this.tau * TRAIL_WINDOW * 1000;
    while (this.history.length && this.history[0].t < keep) this.history.shift();
    Object.assign(this.region, emptyBox());
    for (const b of this.history) unionInto(this.region, b);
  }

  hasTrails(now: number) {
    this.updateRegion(now);
    return !isEmpty(this.region);
  }

  private clear(i: number, s: Scene) {
    this.ctxs[i].clearRect(0, 0, s.vw, s.vh);
  }

  // Fades the buffers by this frame's dt inside the trail region and returns
  // the context to draw into. Starts fresh after a pause so no stale trails
  // reappear.
  begin(main: CanvasRenderingContext2D, s: Scene, now: number) {
    const { width, height } = main.canvas;
    if (!this.canvases.length || this.canvases[0].width !== width || this.canvases[0].height !== height) {
      this.canvases = [0, 1].map(() => {
        const c = document.createElement("canvas");
        c.width = width;
        c.height = height;
        return c;
      });
      this.ctxs = this.canvases.map((c) => c.getContext("2d")!);
      this.history = [];
      this.switchedAt = now;
    }
    for (const ctx of this.ctxs) ctx.setTransform(main.getTransform());
    if (now - this.lastDraw > 500) {
      this.clear(0, s);
      this.clear(1, s);
      this.history = [];
      this.pending = 0;
      this.switchedAt = now;
    }
    this.lastDraw = now;
    if (now - this.switchedAt > GENERATION * 1000) {
      this.current = 1 - this.current;
      this.clear(this.current, s);
      this.switchedAt = now;
    }
    this.updateRegion(now);
    this.pending += s.dt;
    const k = ease(this.pending, this.tau);
    if (k >= MIN_STEP && !isEmpty(this.region)) {
      const r = this.region;
      for (const ctx of this.ctxs) {
        ctx.globalCompositeOperation = "destination-out";
        ctx.globalAlpha = k;
        ctx.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
        ctx.globalCompositeOperation = "source-over";
        ctx.globalAlpha = 1;
      }
      this.pending = 0;
    }
    return this.ctxs[this.current];
  }

  // Records the area drawn this frame.
  mark(box: Box, now: number) {
    if (isEmpty(box)) return;
    this.history.push({ ...box, t: now });
    unionInto(this.region, box);
  }

  // Copies the trail region of both buffers onto the main canvas.
  composite(main: CanvasRenderingContext2D, dpr: number) {
    const r = this.region;
    if (!this.canvases.length || isEmpty(r)) return;
    main.globalAlpha = 1;
    for (const c of this.canvases) {
      main.drawImage(
        c,
        r.x0 * dpr, r.y0 * dpr, (r.x1 - r.x0) * dpr, (r.y1 - r.y0) * dpr,
        r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0
      );
    }
  }
}

const dotsLayer = new TrailLayer(0.12);
let fadeShown = 1;
const FADE_HIDDEN_BELOW = 60;
const FADE_FULL_ABOVE = 200;
function confidenceFade(s: Scene) {
  const target = smoothstep(FADE_HIDDEN_BELOW, FADE_FULL_ABOVE, spread(s));
  // Reappear instantly (e.g. on a click's rescatter); fade out gently.
  fadeShown = target > fadeShown ? target : fadeShown + (target - fadeShown) * ease(s.dt, 0.35);
  return fadeShown;
}
const dotsThin = new PoissonThin(DOT_SPACING);

// ---- density field ------------------------------------------------------------------
// Particle counts on a coarse grid, blurred (two box passes ~ Gaussian) and
// eased over time so the rings move smoothly instead of popping as particles
// cross cell borders. Only the region around the particles, plus cells still
// easing back to zero, is touched each frame.

class DensityField {
  cols = 0;
  rows = 0;
  shown = new Float32Array(0);
  // Region processed by the last update, in cells (inclusive).
  rx0 = 0;
  ry0 = 0;
  rx1 = -1;
  ry1 = -1;
  private target = new Float32Array(0);
  private tmp = new Float32Array(0);
  private cellOf = new Int32Array(0);
  // Bounding box of cells where `shown` is still non-zero (inclusive).
  private ax0 = 0;
  private ay0 = 0;
  private ax1 = -1;
  private ay1 = -1;

  constructor(readonly cell: number, private blur: number, private tau: number) {}

  update(s: Scene) {
    const { cell } = this;
    const cols = Math.ceil(s.vw / cell) + 1, rows = Math.ceil(s.vh / cell) + 1;
    if (cols !== this.cols || rows !== this.rows) {
      this.cols = cols;
      this.rows = rows;
      this.target = new Float32Array(cols * rows);
      this.shown = new Float32Array(cols * rows);
      this.tmp = new Float32Array(cols * rows);
      this.ax1 = this.ay1 = -1;
    }
    if (this.cellOf.length !== s.n) this.cellOf = new Int32Array(s.n);
    const { target, shown, tmp, cellOf } = this;

    // Which cell each particle is in, and their bounding box.
    let bx0 = cols, by0 = rows, bx1 = -1, by1 = -1;
    for (let i = 0; i < s.n; i++) {
      const cx = Math.min(cols - 1, Math.max(0, (s.x[i] / cell) | 0));
      const cy = Math.min(rows - 1, Math.max(0, (s.y[i] / cell) | 0));
      cellOf[i] = cy * cols + cx;
      if (cx < bx0) bx0 = cx;
      if (cx > bx1) bx1 = cx;
      if (cy < by0) by0 = cy;
      if (cy > by1) by1 = cy;
    }
    // Region: the particles grown by the blur's reach, plus anything still
    // easing out.
    const m = 2 * this.blur + 1;
    let rx0 = bx0 - m, ry0 = by0 - m, rx1 = bx1 + m, ry1 = by1 + m;
    if (this.ax1 >= this.ax0) {
      rx0 = Math.min(rx0, this.ax0);
      ry0 = Math.min(ry0, this.ay0);
      rx1 = Math.max(rx1, this.ax1);
      ry1 = Math.max(ry1, this.ay1);
    }
    rx0 = Math.max(0, rx0);
    ry0 = Math.max(0, ry0);
    rx1 = Math.min(cols - 1, rx1);
    ry1 = Math.min(rows - 1, ry1);
    this.rx0 = rx0;
    this.ry0 = ry0;
    this.rx1 = rx1;
    this.ry1 = ry1;
    if (rx1 < rx0 || ry1 < ry0) return;

    for (let y = ry0; y <= ry1; y++) target.fill(0, y * cols + rx0, y * cols + rx1 + 1);
    for (let i = 0; i < s.n; i++) target[cellOf[i]]++;

    // Box blur as running sums: O(1) per cell whatever the radius. Cells
    // outside the region are zero, so the window just stops at its edges.
    const r = this.blur, norm = 1 / (2 * r + 1);
    for (let pass = 0; r > 0 && pass < 2; pass++) {
      for (let y = ry0; y <= ry1; y++) {
        const row = y * cols;
        let sum = 0;
        for (let x = rx0; x <= Math.min(rx1, rx0 + r - 1); x++) sum += target[row + x];
        for (let x = rx0; x <= rx1; x++) {
          if (x + r <= rx1) sum += target[row + x + r];
          tmp[row + x] = sum * norm;
          if (x - r >= rx0) sum -= target[row + x - r];
        }
      }
      for (let x = rx0; x <= rx1; x++) {
        let sum = 0;
        for (let y = ry0; y <= Math.min(ry1, ry0 + r - 1); y++) sum += tmp[y * cols + x];
        for (let y = ry0; y <= ry1; y++) {
          if (y + r <= ry1) sum += tmp[(y + r) * cols + x];
          target[y * cols + x] = sum * norm;
          if (y - r >= ry0) sum -= tmp[(y - r) * cols + x];
        }
      }
    }

    // Ease toward the new counts; track where anything is left.
    const k = ease(s.dt, this.tau);
    let ax0 = cols, ay0 = rows, ax1 = -1, ay1 = -1;
    for (let y = ry0; y <= ry1; y++) {
      const row = y * cols;
      for (let x = rx0; x <= rx1; x++) {
        const c = row + x;
        let v = shown[c] + (target[c] - shown[c]) * k;
        if (v < 1e-3) v = 0;
        shown[c] = v;
        if (v > 0) {
          if (x < ax0) ax0 = x;
          if (x > ax1) ax1 = x;
          if (y < ay0) ay0 = y;
          if (y > ay1) ay1 = y;
        }
      }
    }
    this.ax0 = ax0;
    this.ay0 = ay0;
    this.ax1 = ax1;
    this.ay1 = ay1;
  }

  // Drops everything (while the rings are hidden there's nothing to keep).
  reset() {
    for (let y = Math.max(0, this.ay0); y <= this.ay1; y++) {
      this.shown.fill(0, y * this.cols + this.ax0, y * this.cols + this.ax1 + 1);
    }
    this.ax1 = this.ay1 = -1;
    this.rx1 = this.ry1 = -1;
  }

  max() {
    let max = 0;
    for (let y = this.ry0; y <= this.ry1; y++) {
      const row = y * this.cols;
      for (let x = this.rx0; x <= this.rx1; x++) if (this.shown[row + x] > max) max = this.shown[row + x];
    }
    return max;
  }
}

// ---- probability rings -----------------------------------------------------------

const field = new DensityField(6, 2, 0.15);

// Density levels enclosing the given shares of all particles, densest cells
// first (highest-density regions). Histogram, not a sort: O(cells).
const HIST = 512;
const hist = new Float64Array(HIST);
const levels = [0, 0];
function massLevels(outerShare: number, innerShare: number) {
  const max = field.max();
  if (max <= 0) {
    levels[0] = levels[1] = Infinity;
    return levels;
  }
  hist.fill(0);
  let total = 0;
  const scale = HIST / max;
  for (let y = field.ry0; y <= field.ry1; y++) {
    const row = y * field.cols;
    for (let x = field.rx0; x <= field.rx1; x++) {
      const v = field.shown[row + x];
      if (v <= 0) continue;
      hist[Math.min(HIST - 1, (v * scale) | 0)] += v;
      total += v;
    }
  }
  const shares = [outerShare, innerShare];
  for (let l = 0; l < 2; l++) {
    let acc = 0;
    levels[l] = 0;
    for (let b = HIST - 1; b >= 0; b--) {
      acc += hist[b];
      if (acc >= shares[l] * total) {
        levels[l] = b / scale;
        break;
      }
    }
  }
  return levels;
}

// Marching squares over the field region, adding the contour at `level` to
// the current path. Segments are joined into polylines by the grid edge each
// endpoint sits on (every edge point is shared by at most two segments), so
// the path is continuous lines rather than thousands of loose dashes. Grows
// `box` to cover what it drew.
//
// Edge pairs per case; edges 0 top, 1 right, 2 bottom, 3 left.
const MS: number[][] = [
  [], [3, 2], [2, 1], [3, 1], [0, 1], [0, 3, 2, 1], [0, 2], [0, 3],
  [0, 3], [0, 2], [0, 1, 2, 3], [0, 1], [3, 1], [2, 1], [3, 2], [],
];
const ptIndex = new Map<number, number>(); // edge id -> point index
const ptX: number[] = [];
const ptY: number[] = [];
const segA: number[] = [];
const segB: number[] = [];
const touch1 = new Map<number, number>(); // edge id -> first segment
const touch2 = new Map<number, number>(); // edge id -> second segment
let used = new Uint8Array(0);
const fwd: number[] = [];
const back: number[] = [];

function traceContour(ctx: CanvasRenderingContext2D, level: number, box: Box) {
  const { cols, rows, shown, cell } = field;
  const h = cell / 2;
  ptIndex.clear();
  touch1.clear();
  touch2.clear();
  ptX.length = ptY.length = segA.length = segB.length = 0;

  const edgeId = (x: number, y: number, e: number) =>
    e === 0 ? (y * cols + x) * 2 : e === 2 ? ((y + 1) * cols + x) * 2 : e === 3 ? (y * cols + x) * 2 + 1 : (y * cols + x + 1) * 2 + 1;
  const addPoint = (id: number, x: number, y: number, e: number, a: number, b: number, c: number, d: number) => {
    if (ptIndex.has(id)) return;
    const x0 = x * cell + h, y0 = y * cell + h;
    let px: number, py: number;
    if (e === 0) { px = x0 + ((level - a) / (b - a || 1e-6)) * cell; py = y0; }
    else if (e === 1) { px = x0 + cell; py = y0 + ((level - b) / (c - b || 1e-6)) * cell; }
    else if (e === 2) { px = x0 + ((level - d) / (c - d || 1e-6)) * cell; py = y0 + cell; }
    else { px = x0; py = y0 + ((level - a) / (d - a || 1e-6)) * cell; }
    ptIndex.set(id, ptX.length);
    ptX.push(px);
    ptY.push(py);
  };
  const link = (id: number, seg: number) => {
    if (touch1.has(id)) touch2.set(id, seg);
    else touch1.set(id, seg);
  };

  // One cell beyond the region on each side, so loops close.
  const x0 = Math.max(0, field.rx0 - 1), x1 = Math.min(cols - 2, field.rx1);
  const y0 = Math.max(0, field.ry0 - 1), y1 = Math.min(rows - 2, field.ry1);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const a = shown[y * cols + x], b = shown[y * cols + x + 1];
      const c = shown[(y + 1) * cols + x + 1], d = shown[(y + 1) * cols + x];
      const edges = MS[(a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0)];
      for (let e = 0; e < edges.length; e += 2) {
        const ida = edgeId(x, y, edges[e]), idb = edgeId(x, y, edges[e + 1]);
        addPoint(ida, x, y, edges[e], a, b, c, d);
        addPoint(idb, x, y, edges[e + 1], a, b, c, d);
        const seg = segA.length;
        segA.push(ida);
        segB.push(idb);
        link(ida, seg);
        link(idb, seg);
      }
    }
  }

  const nseg = segA.length;
  if (used.length < nseg) used = new Uint8Array(Math.max(nseg, used.length * 2));
  used.fill(0, 0, nseg);
  const other = (seg: number, id: number) => (segA[seg] === id ? segB[seg] : segA[seg]);
  const nextSeg = (id: number) => {
    const s1 = touch1.get(id);
    if (s1 !== undefined && !used[s1]) return s1;
    const s2 = touch2.get(id);
    if (s2 !== undefined && !used[s2]) return s2;
    return -1;
  };
  const lineTo = (id: number) => {
    const p = ptIndex.get(id)!;
    const px = ptX[p], py = ptY[p];
    ctx.lineTo(px, py);
    if (px < box.x0) box.x0 = px;
    if (px > box.x1) box.x1 = px;
    if (py < box.y0) box.y0 = py;
    if (py > box.y1) box.y1 = py;
  };

  for (let seg = 0; seg < nseg; seg++) {
    if (used[seg]) continue;
    used[seg] = 1;
    // Walk forward from this segment, then (unless it closed into a loop)
    // backward from its other end.
    fwd.length = back.length = 0;
    fwd.push(segA[seg], segB[seg]);
    for (let s = nextSeg(fwd[fwd.length - 1]); s !== -1; s = nextSeg(fwd[fwd.length - 1])) {
      used[s] = 1;
      fwd.push(other(s, fwd[fwd.length - 1]));
    }
    const closed = fwd[fwd.length - 1] === fwd[0];
    if (!closed) {
      let end = fwd[0];
      for (let s = nextSeg(end); s !== -1; s = nextSeg(end)) {
        used[s] = 1;
        end = other(s, end);
        back.push(end);
      }
    }
    // Draw: the backward part reversed, then the forward part.
    const first = back.length ? back[back.length - 1] : fwd[0];
    const p = ptIndex.get(first)!;
    ctx.moveTo(ptX[p], ptY[p]);
    for (let k = back.length - 2; k >= 0; k--) lineTo(back[k]);
    if (back.length) lineTo(fwd[0]);
    for (let k = 1; k < fwd.length - (closed ? 1 : 0); k++) lineTo(fwd[k]);
    if (closed) ctx.closePath();
  }
}

// The rings always exist, so a fully spread cloud (~490px rms on a 1440x900
// screen) would trace pure noise: they stay hidden above ~400px and are fully
// in below ~250px.
const PROB_HIDDEN_ABOVE = 400; // px rms
const PROB_FULL_BELOW = 250;
const PROB_FADE_IN = 0.35; // s
let ringsShown = 0;

function strokeRing(ctx: CanvasRenderingContext2D, s: Scene, level: number, alpha: number, box: Box) {
  if (alpha <= 0.01 || !isFinite(level)) return;
  ctx.lineWidth = 1.25;
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.strokeStyle = s.fg;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  traceContour(ctx, level, box);
  ctx.stroke();
}

// ---- draw -------------------------------------------------------------------------

// What was on the main canvas last frame, so only that (and this frame's
// area) gets cleared.
let lastDrawn = emptyBox();

export function drawCloud(ctx: CanvasRenderingContext2D, s: Scene) {
  const now = performance.now();
  const dpr = ctx.getTransform().a || 1;

  // Dots into the trail layer, skipped once they've faded and their trails
  // are gone.
  const dotAlpha = 0.4 * confidenceFade(s);
  const showDots = dotAlpha > 0.004;
  let layerBox = emptyBox();
  if (showDots || dotsLayer.hasTrails(now)) {
    const layer = dotsLayer.begin(ctx, s, now);
    if (showDots) {
      const mask = dotsThin.update(s);
      const sprite = dotSprite(s.fg, DOT_RADIUS);
      const size = DOT_RADIUS * 2;
      const drawn = emptyBox();
      layer.globalAlpha = dotAlpha;
      for (let i = 0; i < s.n; i++) {
        if (!mask[i]) continue;
        const x = s.x[i], y = s.y[i];
        layer.drawImage(sprite, x - DOT_RADIUS, y - DOT_RADIUS, size, size);
        if (x < drawn.x0) drawn.x0 = x;
        if (x > drawn.x1) drawn.x1 = x;
        if (y < drawn.y0) drawn.y0 = y;
        if (y > drawn.y1) drawn.y1 = y;
      }
      dotsLayer.mark(snapBox(drawn, DOT_RADIUS + 2, s), now);
    }
    layerBox = { ...dotsLayer.region };
  }

  // Ring visibility; the density field only runs while they can show.
  const target = s.noRings ? 0 : 1 - smoothstep(PROB_FULL_BELOW, PROB_HIDDEN_ABOVE, spread(s));
  // Vanish instantly on a rescatter; fade in as the cloud tightens (and in
  // and out over the subdomain box).
  ringsShown =
    target < ringsShown && !s.noRings ? target : ringsShown + (target - ringsShown) * ease(s.dt, PROB_FADE_IN);
  // They stay up while the cursor rests (the loop stops after LINGER_MS and
  // the last frame holds; scrolling or a pop-up wakes it to redraw).
  const ringAlpha = ringsShown;
  const showRings = ringAlpha > 0.01 || target > 0;
  if (showRings) field.update(s);
  else field.reset();

  // Clear only what was drawn last frame plus this frame's dots, then
  // composite. The rings' extent isn't known until they're traced, so the
  // field region (which contains them) stands in for it.
  const ringBox = emptyBox();
  if (showRings && field.rx1 >= field.rx0) {
    const c = field.cell;
    unionInto(ringBox, snapBox({ x0: field.rx0 * c, y0: field.ry0 * c, x1: (field.rx1 + 2) * c, y1: (field.ry1 + 2) * c }, 2, s));
  }
  const clear = emptyBox();
  unionInto(clear, lastDrawn);
  unionInto(clear, layerBox);
  unionInto(clear, ringBox);
  if (!isEmpty(clear)) ctx.clearRect(clear.x0, clear.y0, clear.x1 - clear.x0, clear.y1 - clear.y0);
  dotsLayer.composite(ctx, dpr);

  // Rings around the 90% and 50% regions.
  const drawnRings = emptyBox();
  if (showRings) {
    const [outer, inner] = massLevels(0.9, 0.5);
    strokeRing(ctx, s, outer, 0.35 * ringAlpha, drawnRings);
    strokeRing(ctx, s, inner, 0.8 * ringAlpha, drawnRings);
  }

  lastDrawn = emptyBox();
  unionInto(lastDrawn, layerBox);
  if (!isEmpty(drawnRings)) unionInto(lastDrawn, snapBox(drawnRings, 2, s));

  // Open pop-ups (tooltips, link previews) count as text: the cloud is faded
  // over them the same amount, in one pass so it doesn't fade twice where a
  // pop-up sits on top of text.
  knockOut(ctx, s.covers.length ? [...s.text, ...s.covers] : s.text, KNOCKOUT_STRENGTH, KNOCKOUT_PAD, dpr, lastDrawn);
}

// ---- text knockout ----------------------------------------------------------------
// The canvas sits above the whole page (so the cloud shows over photos and
// video), but text should read as lying on top of it. The page scrolls inside
// one transformed container, which flattens it into a single layer, so the
// canvas can't be slotted between media and text; instead the cloud is
// partly erased behind every line of text, with feathered edges.
//
// Feathering uses the shadow trick: the boxes are drawn far off-canvas and
// only their blurred shadow lands on the text, in one fill. Shadow offset and
// blur are in device pixels (they ignore the canvas transform).

const KNOCKOUT_STRENGTH = 0.6; // share of the cloud erased behind text
const KNOCKOUT_PAD = 6; // px around each line box
const KNOCKOUT_FEATHER = 10; // px of soft edge
const OFFSCREEN = 10000; // px

function knockOut(
  ctx: CanvasRenderingContext2D,
  rects: Scene["text"],
  strength: number,
  pad: number,
  dpr: number,
  region: Box
) {
  if (isEmpty(region) || rects.length === 0) return;
  const reach = pad + KNOCKOUT_FEATHER * 2;
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.globalAlpha = strength;
  ctx.fillStyle = "#000";
  ctx.shadowColor = "#000";
  ctx.shadowBlur = KNOCKOUT_FEATHER * dpr;
  ctx.shadowOffsetX = OFFSCREEN * dpr;
  ctx.beginPath();
  let any = false;
  for (const r of rects) {
    // Only lines near what's actually drawn.
    if (r.right + reach < region.x0 || r.left - reach > region.x1 || r.bottom + reach < region.y0 || r.top - reach > region.y1) continue;
    ctx.rect(r.left - pad - OFFSCREEN, r.top - pad, r.right - r.left + pad * 2, r.bottom - r.top + pad * 2);
    any = true;
  }
  if (any) ctx.fill();
  ctx.restore();
}
