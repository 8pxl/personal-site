// How the particle cloud is drawn: evenly spaced dots while the filter
// searches, fading out as it converges, under two rings enclosing 90% and 50%
// of the particles (highest-density regions). Draws into a canvas already
// scaled for devicePixelRatio. Other looks explored along the way (halftone,
// trails, ghosts, topo, beads...) are in git history.

export type Scene = {
  vw: number;
  vh: number;
  dt: number; // s since the last draw
  n: number;
  x: Float32Array; // drawn (gliding) particle positions
  y: Float32Array;
  cov: { xx: number; yy: number; xy: number };
  fg: string;
};

// Keep drawing this long after the cloud settles, so fades finish.
export const LINGER_MS = 1500;

// ---- helpers ----------------------------------------------------------------------

const ease = (dt: number, tau: number) => 1 - Math.exp(-dt / tau);
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// Cloud spread: rms distance of the particles from the estimate.
const spread = (s: Scene) => Math.sqrt(s.cov.xx + s.cov.yy);

const sprites = new Map<string, HTMLCanvasElement>();

// Round dot pre-rendered at 2x; drawn with drawImage per particle.
function dotSprite(color: string, radius: number) {
  const key = `${color}:${radius}`;
  let c = sprites.get(key);
  if (!c) {
    c = document.createElement("canvas");
    c.width = c.height = Math.ceil(radius * 4);
    const g = c.getContext("2d")!;
    g.fillStyle = color;
    g.beginPath();
    g.arc(c.width / 2, c.height / 2, radius * 2, 0, Math.PI * 2);
    g.fill();
    sprites.set(key, c);
  }
  return c;
}

function drawDots(ctx: CanvasRenderingContext2D, s: Scene, color: string, radius: number, mask: Uint8Array) {
  const sprite = dotSprite(color, radius);
  const size = radius * 2;
  for (let i = 0; i < s.n; i++) {
    if (mask[i]) ctx.drawImage(sprite, s.x[i] - radius, s.y[i] - radius, size, size);
  }
}

// Even spacing: Poisson-disk thinning. A particle is drawn only if no other
// drawn particle is within `radius`, so the dots spread out evenly (blue
// noise) instead of clumping and leaving gaps like a random sprinkle.
const DOT_SPACING = 7; // px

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
        for (let y = Math.max(0, cy - 2); ok && y <= Math.min(rows - 1, cy + 2); y++) {
          for (let x = Math.max(0, cx - 2); x <= Math.min(cols - 1, cx + 2); x++) {
            const j = grid[y * cols + x];
            if (j !== -1 && (s.x[j] - px) ** 2 + (s.y[j] - py) ** 2 < r2) {
              ok = false;
              break;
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

// An offscreen layer that fades toward transparent each frame: whatever is
// drawn into it becomes a trail. The main canvas is cleared every frame, the
// layer composited in, and crisp extras drawn on top.
class TrailLayer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private lastDraw = 0;

  constructor(private tau: number) {}

  // Returns the layer's context, faded by this frame's dt. Starts fresh after
  // a pause (e.g. switching to this renderer) so no stale trails reappear.
  begin(main: CanvasRenderingContext2D, s: Scene) {
    const now = performance.now();
    const stale = now - this.lastDraw > 500;
    this.lastDraw = now;
    const { width, height } = main.canvas;
    if (!this.canvas || this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas = document.createElement("canvas");
      this.canvas.width = width;
      this.canvas.height = height;
      this.ctx = this.canvas.getContext("2d")!;
    }
    const ctx = this.ctx!;
    ctx.setTransform(main.getTransform());
    if (stale) {
      ctx.clearRect(0, 0, s.vw, s.vh);
    } else {
      ctx.globalCompositeOperation = "destination-out";
      ctx.globalAlpha = ease(s.dt, this.tau);
      ctx.fillRect(0, 0, s.vw, s.vh);
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.globalAlpha = 1;
    return ctx;
  }

  end(main: CanvasRenderingContext2D, s: Scene) {
    main.clearRect(0, 0, s.vw, s.vh);
    main.globalAlpha = 1;
    main.drawImage(this.canvas!, 0, 0, s.vw, s.vh);
  }
}

// Particle counts on a coarse grid, eased over time so dots/contours grow and
// shrink smoothly instead of popping as particles cross cell borders.
class DensityField {
  cols = 0;
  rows = 0;
  shown = new Float32Array(0);
  private target = new Float32Array(0);
  private tmp = new Float32Array(0);

  // `tau` eases cells up; `releaseTau` (defaults to tau) eases them back
  // down. A long release leaves a wake where the cloud has been.
  constructor(readonly cell: number, private blur = 0, private tau = 0.12, private releaseTau = tau) {}

  update(s: Scene) {
    const { cell } = this;
    const cols = (this.cols = Math.ceil(s.vw / cell) + 1);
    const rows = (this.rows = Math.ceil(s.vh / cell) + 1);
    const cells = cols * rows;
    if (this.target.length !== cells) {
      this.target = new Float32Array(cells);
      this.shown = new Float32Array(cells);
      this.tmp = new Float32Array(cells);
    }
    const { target, shown, tmp } = this;
    target.fill(0);
    for (let i = 0; i < s.n; i++) {
      const cx = Math.min(cols - 1, Math.max(0, (s.x[i] / cell) | 0));
      const cy = Math.min(rows - 1, Math.max(0, (s.y[i] / cell) | 0));
      target[cy * cols + cx]++;
    }
    // Separable box blur, twice (~Gaussian), for smooth contours.
    const r = this.blur;
    for (let pass = 0; r > 0 && pass < 2; pass++) {
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          let sum = 0;
          for (let k = -r; k <= r; k++) sum += target[y * cols + Math.min(cols - 1, Math.max(0, x + k))];
          tmp[y * cols + x] = sum / (2 * r + 1);
        }
      }
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          let sum = 0;
          for (let k = -r; k <= r; k++) sum += tmp[Math.min(rows - 1, Math.max(0, y + k)) * cols + x];
          target[y * cols + x] = sum / (2 * r + 1);
        }
      }
    }
    const up = ease(s.dt, this.tau), down = ease(s.dt, this.releaseTau);
    for (let c = 0; c < cells; c++) {
      const d = target[c] - shown[c];
      shown[c] += d * (d > 0 ? up : down);
    }
  }
}

