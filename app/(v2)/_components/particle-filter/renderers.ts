// Ways of drawing the particle cloud. Same filter, same belief; only the look
// changes. Each draws into a canvas already scaled for devicePixelRatio.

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
};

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

// Density cap: at most `cap` particles drawn per `cell` x `cell` px square,
// so a converged cloud isn't 1500 dots stacked into a blob. Particles drawn
// last frame get first claim on their cell, so the drawn set doesn't flicker
// as resampling shuffles them.
class DensityCap {
  private counts = new Uint8Array(0);
  private prev = new Uint8Array(0);
  mask = new Uint8Array(0);

  constructor(private cell: number, private cap = 1) {}

  update(s: Scene) {
    const { cell, cap } = this;
    const cols = Math.ceil(s.vw / cell) + 1, rows = Math.ceil(s.vh / cell) + 1;
    const cells = cols * rows;
    if (this.counts.length < cells) this.counts = new Uint8Array(cells);
    else this.counts.fill(0, 0, cells);
    if (this.mask.length !== s.n) {
      this.mask = new Uint8Array(s.n);
      this.prev = new Uint8Array(s.n);
    }
    const { counts, mask, prev } = this;
    prev.set(mask);
    mask.fill(0);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < s.n; i++) {
        if (mask[i] || (pass === 0) !== (prev[i] === 1)) continue;
        const cx = Math.min(cols - 1, Math.max(0, (s.x[i] / cell) | 0));
        const cy = Math.min(rows - 1, Math.max(0, (s.y[i] / cell) | 0));
        const c = cy * cols + cx;
        if (counts[c] < cap) {
          counts[c]++;
          mask[i] = 1;
        }
      }
    }
    return mask;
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

// ---- renderers ------------------------------------------------------------------

// 0. Reference: faint dots fading into short dotted trails, density-capped.
const trailsLayer = new TrailLayer(0.12);
const trailsCap = new DensityCap(6);
const trails: Renderer = {
  name: "Trails",
  lingerMs: 700,
  draw(ctx, s) {
    const layer = trailsLayer.begin(ctx, s);
    layer.globalAlpha = 0.35;
    drawDots(layer, s, s.fg, 1.2, trailsCap.update(s));
    trailsLayer.end(ctx, s);
  },
};

// 1. Halftone: dots on a fixed grid, each sized by how many particles fall in
//    its cell. Converged: a clean halftone spot. Spread out: a field of tiny
//    dots. Order instead of noise.
const HALFTONE_CELL = 8;
const HALFTONE_FULL = 12; // particles in a cell for a full-size dot
const halftoneField = new DensityField(HALFTONE_CELL, 0, 0.12);
function drawHalftone(ctx: CanvasRenderingContext2D, s: Scene, alpha: number, field = halftoneField) {
  field.update(s);
  const { cols, rows, shown, cell } = field;
  const maxR = cell * 0.42;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = s.fg;
  ctx.beginPath();
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const v = shown[y * cols + x];
      if (v < 0.05) continue;
      const r = maxR * Math.sqrt(Math.min(1, v / HALFTONE_FULL));
      if (r < 0.35) continue;
      const cx = (x + 0.5) * cell, cy = (y + 0.5) * cell;
      ctx.moveTo(cx + r, cy);
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
    }
  }
  ctx.fill();
}
const halftone: Renderer = {
  name: "Halftone",
  lingerMs: 700,
  draw(ctx, s) {
    ctx.clearRect(0, 0, s.vw, s.vh);
    drawHalftone(ctx, s, 0.85);
  },
};

// 2. Fade when confident: trails at full strength while the filter is
//    searching (wide cloud), fading almost away once it has converged.
let fadeShown = 1;
// Hidden once the cloud is under ~60px rms (locked on reads ~30-50px), fully
// visible from ~200px (searching).
const FADE_HIDDEN_BELOW = 60;
const FADE_FULL_ABOVE = 200;
function confidenceFade(s: Scene) {
  const target = smoothstep(FADE_HIDDEN_BELOW, FADE_FULL_ABOVE, spread(s));
  // Reappear instantly (e.g. on a click's rescatter); fade out gently.
  fadeShown = target > fadeShown ? target : fadeShown + (target - fadeShown) * ease(s.dt, 0.35);
  return fadeShown;
}
const fadeLayer = new TrailLayer(0.12);
const fadeCap = new DensityCap(6);
const fade: Renderer = {
  name: "Fade",
  lingerMs: 1500,
  draw(ctx, s) {
    const layer = fadeLayer.begin(ctx, s);
    layer.globalAlpha = 0.35 * confidenceFade(s);
    drawDots(layer, s, s.fg, 1.2, fadeCap.update(s));
    fadeLayer.end(ctx, s);
  },
};

