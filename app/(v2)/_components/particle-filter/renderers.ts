// How the particle cloud is drawn ("Search -> Contour"): evenly spaced dots
// while the filter searches, handing off to density contour rings as it
// converges. Draws into a canvas already scaled for devicePixelRatio.
// Earlier explorations (halftone, ink, trails, ghosts...) are in git history.

export type Scene = {
  vw: number;
  vh: number;
  dt: number; // s since the last draw
  n: number;
  x: Float32Array; // drawn (gliding) particle positions
  y: Float32Array;
  mean: { x: number; y: number };
  cov: { xx: number; yy: number; xy: number };
  present: boolean; // cursor in the window
  fg: string;
  bg: string;
  accent: string;
  // Set while hunting for the cursor after it came back from outside the
  // window: where the hunt started, for how long, and the spread rate.
  search: { x: number; y: number; elapsed: number; rate: number } | null;
  // The true sensor's beams: where each reading landed and what it hit.
  beams: { x: number; y: number; hit: Rect | null; valid: boolean }[];
};

type Rect = { left: number; top: number; right: number; bottom: number };

export type Renderer = {
  name: string;
  // Keep drawing this long after the cloud settles, so fades and eases finish.
  lingerMs?: number;
  // Filter tuning overrides (see ERR_SIGMA / TEMPER in mcl.ts).
  tuning?: { errSigma?: number; temper?: number };
  draw(ctx: CanvasRenderingContext2D, s: Scene): void;
};

// ---- shared pieces --------------------------------------------------------------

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
// Minimum distance between drawn dots in the "Even" renderers.
const EVEN_SPACING = 7; // px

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