// ---- dots -------------------------------------------------------------------------

// Dots: hidden once the cloud is under ~60px rms (locked on reads ~30-50px),
// fully visible from ~200px (searching).
let fadeShown = 1;
const FADE_HIDDEN_BELOW = 60;
const FADE_FULL_ABOVE = 200;
function confidenceFade(s: Scene) {
  const target = smoothstep(FADE_HIDDEN_BELOW, FADE_FULL_ABOVE, spread(s));
  // Reappear instantly (e.g. on a click's rescatter); fade out gently.
  fadeShown = target > fadeShown ? target : fadeShown + (target - fadeShown) * ease(s.dt, 0.35);
  return fadeShown;
}
const dotsLayer = new TrailLayer(0.12);
const dotsThin = new PoissonThin(DOT_SPACING);

// ---- probability rings -----------------------------------------------------------

const contourField = new DensityField(6, 2, 0.15);
// Marching-squares edge pairs per case; edges 0 top, 1 right, 2 bottom, 3 left.
const MS: number[][] = [
  [], [3, 2], [2, 1], [3, 1], [0, 1], [0, 3, 2, 1], [0, 2], [0, 3],
  [0, 3], [0, 2], [0, 1, 2, 3], [0, 1], [3, 1], [2, 1], [3, 2], [],
];

// Marching squares emits loose segments; they're joined into polylines by the
// grid edge each endpoint sits on.
type Chain = { pts: number[]; closed: boolean };