// 3. Halo: dots shrink and fade with distance from the estimate, giving the
//    cloud a soft round falloff instead of a ragged edge.
const haloLayer = new TrailLayer(0.12);
const haloCap = new DensityCap(6);
const halo: Renderer = {
  name: "Halo",
  lingerMs: 700,
  draw(ctx, s) {
    const layer = haloLayer.begin(ctx, s);
    const mask = haloCap.update(s);
    const sd = Math.max(8, spread(s));
    const sprite = dotSprite(s.fg, 2);
    for (let i = 0; i < s.n; i++) {
      if (!mask[i]) continue;
      const d2 = ((s.x[i] - s.mean.x) ** 2 + (s.y[i] - s.mean.y) ** 2) / (sd * sd);
      const p = Math.exp(-0.5 * d2);
      const r = 0.5 + 1.5 * p;
      layer.globalAlpha = 0.1 + 0.4 * p;
      layer.drawImage(sprite, s.x[i] - r, s.y[i] - r, r * 2, r * 2);
    }
    haloLayer.end(ctx, s);
  },
};

// 4. Even: the same trails, but the drawn dots are Poisson-disk thinned, so
//    they sit evenly spaced (blue noise) rather than in random clumps.
const evenLayer = new TrailLayer(0.12);
const evenThin = new PoissonThin(EVEN_SPACING);
const even: Renderer = {
  name: "Even",
  lingerMs: 700,
  draw(ctx, s) {
    const layer = evenLayer.begin(ctx, s);
    layer.globalAlpha = 0.4;
    drawDots(layer, s, s.fg, 1.2, evenThin.update(s));
    evenLayer.end(ctx, s);
  },
};

