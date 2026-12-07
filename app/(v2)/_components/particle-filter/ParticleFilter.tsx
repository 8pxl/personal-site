"use client";

import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollSmoother } from "gsap/ScrollSmoother";
import { BEAMS, BEAM_COS, BEAM_SIN, MAX_RANGE, Mcl, World, gauss, type Rect } from "./mcl";

const PARTICLES = 1500;

// Odometry noise: the deltas the filter is told are off by ~8% plus jitter.
const ODO_SCALE_NOISE = 0.08;
const ODO_NOISE = 0.4; // px
// TOF noise grows with distance, like the real thing.
const RANGE_NOISE = 1.5; // px
const RANGE_NOISE_PER_PX = 0.01;

// Line boxes of every visible text node in the page content: the obstacles.
function collectTextRects(root: Element | null): Rect[] {
  const rects: Rect[] = [];
  if (!root) return rects;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent?.trim()) continue;
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) {
      if (r.width > 0 && r.height > 0) {
        rects.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      }
    }
  }
  return rects;
}

// Live particle filter tracking the mouse: a fixed canvas over the page.
export default function ParticleFilter() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    // Needs a mouse; touch has no hovering pointer to track.
    if (!canvas || !ctx || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    const styles = getComputedStyle(canvas);
    const fg = styles.getPropertyValue("--color-fg").trim() || "#1B1917";
    const accent = styles.getPropertyValue("--color-accent").trim() || "#502DFF";
    const root = document.getElementById("smooth-content");

    const world = new World();
    const mcl = new Mcl(PARTICLES);
    const ranges = new Float32Array(BEAMS);
    const valid = new Uint8Array(BEAMS);

    let vw = 0, vh = 0;
    let mouseX = 0, mouseY = 0, lastX = 0, lastY = 0;
    let present = false; // cursor inside the window
    let kidnapped = true; // next movement is a jump the odometry didn't see
    let moved = false;
    let mapDirty = true;
    let lastScroll = NaN;
    let scattered = false;
    // Hold off while the intro covers the page, so the filter doesn't
    // converge out of sight; it starts from a uniform spread on reveal.
    const intro = document.querySelector(".intro");
    let active = !intro || getComputedStyle(intro).display === "none";
    const onIntroEnd = (e: AnimationEvent) => {
      if (e.animationName !== "intro-out") return;
      active = true;
      scattered = false;
      kidnapped = true;
    };

    const resize = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      mapDirty = true;
    };

    const draw = () => {
      ctx.clearRect(0, 0, vw, vh);

      // Particles: one path, one fill.
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = fg;
      ctx.beginPath();
      const { x, y, n } = mcl;
      for (let i = 0; i < n; i++) ctx.rect(x[i] - 1, y[i] - 1, 2, 2);
      ctx.fill();

      if (!present) {
        ctx.globalAlpha = 1;
        return;
      }

      // TOF beams from the true cursor to where each reading landed.
      ctx.globalAlpha = 0.28;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let b = 0; b < BEAMS; b++) {
        if (!valid[b]) continue;
        ctx.moveTo(mouseX, mouseY);
        ctx.lineTo(mouseX + ranges[b] * BEAM_COS[b], mouseY + ranges[b] * BEAM_SIN[b]);
      }
      ctx.stroke();
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = accent;
      ctx.beginPath();
      for (let b = 0; b < BEAMS; b++) {
        if (!valid[b]) continue;
        ctx.rect(mouseX + ranges[b] * BEAM_COS[b] - 1.5, mouseY + ranges[b] * BEAM_SIN[b] - 1.5, 3, 3);
      }
      ctx.fill();

      // Estimate: weighted mean, with its 2-sigma covariance ellipse.
      const { mean, cov } = mcl;
      const tr = cov.xx + cov.yy;
      const disc = Math.sqrt(Math.max(0, ((cov.xx - cov.yy) / 2) ** 2 + cov.xy ** 2));
      const l1 = tr / 2 + disc, l2 = Math.max(0, tr / 2 - disc);
      const angle = 0.5 * Math.atan2(2 * cov.xy, cov.xx - cov.yy);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = accent;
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
    };

    // Runs on GSAP's ticker, after ScrollSmoother has moved the content this
    // frame. Does nothing at all unless the cursor moved or the page scrolled.
    const tick = () => {
      if (!active) return;
      const scroll = ScrollSmoother.get()?.scrollTop() ?? window.scrollY;
      if (scroll !== lastScroll) {
        lastScroll = scroll;
        mapDirty = true;
      }
      // The text moved under a still cursor: re-sense, no odometry.
      const sense = mapDirty && present;
      if (!moved && !sense && scattered) return;

      if (mapDirty) {
        world.build(vw, vh, collectTextRects(root));
        mapDirty = false;
      }
      if (!scattered) {
        mcl.scatter(vw, vh);
        scattered = true;
      }

      if (moved) {
        let dx = mouseX - lastX, dy = mouseY - lastY;
        if (kidnapped) {
          dx = dy = 0; // teleported: no odometry for this jump
          kidnapped = false;
        }
        mcl.predict(
          dx * (1 + gauss() * ODO_SCALE_NOISE) + gauss() * ODO_NOISE,
          dy * (1 + gauss() * ODO_SCALE_NOISE) + gauss() * ODO_NOISE,
          vw,
          vh
        );
        lastX = mouseX;
        lastY = mouseY;
        moved = false;
      }

      if (present) {
        for (let b = 0; b < BEAMS; b++) {
          const t = world.raycast(mouseX, mouseY, BEAM_COS[b], BEAM_SIN[b]);
          valid[b] = t < MAX_RANGE ? 1 : 0;
          ranges[b] = Math.max(0, t + gauss() * (RANGE_NOISE + RANGE_NOISE_PER_PX * t));
        }
        mcl.correct(world, ranges, valid);
      }
      draw();
    };

    const onMove = (e: PointerEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
      if (!present) {
        present = true;
        kidnapped = true;
      }
      moved = true;
    };
    const onLeave = () => {
      present = false;
      draw();
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    document.addEventListener("animationend", onIntroEnd);
    const ro = new ResizeObserver(() => { mapDirty = true; });
    if (root) ro.observe(root);
    document.fonts?.ready.then(() => { mapDirty = true; });
    gsap.ticker.add(tick);

    return () => {
      gsap.ticker.remove(tick);
      ro.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("animationend", onIntroEnd);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed top-0 left-0 z-10" />;
}