function contourChains(level: number): Chain[] {
  const { cols, rows, shown, cell } = contourField;
  const h = cell / 2;
  // Endpoint ids: horizontal grid edges even, vertical odd.
  const edgeId = (x: number, y: number, e: number) =>
    e === 0 ? (y * cols + x) * 2 : e === 2 ? ((y + 1) * cols + x) * 2 : e === 3 ? (y * cols + x) * 2 + 1 : (y * cols + x + 1) * 2 + 1;
  const pos = new Map<number, [number, number]>();
  const segA: number[] = [], segB: number[] = [];
  const touching = new Map<number, number[]>();
  const link = (id: number, seg: number) => {
    const list = touching.get(id);
    if (list) list.push(seg);
    else touching.set(id, [seg]);
  };
  for (let y = 0; y < rows - 1; y++) {
    for (let x = 0; x < cols - 1; x++) {
      const a = shown[y * cols + x], b = shown[y * cols + x + 1];
      const c = shown[(y + 1) * cols + x + 1], d = shown[(y + 1) * cols + x];
      const edges = MS[(a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0)];
      for (let e = 0; e < edges.length; e += 2) {
        for (const edge of [edges[e], edges[e + 1]]) {
          const id = edgeId(x, y, edge);
          if (pos.has(id)) continue;
          const t = (u: number, v: number) => (level - u) / (v - u || 1e-6);
          const x0 = x * cell + h, y0 = y * cell + h;
          pos.set(id,
            edge === 0 ? [x0 + t(a, b) * cell, y0]
            : edge === 1 ? [x0 + cell, y0 + t(b, c) * cell]
            : edge === 2 ? [x0 + t(d, c) * cell, y0 + cell]
            : [x0, y0 + t(a, d) * cell]);
        }
        const seg = segA.length;
        segA.push(edgeId(x, y, edges[e]));
        segB.push(edgeId(x, y, edges[e + 1]));
        link(segA[seg], seg);
        link(segB[seg], seg);
      }
    }
  }
  const used = new Uint8Array(segA.length);
  const next = (id: number) => {
    for (const seg of touching.get(id) ?? []) {
      if (used[seg]) continue;
      used[seg] = 1;
      return segA[seg] === id ? segB[seg] : segA[seg];
    }
    return -1;
  };
  const chains: Chain[] = [];
  for (let seg = 0; seg < segA.length; seg++) {
    if (used[seg]) continue;
    used[seg] = 1;
    const ids = [segA[seg], segB[seg]];
    for (let id = next(ids[1]); id !== -1; id = next(id)) ids.push(id);
    const closed = ids[ids.length - 1] === ids[0];
    if (!closed) for (let id = next(ids[0]); id !== -1; id = next(id)) ids.unshift(id);
    const pts: number[] = [];
    for (const id of closed ? ids.slice(0, -1) : ids) pts.push(...pos.get(id)!);
    chains.push({ pts, closed });
  }
  return chains;
}

function strokeChains(ctx: CanvasRenderingContext2D, chains: Chain[], color: string, alpha: number) {
  if (alpha <= 0.01 || chains.length === 0) return;
  ctx.lineWidth = 1.25;
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  for (const { pts, closed } of chains) {
    if (pts.length < 4) continue;
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    if (closed) ctx.closePath();
  }
  ctx.stroke();
}

function fieldMax() {
  let max = 0;
  for (const v of contourField.shown) if (v > max) max = v;
  return max;
}

// Density levels enclosing the given shares of all particles, densest cells
// first (highest-density regions). Histogram, not a sort: O(cells).
const HIST = 512;
const hist = new Float64Array(HIST);
function massLevels(shares: number[]) {
  const { shown } = contourField;
  const max = fieldMax();
  if (max <= 0) return shares.map(() => Infinity);
  hist.fill(0);
  let total = 0;
  for (const v of shown) {
    if (v <= 0) continue;
    hist[Math.min(HIST - 1, Math.floor((v / max) * HIST))] += v;
    total += v;
  }
  return shares.map((share) => {
    let acc = 0;
    for (let b = HIST - 1; b >= 0; b--) {
      acc += hist[b];
      if (acc >= share * total) return (b / HIST) * max;
    }
    return 0;
  });
}

// The rings always exist, so a fully spread cloud (~490px rms on a 1440x900
// screen) would trace pure noise: they stay hidden above ~400px and are fully
// in below ~250px.
const PROB_HIDDEN_ABOVE = 400; // px rms
const PROB_FULL_BELOW = 250;
const PROB_FADE_IN = 0.35; // s
let ringsShown = 0;

// ---- draw -------------------------------------------------------------------------

export function drawCloud(ctx: CanvasRenderingContext2D, s: Scene) {
  // Dots, into a fading trail layer.
  const layer = dotsLayer.begin(ctx, s);
  layer.globalAlpha = 0.4 * confidenceFade(s);
  drawDots(layer, s, s.fg, 1.2, dotsThin.update(s));
  dotsLayer.end(ctx, s);

  // Rings around the 90% and 50% regions.
  contourField.update(s);
  const [outer, inner] = massLevels([0.9, 0.5]);
  const target = 1 - smoothstep(PROB_FULL_BELOW, PROB_HIDDEN_ABOVE, spread(s));
  // Vanish instantly on a rescatter; fade in as the cloud tightens.
  ringsShown = target < ringsShown ? target : ringsShown + (target - ringsShown) * ease(s.dt, PROB_FADE_IN);
  strokeChains(ctx, contourChains(outer), s.fg, 0.35 * ringsShown);
  strokeChains(ctx, contourChains(inner), s.fg, 0.8 * ringsShown);
}