// 5. Contour: no dots; the cloud's density drawn as two soft contour lines
//    (marching squares over a blurred, eased density grid).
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
// Two contour lines. By default at 15% and 50% of the current peak, so
// there are always two rings (and a spread-out cloud draws noise). With
// `levels`, at fixed densities instead (particles per cell, after blur), so
// the rings only exist where the filter is actually confident.
function drawContours(
  ctx: CanvasRenderingContext2D,
  s: Scene,
  levels?: { outer: number; inner: number },
  alpha = 1
) {
  contourField.update(s);
  let max = 0;
  for (const v of contourField.shown) if (v > max) max = v;
  const outer = levels ? levels.outer : max * 0.15;
  const inner = levels ? levels.inner : max * 0.5;
  if (max <= Math.max(0.5, outer) || alpha <= 0.01) return;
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
const contour: Renderer = {
  name: "Contour",
  lingerMs: 900,
  draw(ctx, s) {
    ctx.clearRect(0, 0, s.vw, s.vh);
    drawContours(ctx, s);
  },
};

// 6. Tight: the Trails look, with the filter retuned for a cursor-sized cloud
//    (less process noise, more trust in each reading).
const tightLayer = new TrailLayer(0.12);
const tightCap = new DensityCap(5);
const tight: Renderer = {
  name: "Tight",
  lingerMs: 700,
  tuning: { errSigma: 15, temper: 0.06 },
  draw(ctx, s) {
    const layer = tightLayer.begin(ctx, s);
    layer.globalAlpha = 0.35;
    drawDots(layer, s, s.fg, 1.2, tightCap.update(s));
    tightLayer.end(ctx, s);
  },
};

// 7. Halftone + Fade: a halftone spot while searching that fades to a faint
//    halftone aura once converged.
const halftoneFade: Renderer = {
  name: "Halftone + Fade",
  lingerMs: 1500,
  draw(ctx, s) {
    ctx.clearRect(0, 0, s.vw, s.vh);
    drawHalftone(ctx, s, 0.85 * Math.max(0.25, confidenceFade(s)));
  },
};

// 8. Ink: halftone whose dots grow fast and shrink slowly, so the cloud
//    leaves a wake of dots tapering away behind it. Trails made of dot size,
//    not transparency.
const inkField = new DensityField(HALFTONE_CELL, 0, 0.06, 0.7);
const ink: Renderer = {
  name: "Ink",
  lingerMs: 3500,
  draw(ctx, s) {
    ctx.clearRect(0, 0, s.vw, s.vh);
    drawHalftone(ctx, s, 0.85, inkField);
  },
};

// 9. Echo: the halftone drawn into a fading trail layer, so faint copies of
//    the pattern smear out behind the moving cloud.
const echoLayer = new TrailLayer(0.25);
const echoField = new DensityField(HALFTONE_CELL, 0, 0.12);
const echo: Renderer = {
  name: "Echo",
  lingerMs: 1500,
  draw(ctx, s) {
    const layer = echoLayer.begin(ctx, s);
    // Redrawn every frame into a fading layer, so it settles near ~85%.
    drawHalftone(layer, s, 0.25, echoField);
    echoLayer.end(ctx, s);
  },
};

// 11. Grid trails: Trails' fade and timing, but the dots are snapped to the
//     halftone grid and sized by the particle count in each cell. The density
//     barely eases (30ms), so the trail comes from the fading layer alone.
const gridTrailsLayer = new TrailLayer(0.12);
const gridTrailsField = new DensityField(HALFTONE_CELL, 0, 0.03);
const gridTrails: Renderer = {
  name: "Grid trails",
  lingerMs: 700,
  draw(ctx, s) {
    const layer = gridTrailsLayer.begin(ctx, s);
    drawHalftone(layer, s, 0.35, gridTrailsField);
    gridTrailsLayer.end(ctx, s);
  },
};

// 12. Fade + size: Fade's dots, each sized like a halftone dot by how many
//     particles share its grid cell: big in the dense middle, tiny stragglers.
const fadeSizedLayer = new TrailLayer(0.12);
const fadeSizedCap = new DensityCap(6);
const fadeSizedField = new DensityField(HALFTONE_CELL, 0, 0.03);
const fadeSized: Renderer = {
  name: "Fade + size",
  lingerMs: 1500,
  draw(ctx, s) {
    const layer = fadeSizedLayer.begin(ctx, s);
    fadeSizedField.update(s);
    const { cols, rows, shown, cell } = fadeSizedField;
    const maxR = cell * 0.42;
    const mask = fadeSizedCap.update(s);
    const sprite = dotSprite(s.fg, maxR);
    layer.globalAlpha = 0.35 * confidenceFade(s);
    for (let i = 0; i < s.n; i++) {
      if (!mask[i]) continue;
      const cx = Math.min(cols - 1, Math.max(0, (s.x[i] / cell) | 0));
      const cy = Math.min(rows - 1, Math.max(0, (s.y[i] / cell) | 0));
      const r = maxR * Math.sqrt(Math.min(1, shown[cy * cols + cx] / HALFTONE_FULL));
      if (r < 0.35) continue;
      layer.drawImage(sprite, s.x[i] - r, s.y[i] - r, r * 2, r * 2);
    }
    fadeSizedLayer.end(ctx, s);
  },
};

// 13. Even + Fade + Contour: evenly spaced trail dots that fade away as the
//     filter locks on, under contour lines that stay, so a converged cloud
//     reads as a clean outline.
const efcLayer = new TrailLayer(0.12);
const efcThin = new PoissonThin(EVEN_SPACING);
const evenFadeContour: Renderer = {
  name: "Even + Fade + Contour",
  lingerMs: 1500,
  draw(ctx, s) {
    const layer = efcLayer.begin(ctx, s);
    layer.globalAlpha = 0.4 * confidenceFade(s);
    drawDots(layer, s, s.fg, 1.2, efcThin.update(s));
    efcLayer.end(ctx, s);
    drawContours(ctx, s);
  },
};

// 14. Halftone + Contour: the halftone spot, lighter, with the contour lines
//     drawn over it: dot texture inside, a crisp outline around.
const halftoneContour: Renderer = {
  name: "Halftone + Contour",
  lingerMs: 900,
  draw(ctx, s) {
    ctx.clearRect(0, 0, s.vw, s.vh);
    drawHalftone(ctx, s, 0.45);
    drawContours(ctx, s);
  },
};

// 15. Search -> Contour: evenly spaced dots while the filter searches; as it
//     converges they fade out and contour rings at fixed densities appear
//     and tighten. Spread out, nothing is dense enough for a ring (~0.04
//     particles per cell vs ~16 at the peak when locked on).
const CONTOUR_OUTER = 1.5; // particles per 6px cell, after blur
const CONTOUR_INNER = 6;
const scLayer = new TrailLayer(0.12);
const scThin = new PoissonThin(EVEN_SPACING);
const searchContour: Renderer = {
  name: "Search → Contour",
  lingerMs: 1500,
  draw(ctx, s) {
    const searching = confidenceFade(s);
    const layer = scLayer.begin(ctx, s);
    layer.globalAlpha = 0.4 * searching;
    drawDots(layer, s, s.fg, 1.2, scThin.update(s));
    scLayer.end(ctx, s);
    drawContours(ctx, s, { outer: CONTOUR_OUTER, inner: CONTOUR_INNER }, 1 - searching);
  },
};

export const RENDERERS: Renderer[] = [trails, gridTrails, halftone, ink, echo, fade, fadeSized, halo, even, contour, searchContour, evenFadeContour, halftoneContour, tight, halftoneFade];
