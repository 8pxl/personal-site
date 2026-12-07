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
  // Keep drawing this long after the cloud settles, so trails finish fading.
  lingerMs?: number;
  draw(ctx: CanvasRenderingContext2D, s: Scene): void;
};

// ---- shared pieces --------------------------------------------------------------

// Density cap: at most `cap` particles drawn per `cell` x `cell` px square.
// A converged cloud is ~1500 particles stacked in a small area; drawing all of
// them turns it into a solid blob. Capping draws an even sprinkle instead,
// while a spread-out cloud (few per cell) is unaffected. The filter itself
// still uses every particle.
//
// Resampling every frame shuffles which particle sits where, so a cell's
// winner could change each frame and flicker. Particles drawn last frame get
// first claim on their cell, which keeps the drawn set stable.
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

const sprites = new Map<string, HTMLCanvasElement>();

// Round dot pre-rendered at 2x: drawImage per particle (unlike one big path)
// lets overlapping dots build up density.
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

function estimateDot(ctx: CanvasRenderingContext2D, s: Scene, radius: number) {
  if (!s.present) return;
  ctx.globalAlpha = 1;
  ctx.fillStyle = s.accent;
  ctx.beginPath();
  ctx.arc(s.mean.x, s.mean.y, radius, 0, Math.PI * 2);
  ctx.fill();
}

// macOS-style arrow pointer, tip at (0, 0).
let cursorPath: Path2D | null = null;
const cursor = () =>
  (cursorPath ??= new Path2D("M0 0 L0 15.5 L4.2 11.6 L7 18 L9.6 16.9 L6.9 10.7 L12 10.7 Z"));

function drawCursors(ctx: CanvasRenderingContext2D, s: Scene, mask: Uint8Array) {
  const path = cursor();
  for (let i = 0; i < s.n; i++) {
    if (!mask[i]) continue;
    ctx.translate(s.x[i], s.y[i]);
    ctx.fill(path);
    ctx.translate(-s.x[i], -s.y[i]);
  }
}

function estimateCursor(ctx: CanvasRenderingContext2D, s: Scene) {
  if (!s.present) return;
  const path = cursor();
  ctx.globalAlpha = 1;
  ctx.translate(s.mean.x, s.mean.y);
  ctx.fillStyle = s.bg;
  ctx.fill(path);
  ctx.strokeStyle = s.accent;
  ctx.lineWidth = 1.25;
  ctx.lineJoin = "round";
  ctx.stroke(path);
  ctx.translate(-s.mean.x, -s.mean.y);
}

// An offscreen layer that fades toward transparent each frame: whatever is
// drawn into it becomes a trail. The main canvas is cleared every frame, the
// layer composited in, and crisp "heads" drawn on top, so tails and heads can
// look different.
class TrailLayer {
  private canvas: HTMLCanvasElement | null = null;
  ctx: CanvasRenderingContext2D | null = null;
  private lastDraw = 0;
  // Each particle's previous drawn position, for drawing segments.
  prevX = new Float32Array(0);
  prevY = new Float32Array(0);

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
    if (stale || this.prevX.length !== s.n) {
      ctx.clearRect(0, 0, s.vw, s.vh);
      this.prevX = new Float32Array(s.x);
      this.prevY = new Float32Array(s.y);
    } else {
      ctx.globalCompositeOperation = "destination-out";
      ctx.globalAlpha = 1 - Math.exp(-s.dt / this.tau);
      ctx.fillRect(0, 0, s.vw, s.vh);
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.globalAlpha = 1;
    return ctx;
  }