// ---- Search -> Contour ------------------------------------------------------------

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
const contourField = new DensityField(6, 2, 0.15);
// Marching-squares edge pairs per case; edges 0 top, 1 right, 2 bottom, 3 left.
const MS: number[][] = [
  [], [3, 2], [2, 1], [3, 1], [0, 1], [0, 3, 2, 1], [0, 2], [0, 3],
  [0, 3], [0, 2], [0, 1, 2, 3], [0, 1], [3, 1], [2, 1], [3, 2], [],
];
function contourPath(ctx: CanvasRenderingContext2D, level: number) {
  const { cols, rows, shown, cell } = contourField;
  const h = cell / 2; // grid values sit at cell centres
  const point = (x: number, y: number, edge: number, a: number, b: number, c: number, d: number): [number, number] => {
    const t = (u: number, v: number) => (level - u) / (v - u || 1e-6);
    const x0 = x * cell + h, y0 = y * cell + h;
    if (edge === 0) return [x0 + t(a, b) * cell, y0];
    if (edge === 1) return [x0 + cell, y0 + t(b, c) * cell];
    if (edge === 2) return [x0 + t(d, c) * cell, y0 + cell];
    return [x0, y0 + t(a, d) * cell];
  };
  for (let y = 0; y < rows - 1; y++) {
    for (let x = 0; x < cols - 1; x++) {
      const a = shown[y * cols + x], b = shown[y * cols + x + 1];
      const c = shown[(y + 1) * cols + x + 1], d = shown[(y + 1) * cols + x];
      const idx = (a > level ? 8 : 0) | (b > level ? 4 : 0) | (c > level ? 2 : 0) | (d > level ? 1 : 0);
      const edges = MS[idx];
      for (let e = 0; e < edges.length; e += 2) {
        const [x1, y1] = point(x, y, edges[e], a, b, c, d);
        const [x2, y2] = point(x, y, edges[e + 1], a, b, c, d);
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
    }
  }
}
// Two contour lines at the given densities (particles per cell, after blur).
// Call contourField.update(s) first.
function drawContours(
  ctx: CanvasRenderingContext2D,
  s: Scene,
  levels: { outer: number; inner: number },
  alpha = 1
) {
  let max = 0;
  for (const v of contourField.shown) if (v > max) max = v;
  const { outer, inner } = levels;
  if (max <= outer || alpha <= 0.01) return;
  ctx.lineWidth = 1.25;
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.strokeStyle = s.fg;
  ctx.globalAlpha = 0.35 * alpha;
  ctx.beginPath();
  contourPath(ctx, outer);
  ctx.stroke();
  if (max > inner) {
    ctx.globalAlpha = 0.8 * alpha;
    ctx.beginPath();
    contourPath(ctx, inner);
    ctx.stroke();
  }
}
// Rings: start fading in under ~600px rms and are fully visible below
// ~300px, long before the dots go, so for a while both show. They also need
// the density to reach their fixed level to exist at all.
const RINGS_HIDDEN_ABOVE = 600;
const RINGS_FULL_BELOW = 300;
let ringsShown = 0;
function ringVisibility(s: Scene) {
  const target = 1 - smoothstep(RINGS_FULL_BELOW, RINGS_HIDDEN_ABOVE, spread(s));
  // Vanish instantly on a rescatter; fade in gently as the cloud tightens.
  ringsShown = target < ringsShown ? target : ringsShown + (target - ringsShown) * ease(s.dt, 0.35);
  return ringsShown;
}

// Ring levels: a share of the current peak density, so the rings map the
// shape of the whole distribution (every clump gets its loops), but never
// below a floor in particles per 6px cell (after blur). A fully spread cloud
// averages ~0.04 per cell with random clumps up to ~0.2, under the floor, so
// it draws no noise rings; locked on peaks ~16.
const RING_OUTER_SHARE = 0.15;
const RING_INNER_SHARE = 0.5;
const RING_FLOOR = 0.5;
function ringLevel(share: number) {
  return Math.max(RING_FLOOR, share * fieldMax());
}
const dotsLayer = new TrailLayer(0.12);
const dotsThin = new PoissonThin(EVEN_SPACING);

// The searching dots, fading out as the filter gets confident. `place` can
// move where each dot is drawn (Beads slides them onto the ring).
function drawSearchDots(
  ctx: CanvasRenderingContext2D,
  s: Scene,
  alpha: number,
  place?: (x: number, y: number) => [number, number]
) {
  const layer = dotsLayer.begin(ctx, s);
  const mask = dotsThin.update(s);
  layer.globalAlpha = alpha;
  if (!place) {
    drawDots(layer, s, s.fg, 1.2, mask);
  } else {
    const sprite = dotSprite(s.fg, 1.2);
    for (let i = 0; i < s.n; i++) {
      if (!mask[i]) continue;
      const [x, y] = place(s.x[i], s.y[i]);
      layer.drawImage(sprite, x - 1.2, y - 1.2, 2.4, 2.4);
    }
  }
  dotsLayer.end(ctx, s);
}

// 1. Reference.
const searchContour: Renderer = {
  name: "Search → Contour",
  lingerMs: 1500,
  draw(ctx, s) {
    drawSearchDots(ctx, s, 0.4 * confidenceFade(s));
    contourField.update(s);
    drawContours(ctx, s, { outer: ringLevel(RING_OUTER_SHARE), inner: ringLevel(RING_INNER_SHARE) }, ringVisibility(s));
  },
};

// ---- contour chains -------------------------------------------------------------
// Marching squares emits loose segments; joining them into polylines (by the
// grid edge each endpoint sits on) allows smooth curves and fills.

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

// Adds chains to the current path; `smooth` rounds corners with quadratic
// curves through segment midpoints.
function traceChains(ctx: CanvasRenderingContext2D, chains: Chain[], smooth: boolean) {
  for (const { pts, closed } of chains) {
    const n = pts.length / 2;
    if (n < 2) continue;
    if (!smooth) {
      ctx.moveTo(pts[0], pts[1]);
      for (let i = 1; i < n; i++) ctx.lineTo(pts[i * 2], pts[i * 2 + 1]);
      if (closed) ctx.closePath();
      continue;
    }
    const px = (i: number) => pts[((i + n) % n) * 2], py = (i: number) => pts[((i + n) % n) * 2 + 1];
    if (closed) {
      ctx.moveTo((px(-1) + px(0)) / 2, (py(-1) + py(0)) / 2);
      for (let i = 0; i < n; i++) ctx.quadraticCurveTo(px(i), py(i), (px(i) + px(i + 1)) / 2, (py(i) + py(i + 1)) / 2);
      ctx.closePath();
    } else {
      ctx.moveTo(px(0), py(0));
      for (let i = 1; i < n - 1; i++) ctx.quadraticCurveTo(px(i), py(i), (px(i) + px(i + 1)) / 2, (py(i) + py(i + 1)) / 2);
      ctx.lineTo(px(n - 1), py(n - 1));
    }
  }
}

function fieldMax() {
  let max = 0;
  for (const v of contourField.shown) if (v > max) max = v;
  return max;
}

function strokeChains(ctx: CanvasRenderingContext2D, chains: Chain[], color: string, alpha: number, width: number, smooth: boolean) {
  if (alpha <= 0.01 || chains.length === 0) return;
  ctx.lineWidth = width;
  ctx.lineJoin = ctx.lineCap = "round";
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  traceChains(ctx, chains, smooth);
  ctx.stroke();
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

// ---- iterations on Search -> Contour --------------------------------------------

// 2. Probability: rings around the smallest regions holding 90% and 50% of
//    the particles, instead of fixed densities. Ring size means the same
//    thing every time: "90% sure it's in here".
//    Toned down: lighter, thinner lines that fade in later and more slowly.
const PROB_HIDDEN_ABOVE = 400; // px rms
const PROB_FULL_BELOW = 120;
const PROB_FADE_IN = 0.8; // s
let probShown = 0;
const probability: Renderer = {
  name: "Probability",
  lingerMs: 2500,
  draw(ctx, s) {
    drawSearchDots(ctx, s, 0.4 * confidenceFade(s));
    contourField.update(s);
    const [outer, inner] = massLevels([0.9, 0.5]);
    const target = 1 - smoothstep(PROB_FULL_BELOW, PROB_HIDDEN_ABOVE, spread(s));
    probShown = target < probShown ? target : probShown + (target - probShown) * ease(s.dt, PROB_FADE_IN);
    strokeChains(ctx, contourChains(outer), s.fg, 0.22 * probShown, 1, false);
    strokeChains(ctx, contourChains(inner), s.fg, 0.55 * probShown, 1, false);
  },
};

// 3. Smooth: the same rings, joined into continuous curves and rounded.
const smoothRenderer: Renderer = {
  name: "Smooth",
  lingerMs: 1500,
  draw(ctx, s) {
    drawSearchDots(ctx, s, 0.4 * confidenceFade(s));
    contourField.update(s);
    const max = fieldMax(), vis = ringVisibility(s);
    if (max > ringLevel(RING_OUTER_SHARE)) strokeChains(ctx, contourChains(ringLevel(RING_OUTER_SHARE)), s.fg, 0.35 * vis, 1.25, true);
    if (max > ringLevel(RING_INNER_SHARE)) strokeChains(ctx, contourChains(ringLevel(RING_INNER_SHARE)), s.fg, 0.8 * vis, 1.25, true);
  },
};

// 4. Topo: four hairline rings, darker toward the centre, like a contour map
//    (shares of the peak, with the same floor as the two-ring version).
const TOPO_SHARES = [0.1, 0.25, 0.5, 0.75];
const TOPO_ALPHAS = [0.2, 0.35, 0.55, 0.8];
const topo: Renderer = {
  name: "Topo",
  lingerMs: 1500,
  draw(ctx, s) {
    drawSearchDots(ctx, s, 0.4 * confidenceFade(s));
    contourField.update(s);
    const max = fieldMax(), vis = ringVisibility(s);
    TOPO_SHARES.forEach((share, i) => {
      const level = ringLevel(share);
      if (max > level) strokeChains(ctx, contourChains(level), s.fg, TOPO_ALPHAS[i] * vis, 0.75, true);
    });
  },
};

// 5. Search front: while hunting after the cursor comes back, a dashed accent
//    circle expands from where the hunt began (~2 sigma of the spreading
//    cloud), and fades once the cursor is found.
let front = { x: 0, y: 0, r: 0, alpha: 0 };
const searchFront: Renderer = {
  name: "Search front",
  lingerMs: 1500,
  draw(ctx, s) {
    searchContour.draw(ctx, s);
    if (s.search) {
      front = { x: s.search.x, y: s.search.y, r: 2 * s.search.rate * Math.sqrt(s.search.elapsed), alpha: 1 };
    } else {
      front.alpha -= front.alpha * ease(s.dt, 0.3);
    }
    if (front.alpha < 0.02) return;
    ctx.globalAlpha = 0.6 * front.alpha;
    ctx.strokeStyle = s.accent;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.arc(front.x, front.y, Math.max(4, front.r), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  },
};

// 6. Accent: the inner ring in the accent colour over a faint accent fill.
const accentRenderer: Renderer = {
  name: "Accent",
  lingerMs: 1500,
  draw(ctx, s) {
    drawSearchDots(ctx, s, 0.4 * confidenceFade(s));
    contourField.update(s);
    const max = fieldMax(), vis = ringVisibility(s);
    if (max > ringLevel(RING_OUTER_SHARE)) strokeChains(ctx, contourChains(ringLevel(RING_OUTER_SHARE)), s.fg, 0.35 * vis, 1.25, true);
    if (max > ringLevel(RING_INNER_SHARE) && vis > 0.01) {
      const inner = contourChains(ringLevel(RING_INNER_SHARE));
      ctx.globalAlpha = 0.08 * vis;
      ctx.fillStyle = s.accent;
      ctx.beginPath();
      traceChains(ctx, inner.filter((c) => c.closed), true);
      ctx.fill("evenodd");
      strokeChains(ctx, inner, s.accent, 0.9 * vis, 1.5, true);
    }
  },
};

// 7. Beads: as the filter grows confident the dots slide onto the outer
//    ring and stay there, so the outer ring is made of the particles
//    themselves; the inner ring is still drawn.
const beads: Renderer = {
  name: "Beads",
  lingerMs: 1500,
  draw(ctx, s) {
    const fade = confidenceFade(s);
    contourField.update(s);
    const max = fieldMax(), vis = ringVisibility(s);
    const ring = max > ringLevel(RING_OUTER_SHARE) ? contourChains(ringLevel(RING_OUTER_SHARE)) : [];
    const pts = ring.flatMap((c) => c.pts);
    const pull = pts.length ? smoothstep(0, 1, (1 - fade) * vis) : 0;
    const place = (x: number, y: number): [number, number] => {
      if (pull <= 0) return [x, y];
      let best = Infinity, bx = x, by = y;
      for (let i = 0; i < pts.length; i += 2) {
        const d = (pts[i] - x) ** 2 + (pts[i + 1] - y) ** 2;
        if (d < best) { best = d; bx = pts[i]; by = pts[i + 1]; }
      }
      return [x + (bx - x) * pull, y + (by - y) * pull];
    };
    drawSearchDots(ctx, s, 0.4 * Math.max(fade, 0.8 * pull), place);
    if (max > ringLevel(RING_INNER_SHARE)) strokeChains(ctx, contourChains(ringLevel(RING_INNER_SHARE)), s.fg, 0.8 * vis, 1.25, true);
  },
};

// 8. Sensing: where a beam hits text, that line gets a brief accent wash and
//    a tick at the hit point, fading over ~0.5s: you can see which text the
//    filter is using to find you.
const sensed = new Map<Rect, { x: number; y: number; alpha: number }>();
const sensing: Renderer = {
  name: "Sensing",
  lingerMs: 1500,
  draw(ctx, s) {
    searchContour.draw(ctx, s);
    for (const b of s.beams) {
      if (b.valid && b.hit) sensed.set(b.hit, { x: b.x, y: b.y, alpha: 1 });
    }
    const k = ease(s.dt, 0.5);
    for (const [rect, h] of sensed) {
      h.alpha -= h.alpha * k;
      if (h.alpha < 0.02) {
        sensed.delete(rect);
        continue;
      }
      ctx.globalAlpha = 0.07 * h.alpha;
      ctx.fillStyle = s.accent;
      ctx.fillRect(rect.left - 2, rect.top, rect.right - rect.left + 4, rect.bottom - rect.top);
      ctx.globalAlpha = 0.9 * h.alpha;
      ctx.beginPath();
      ctx.arc(h.x, h.y, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  },
};

export const RENDERERS: Renderer[] = [
  searchContour, probability, smoothRenderer, topo, searchFront, accentRenderer, beads, sensing,
];
