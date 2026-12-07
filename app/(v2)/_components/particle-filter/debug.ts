// Awesome mode's debug view: what the filter is working with, drawn like a
// lidar HUD over the page. Viewport px, into the cursor canvas (already
// scaled for devicePixelRatio), on top of the cloud and under the dot.
//   - the map: every box the beams can hit, marked with corner brackets;
//   - the particles themselves, every one, as fine points;
//   - the estimate's 2-sigma uncertainty ellipse and its axes;
//   - what the estimate would read if it were right: the beams cast from the
//     dot, dashed, ending in a small cross;
//   - the real readings: glowing beams from the real cursor, a diamond where
//     each hit (none for "no return") with its distance, and a faint line
//     from each to where the estimate expected it (the disagreement that
//     pulls the cloud);
//   - a scan pulse rippling out from the real cursor; hits flash as it
//     passes them;
//   - a rotating reticle on the real cursor, a dotted line to the estimate
//     with the error in px, and fading trails of both paths.
// It animates, so the filter keeps drawing every frame while it's on.

import { beams, type World } from "./mcl";

export type DebugScene = {
  now: number; // ms
  fg: string;
  accent: string;
  world: World;
  maxRange: number;
  ranges: Float32Array;
  readCount: number; // beams in the last set of readings
  truth: { x: number; y: number };
  est: { x: number; y: number };
  cov: { xx: number; yy: number; xy: number };
  n: number;
  px: Float32Array; // drawn particle positions
  py: Float32Array;
};

const MONO = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
const PULSE_MS = 1600; // one scan pulse
const BRACKET = 6; // px, corner bracket arm
const TRAIL = 90; // frames of path kept