  // Line segments from each particle's previous position to its current one:
  // continuous streaks even when dots move several px per frame.
  segments(ctx: CanvasRenderingContext2D, s: Scene, mask: Uint8Array) {
    const { prevX, prevY } = this;
    ctx.beginPath();
    for (let i = 0; i < s.n; i++) {
      if (!mask[i]) continue;
      // Skip particles at rest: a zero-length segment with round caps would
      // stamp a dot every frame and never fade.
      if (Math.abs(s.x[i] - prevX[i]) + Math.abs(s.y[i] - prevY[i]) < 0.05) continue;
      ctx.moveTo(prevX[i], prevY[i]);
      ctx.lineTo(s.x[i], s.y[i]);
    }
    ctx.stroke();
  }

  end(main: CanvasRenderingContext2D, s: Scene) {
    this.prevX.set(s.x);
    this.prevY.set(s.y);
    main.clearRect(0, 0, s.vw, s.vh);
    main.globalAlpha = 1;
    main.drawImage(this.canvas!, 0, 0, s.vw, s.vh);
  }
}

// ---- renderers ------------------------------------------------------------------

// 1. The original: faint dots fading into short dotted trails.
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
    estimateDot(ctx, s, 3);
  },
};

// 2. Fewer particles, long accent tails, crisp dark heads.
const cometsLayer = new TrailLayer(0.3);
const cometsCap = new DensityCap(12);
const comets: Renderer = {
  name: "Comets",
  lingerMs: 1600,
  draw(ctx, s) {
    const layer = cometsLayer.begin(ctx, s);
    layer.globalAlpha = 0.5;
    layer.strokeStyle = s.accent;
    layer.lineWidth = 1.25;
    layer.lineCap = "round";
    const cometMask = cometsCap.update(s);
    cometsLayer.segments(layer, s, cometMask);
    cometsLayer.end(ctx, s);
    ctx.globalAlpha = 0.9;
    drawDots(ctx, s, s.fg, 1.4, cometMask);
    estimateDot(ctx, s, 3);
  },
};

// 3. No dots: every particle draws a thin continuous thread as it moves.
const silkLayer = new TrailLayer(0.22);
const silkCap = new DensityCap(5);
const silk: Renderer = {
  name: "Silk",
  lingerMs: 1300,
  draw(ctx, s) {
    const layer = silkLayer.begin(ctx, s);
    layer.globalAlpha = 0.22;
    layer.strokeStyle = s.fg;
    layer.lineWidth = 0.75;
    layer.lineCap = "round";
    silkLayer.segments(layer, s, silkCap.update(s));
    silkLayer.end(ctx, s);
    estimateDot(ctx, s, 2.5);
  },
};

// 4. Ghost cursors that smear into motion blur as they move.
// One ghost per cursor-sized cell, so a converged cloud doesn't pile up.
const GHOST_CELL = 22;
const smearLayer = new TrailLayer(0.1);
const smearCap = new DensityCap(GHOST_CELL);
const ghostSmear: Renderer = {
  name: "Ghost smear",
  lingerMs: 600,
  draw(ctx, s) {
    const layer = smearLayer.begin(ctx, s);
    layer.globalAlpha = 0.1;
    layer.fillStyle = s.fg;
    drawCursors(layer, s, smearCap.update(s));
    smearLayer.end(ctx, s);
    estimateCursor(ctx, s);
  },
};

// 5. Crisp faint ghost cursors riding a wake of dotted particle trails.
const wakeLayer = new TrailLayer(0.15);
const wakeDotCap = new DensityCap(6);
const wakeGhostCap = new DensityCap(GHOST_CELL);
const ghostWake: Renderer = {
  name: "Ghost wake",
  lingerMs: 900,
  draw(ctx, s) {
    const layer = wakeLayer.begin(ctx, s);
    layer.globalAlpha = 0.25;
    drawDots(layer, s, s.fg, 1, wakeDotCap.update(s));
    wakeLayer.end(ctx, s);
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = s.fg;
    drawCursors(ctx, s, wakeGhostCap.update(s));
    estimateCursor(ctx, s);
  },
};

export const RENDERERS: Renderer[] = [trails, comets, silk, ghostSmear, ghostWake];
