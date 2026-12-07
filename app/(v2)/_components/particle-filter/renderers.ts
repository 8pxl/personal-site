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
  // Keep drawing this long after the cloud settles (for fading trails).
  lingerMs?: number;
  draw(ctx: CanvasRenderingContext2D, s: Scene): void;
};

// ---- sprites --------------------------------------------------------------------
// Pre-rendered at 2x so drawImage stays crisp on retina; drawImage per particle
// (unlike one big path) lets overlapping dots build up density.

const sprites = new Map<string, HTMLCanvasElement>();

function dotSprite(color: string, radius: number) {
  const key = `dot:${color}:${radius}`;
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

function glowSprite(color: string, radius: number) {
  const key = `glow:${color}:${radius}`;
  let c = sprites.get(key);
  if (!c) {
    c = document.createElement("canvas");
    c.width = c.height = Math.ceil(radius * 4);
    const g = c.getContext("2d")!;
    const r = c.width / 2;
    const grad = g.createRadialGradient(r, r, 0, r, r, r);
    grad.addColorStop(0, color);
    grad.addColorStop(1, "transparent");
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    sprites.set(key, c);
  }
  return c;
}

function drawSprites(ctx: CanvasRenderingContext2D, s: Scene, sprite: HTMLCanvasElement, size: number, stride = 1) {
  const h = size / 2;
  for (let i = 0; i < s.n; i += stride) ctx.drawImage(sprite, s.x[i] - h, s.y[i] - h, size, size);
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

// ---- renderers ------------------------------------------------------------------

// 1. What's there now: square dots in one fill, 2-sigma ellipse + crosshair.
const squares: Renderer = {
  name: "Squares",
  draw(ctx, s) {
    ctx.clearRect(0, 0, s.vw, s.vh);
    ctx.globalAlpha = 1;
    ctx.fillStyle = s.fg;
    ctx.beginPath();
    for (let i = 0; i < s.n; i++) ctx.rect(s.x[i] - 1.5, s.y[i] - 1.5, 3, 3);
    ctx.fill();
    if (!s.present) return;
    const { mean, cov } = s;
    const tr = cov.xx + cov.yy;
    const disc = Math.sqrt(Math.max(0, ((cov.xx - cov.yy) / 2) ** 2 + cov.xy ** 2));
    const l1 = tr / 2 + disc, l2 = Math.max(0, tr / 2 - disc);
    const angle = 0.5 * Math.atan2(2 * cov.xy, cov.xx - cov.yy);
    ctx.strokeStyle = s.accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(mean.x, mean.y, Math.max(2, 2 * Math.sqrt(l1)), Math.max(2, 2 * Math.sqrt(l2)), angle, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(mean.x - 6, mean.y);
    ctx.lineTo(mean.x + 6, mean.y);
    ctx.moveTo(mean.x, mean.y - 6);
    ctx.lineTo(mean.x, mean.y + 6);
    ctx.stroke();
  },
};

// 2. Round, faint dots that build up where they overlap: the cluster reads
//    as a soft gradient of density instead of a solid blob.
const dust: Renderer = {
  name: "Dust",
  draw(ctx, s) {
    ctx.clearRect(0, 0, s.vw, s.vh);
    ctx.globalAlpha = 0.16;
    drawSprites(ctx, s, dotSprite(s.fg, 1.6), 3.2);
    estimateDot(ctx, s, 3);
  },
};

// 3. A sparse crowd of faint cursors trailing behind the real one, each a
//    guess at where it is; the best guess is outlined in accent.
const GHOSTS = 70;
const ghosts: Renderer = {
  name: "Ghosts",
  draw(ctx, s) {
    ctx.clearRect(0, 0, s.vw, s.vh);
    const path = cursor();
    const stride = Math.max(1, Math.floor(s.n / GHOSTS));
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = s.fg;
    for (let i = 0; i < s.n; i += stride) {
      ctx.translate(s.x[i], s.y[i]);
      ctx.fill(path);
      ctx.translate(-s.x[i], -s.y[i]);
    }
    if (!s.present) return;
    ctx.globalAlpha = 1;
    ctx.translate(s.mean.x, s.mean.y);
    ctx.fillStyle = s.bg;
    ctx.fill(path);
    ctx.strokeStyle = s.accent;
    ctx.lineWidth = 1.25;
    ctx.lineJoin = "round";
    ctx.stroke(path);
    ctx.translate(-s.mean.x, -s.mean.y);
  },
};

// 4. No individual points: the belief as a soft accent glow, dense where
//    the filter is confident, diffuse where it isn't.
const glow: Renderer = {
  name: "Glow",
  draw(ctx, s) {
    ctx.clearRect(0, 0, s.vw, s.vh);
    ctx.globalAlpha = 0.03;
    drawSprites(ctx, s, glowSprite(s.accent, 18), 36, 2);
  },
};

// 5. Dots leave short fading streaks as they move: the cloud's motion is
//    the picture. Stops redrawing once the streaks have faded.
const TRAIL_TAU = 0.12; // s for a streak to fade to ~37%
const trails: Renderer = {
  name: "Trails",
  lingerMs: 700,
  draw(ctx, s) {
    // Fade what's there instead of clearing it.
    ctx.globalCompositeOperation = "destination-out";
    ctx.globalAlpha = 1 - Math.exp(-s.dt / TRAIL_TAU);
    ctx.fillRect(0, 0, s.vw, s.vh);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 0.35;
    drawSprites(ctx, s, dotSprite(s.fg, 1.2), 2.4, 2);
    estimateDot(ctx, s, 3);
  },
};

export const RENDERERS: Renderer[] = [squares, dust, ghosts, glow, trails];