// Recent positions, a ring buffer of (true x, true y, est x, est y).
const trail = new Float32Array(TRAIL * 4);
let trailLen = 0;
let trailHead = 0;
export function resetDebugTrail() {
  trailLen = 0;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;

export function drawDebug(ctx: CanvasRenderingContext2D, s: DebugScene) {
  const { fg, accent, truth, est, now } = s;
  // The accent at zero alpha, for the beams' fade (the tokens are #rrggbb).
  const clear = /^#[0-9a-f]{6}$/i.test(accent) ? `${accent}00` : "transparent";
  const { cos, sin } = beams;
  const reads = Math.min(s.readCount, beams.n);

  trail.set([truth.x, truth.y, est.x, est.y], trailHead * 4);
  trailHead = (trailHead + 1) % TRAIL;
  trailLen = Math.min(TRAIL, trailLen + 1);

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  // The map: corner brackets and a faint fill.
  ctx.fillStyle = fg;
  ctx.globalAlpha = 0.035;
  ctx.beginPath();
  for (const r of s.world.rects) ctx.rect(r.left, r.top, r.right - r.left, r.bottom - r.top);
  ctx.fill();
  ctx.strokeStyle = fg;
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const r of s.world.rects) {
    const l = r.left + 0.5, t = r.top + 0.5, rt = r.right - 0.5, b = r.bottom - 0.5;
    const a = Math.min(BRACKET, (rt - l) / 3, (b - t) / 3);
    ctx.moveTo(l, t + a); ctx.lineTo(l, t); ctx.lineTo(l + a, t);
    ctx.moveTo(rt - a, t); ctx.lineTo(rt, t); ctx.lineTo(rt, t + a);
    ctx.moveTo(rt, b - a); ctx.lineTo(rt, b); ctx.lineTo(rt - a, b);
    ctx.moveTo(l + a, b); ctx.lineTo(l, b); ctx.lineTo(l, b - a);
  }
  ctx.stroke();

  // Every particle.
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  for (let i = 0; i < s.n; i++) ctx.rect(s.px[i] - 0.6, s.py[i] - 0.6, 1.2, 1.2);
  ctx.fill();

  // Trails, oldest faintest.
  ctx.lineWidth = 1.25;
  for (let k = 1; k < trailLen; k++) {
    const a = (trailHead - trailLen + k - 1 + TRAIL) % TRAIL;
    const b = (a + 1) % TRAIL;
    const fade = (k / trailLen) * 0.5;
    ctx.globalAlpha = fade;
    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.moveTo(trail[a * 4], trail[a * 4 + 1]);
    ctx.lineTo(trail[b * 4], trail[b * 4 + 1]);
    ctx.stroke();
    ctx.strokeStyle = fg;
    ctx.beginPath();
    ctx.moveTo(trail[a * 4 + 2], trail[a * 4 + 3]);
    ctx.lineTo(trail[b * 4 + 2], trail[b * 4 + 3]);
    ctx.stroke();
  }

  // 2-sigma uncertainty ellipse, from the covariance's eigenvectors.
  const { xx, yy, xy } = s.cov;
  const half = (xx + yy) / 2;
  const disc = Math.sqrt(Math.max(0, half * half - (xx * yy - xy * xy)));
  const r1 = 2 * Math.sqrt(Math.max(0, half + disc));
  const r2 = 2 * Math.sqrt(Math.max(0, half - disc));
  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  if (r1 > 1) {
    ctx.globalAlpha = 0.06;
    ctx.beginPath();
    ctx.ellipse(est.x, est.y, r1, Math.max(r2, 0.5), angle, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.7;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([1, 3]);
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    const ca = Math.cos(angle), sa = Math.sin(angle);
    ctx.moveTo(est.x - ca * r1, est.y - sa * r1);
    ctx.lineTo(est.x + ca * r1, est.y + sa * r1);
    ctx.moveTo(est.x + sa * r2, est.y - ca * r2);
    ctx.lineTo(est.x - sa * r2, est.y + ca * r2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Expected beams from the estimate, and where each disagrees with its
  // reading.
  const expected = (b: number) => Math.min(s.maxRange, s.world.raycast(est.x, est.y, cos[b], sin[b]));
  ctx.strokeStyle = fg;
  ctx.globalAlpha = 0.4;
  ctx.setLineDash([2, 4]);
  ctx.beginPath();
  for (let b = 0; b < beams.n; b++) {
    const t = expected(b);
    ctx.moveTo(est.x, est.y);
    ctx.lineTo(est.x + cos[b] * t, est.y + sin[b] * t);
  }
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 0.6;
  ctx.beginPath();
  for (let b = 0; b < beams.n; b++) {
    const t = expected(b);
    const ex = est.x + cos[b] * t, ey = est.y + sin[b] * t;
    ctx.moveTo(ex - 2.5, ey - 2.5); ctx.lineTo(ex + 2.5, ey + 2.5);
    ctx.moveTo(ex + 2.5, ey - 2.5); ctx.lineTo(ex - 2.5, ey + 2.5);
  }
  ctx.stroke();
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.35;
  ctx.setLineDash([1, 3]);
  ctx.beginPath();
  for (let b = 0; b < reads; b++) {
    const t = expected(b);
    ctx.moveTo(est.x + cos[b] * t, est.y + sin[b] * t);
    ctx.lineTo(truth.x + cos[b] * s.ranges[b], truth.y + sin[b] * s.ranges[b]);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Scan pulse out to the farthest reading.
  let farthest = 40;
  for (let b = 0; b < reads; b++) farthest = Math.max(farthest, Math.min(s.ranges[b], 900));
  const phase = (now % PULSE_MS) / PULSE_MS;
  const pulseR = easeOut(phase) * farthest;
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.45 * (1 - phase);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(truth.x, truth.y, pulseR, 0, Math.PI * 2);
  ctx.stroke();

  // The readings: glowing beams, bright at the hit.
  ctx.shadowColor = accent;
  ctx.shadowBlur = 8;
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = 1;
  for (let b = 0; b < reads; b++) {
    const r = s.ranges[b];
    const hx = truth.x + cos[b] * r, hy = truth.y + sin[b] * r;
    const g = ctx.createLinearGradient(truth.x, truth.y, hx, hy);
    g.addColorStop(0, clear);
    g.addColorStop(1, accent);
    ctx.strokeStyle = g;
    ctx.beginPath();
    ctx.moveTo(truth.x, truth.y);
    ctx.lineTo(hx, hy);
    ctx.stroke();
  }
  // Hits: a diamond, a ring that flashes as the pulse passes, the distance.
  ctx.fillStyle = ctx.strokeStyle = accent;
  ctx.font = MONO;
  ctx.textBaseline = "middle";
  for (let b = 0; b < reads; b++) {
    const r = s.ranges[b];
    if (r >= s.maxRange) continue;
    const hx = truth.x + cos[b] * r, hy = truth.y + sin[b] * r;
    const flash = Math.max(0, 1 - Math.abs(pulseR - Math.min(r, 900)) / 40) * (1 - phase * 0.5);
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.moveTo(hx, hy - 3.5); ctx.lineTo(hx + 3.5, hy); ctx.lineTo(hx, hy + 3.5); ctx.lineTo(hx - 3.5, hy);
    ctx.closePath();
    ctx.fill();
    if (flash > 0.01) {
      ctx.globalAlpha = flash;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(hx, hy, 5 + 7 * flash, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 0.8;
    // Label off the end of the beam, so it doesn't sit on the beam.
    const lx = hx + cos[b] * 10, ly = hy + sin[b] * 10;
    ctx.textAlign = cos[b] > 0.3 ? "left" : cos[b] < -0.3 ? "right" : "center";
    ctx.fillText(`${Math.round(r)}`, lx, ly);
    ctx.shadowBlur = 8;
  }
  ctx.shadowBlur = 0;

  // Error: dotted line from the real cursor to the estimate, labelled.
  const err = Math.hypot(est.x - truth.x, est.y - truth.y);
  ctx.strokeStyle = fg;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 1;
  ctx.setLineDash([1, 3]);
  ctx.beginPath();
  ctx.moveTo(truth.x, truth.y);
  ctx.lineTo(est.x, est.y);
  ctx.stroke();
  ctx.setLineDash([]);

  // Reticle on the real cursor: a ring and four ticks, slowly turning.
  const spin = (now / 1000) * 0.9;
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 1;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(truth.x, truth.y, 9, 0, Math.PI * 2);
  for (let k = 0; k < 4; k++) {
    const a = spin + (k * Math.PI) / 2;
    ctx.moveTo(truth.x + Math.cos(a) * 12, truth.y + Math.sin(a) * 12);
    ctx.lineTo(truth.x + Math.cos(a) * 17, truth.y + Math.sin(a) * 17);
  }
  ctx.stroke();

  // Labels.
  ctx.font = MONO;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = accent;
  ctx.fillText(`true ${Math.round(truth.x)},${Math.round(truth.y)}`, truth.x + 18, truth.y + 14);
  ctx.fillStyle = fg;
  ctx.globalAlpha = 0.75;
  ctx.textBaseline = "bottom";
  ctx.fillText(`est ±${Math.round(Math.sqrt(xx + yy))}px · err ${Math.round(err)}px`, est.x + 12, est.y - 10);

  ctx.restore();
}
