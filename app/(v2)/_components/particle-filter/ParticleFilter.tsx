"use client";

import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { ScrollSmoother } from "gsap/ScrollSmoother";
import { BEAMS, BEAM_COS, BEAM_SIN, MAX_RANGE, Mcl, World, gauss, type Rect } from "./mcl";
import type { Renderer } from "./renderers";

const PARTICLES = 1500;
// The filter's own defaults; a renderer may override them.
const DEFAULT_TUNING = (() => {
  const m = new Mcl(1);
  return { errSigma: m.errSigma, temper: m.temper };
})();

// Odometry noise: the deltas the filter is told are off by ~8% plus jitter.
const ODO_SCALE_NOISE = 0.08;
const ODO_NOISE = 0.4; // px
// TOF noise grows with distance, like the real thing.
const RANGE_NOISE = 1.5; // px
const RANGE_NOISE_PER_PX = 0.01;
// Slowly drifting sensor bias the filter doesn't model (it assumes clean,
// independent noise). The mismatch makes the estimate creep while the cursor
// sits still, which is why real AMCL skips updates when stationary.
const RANGE_BIAS = 5; // px, spread of each beam's bias
const RANGE_BIAS_TAU = 6; // s
const ODO_BIAS = 6; // px/s, spread of the odometry's velocity bias
const ODO_BIAS_TAU = 8; // s
// Drawn dots trail their particles by this time constant, so resampling and
// injection read as particles flowing rather than teleporting.
const GLIDE_TAU = 0.12; // s
// Search after the cursor comes back from outside the window: the cloud
// random-walks outward from where it was (~SEARCH_RATE px rms after 1s,
// growing with sqrt(time)) until a particle explains every reading this well.
const SEARCH_RATE = 200; // px / sqrt(s)
const FOUND_FIT = 0.5;

// One step of an Ornstein-Uhlenbeck process: a value that wanders randomly
// but is pulled back toward zero, with spread `sigma` and memory `tau`.
const ou = (v: number, sigma: number, tau: number, dt: number) => {
  const decay = Math.exp(-dt / tau);
  return v * decay + gauss() * sigma * Math.sqrt(1 - decay * decay);
};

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
export default function ParticleFilter({ renderer }: { renderer: Renderer }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // Swappable without restarting the filter.
  const rendererRef = useRef(renderer);
  const redrawRef = useRef(() => {});
  const mclRef = useRef<Mcl | null>(null);
  useEffect(() => {
    rendererRef.current = renderer;
    const mcl = mclRef.current;
    if (mcl) {
      mcl.errSigma = renderer.tuning?.errSigma ?? DEFAULT_TUNING.errSigma;
      mcl.temper = renderer.tuning?.temper ?? DEFAULT_TUNING.temper;
    }
    redrawRef.current();
  }, [renderer]);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    // Needs a mouse; touch has no hovering pointer to track.
    if (!canvas || !ctx || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    const styles = getComputedStyle(canvas);
    const fg = styles.getPropertyValue("--color-fg").trim() || "#1B1917";
    const bg = styles.getPropertyValue("--color-bg").trim() || "#FFF8F1";
    const accent = styles.getPropertyValue("--color-accent").trim() || "#502DFF";
    const root = document.getElementById("smooth-content");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const world = new World();
    const mcl = new Mcl(PARTICLES);
    mclRef.current = mcl;
    mcl.errSigma = rendererRef.current.tuning?.errSigma ?? DEFAULT_TUNING.errSigma;
    mcl.temper = rendererRef.current.tuning?.temper ?? DEFAULT_TUNING.temper;
    const ranges = new Float32Array(BEAMS);
    const valid = new Uint8Array(BEAMS);
    const rangeBias = new Float32Array(BEAMS);
    let odoBiasX = 0, odoBiasY = 0;
    // Where each particle is drawn; glides toward the particle's state.
    const drawX = new Float32Array(PARTICLES);
    const drawY = new Float32Array(PARTICLES);

    let vw = 0, vh = 0;
    let mouseX = 0, mouseY = 0, lastX = 0, lastY = 0;
    let present = false; // cursor inside the window
    // The next movement is a jump the odometry didn't see: the first one ever
    // (particles are already uniform), or a return from outside the window.
    let kidnapped = true;
    let everPresent = false;
    // Lost the cursor (it came back from outside the window): the cloud stays
    // where it was and spreads outward until the readings find it.
    let searching = false;
    // Where the search started and when, for renderers that show it.
    let searchX = 0, searchY = 0, searchStart = 0;
    // Where each true beam reading landed, and the text box it hit (if any).
    const beams = Array.from({ length: BEAMS }, () => ({ x: 0, y: 0, hit: null as Rect | null, valid: false }));
    let mapDirty = true;
    let lastScroll = NaN;
    let scattered = false;
    let settled = true; // drawn dots have caught up with the particles
    let moved = false; // pointer moved since the last filter step
    let lastActivity = 0; // for renderers that keep fading after settling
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

    const draw = (dt: number) => {
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      rendererRef.current.draw(ctx, {
        vw, vh, dt, n: PARTICLES, x: drawX, y: drawY,
        mean: mcl.mean, cov: mcl.cov, present, fg, bg, accent,
        search: searching
          ? { x: searchX, y: searchY, elapsed: (performance.now() - searchStart) / 1000, rate: SEARCH_RATE }
          : null,
        beams,
      });
    };
    redrawRef.current = () => {
      ctx.clearRect(0, 0, vw, vh);
      settled = false;
    };

    // Moves the drawn dots toward the particles; returns whether they've
    // caught up.
    const glide = (dt: number) => {
      const k = reduceMotion ? 1 : 1 - Math.exp(-dt / GLIDE_TAU);
      const { x, y } = mcl;
      let maxGap = 0;
      for (let i = 0; i < PARTICLES; i++) {
        const gx = x[i] - drawX[i], gy = y[i] - drawY[i];
        drawX[i] += gx * k;
        drawY[i] += gy * k;
        maxGap = Math.max(maxGap, Math.abs(gx), Math.abs(gy));
      }
      return maxGap < 0.25;
    };

    // Runs on GSAP's ticker, after ScrollSmoother has moved the content this
    // frame. The filter steps only on frames where the cursor moved (or the
    // text moved under it), like AMCL skipping updates while stationary: a
    // still cursor gets a still cloud. Otherwise it just finishes gliding the
    // dots into place, then does nothing.
    const tick = (_time: number, deltaMs: number) => {
      if (!active) return;
      const dt = Math.min(deltaMs / 1000, 0.05);

      const scroll = ScrollSmoother.get()?.scrollTop() ?? window.scrollY;
      if (scroll !== lastScroll) {
        lastScroll = scroll;
        mapDirty = true;
      }
      // A search keeps stepping even while the cursor is still.
      const step = present && (moved || mapDirty || searching);
      const now = performance.now();
      if (step || !settled) lastActivity = now;
      const lingering = now - lastActivity < (rendererRef.current.lingerMs ?? 0);
      if (!step && scattered && settled && !lingering) return;

      if (mapDirty) {
        world.build(vw, vh, collectTextRects(root));
        mapDirty = false;
      }
      if (!scattered) {
        mcl.scatter(vw, vh);
        drawX.set(mcl.x);
        drawY.set(mcl.y);
        scattered = true;
      }

      if (step) {
        moved = false;
        // Odometry: the true delta, scaled wrong, jittered and biased.
        let dx = mouseX - lastX, dy = mouseY - lastY;
        if (kidnapped) {
          dx = dy = 0;
          kidnapped = false;
        }
        if (searching) mcl.diffuse(SEARCH_RATE * Math.sqrt(dt), vw, vh);
        lastX = mouseX;
        lastY = mouseY;
        odoBiasX = ou(odoBiasX, ODO_BIAS, ODO_BIAS_TAU, dt);
        odoBiasY = ou(odoBiasY, ODO_BIAS, ODO_BIAS_TAU, dt);
        mcl.predict(
          dx * (1 + gauss() * ODO_SCALE_NOISE) + gauss() * ODO_NOISE + odoBiasX * dt,
          dy * (1 + gauss() * ODO_SCALE_NOISE) + gauss() * ODO_NOISE + odoBiasY * dt,
          dt,
          vw,
          vh
        );

        // TOF readings from the true cursor: noise plus each beam's bias.
        for (let b = 0; b < BEAMS; b++) {
          rangeBias[b] = ou(rangeBias[b], RANGE_BIAS, RANGE_BIAS_TAU, dt);
          const t = world.raycast(mouseX, mouseY, BEAM_COS[b], BEAM_SIN[b]);
          beams[b].x = mouseX + t * BEAM_COS[b];
          beams[b].y = mouseY + t * BEAM_SIN[b];
          beams[b].hit = world.lastHit;
          beams[b].valid = t < MAX_RANGE;
          valid[b] = t < MAX_RANGE ? 1 : 0;
          ranges[b] = Math.max(0, t + rangeBias[b] + gauss() * (RANGE_NOISE + RANGE_NOISE_PER_PX * t));
        }
        mcl.correct(world, ranges, valid);
        if (searching && mcl.bestFit > FOUND_FIT) searching = false;
      }

      settled = glide(dt);
      draw(dt);
    };

    const onMove = (e: PointerEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
      moved = true;
      if (!present) {
        // Coming back from outside the window: no odometry for the jump.
        // The first entry ever starts from the uniform spread; later ones
        // keep the cloud and search outward from it.
        kidnapped = true;
        searching = everPresent;
        if (searching) {
          searchX = mcl.mean.x;
          searchY = mcl.mean.y;
          searchStart = performance.now();
        }
        everPresent = true;
      }
      present = true;
    };
    // Click anywhere (but on a link or control) to throw the filter back to
    // a uniform spread and watch it re-converge; the dots glide out.
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || !scattered) return;
      if ((e.target as Element | null)?.closest("a, button, input, textarea, select, label, [role='button']")) return;
      mcl.scatter(vw, vh);
      searching = false; // already as spread out as it gets
      settled = false;
    };
    const onLeave = () => {
      present = false;
      settled = false; // let the dots finish gliding
    };
    // Switching tabs or windows also loses the cursor: whatever position it
    // comes back at is a jump the odometry didn't see.
    const onVisibility = () => {
      if (document.hidden) onLeave();
    };

    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("click", onClick);
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("blur", onLeave);
    document.addEventListener("visibilitychange", onVisibility);
    document.addEventListener("animationend", onIntroEnd);
    const ro = new ResizeObserver(() => { mapDirty = true; });
    if (root) ro.observe(root);
    document.fonts?.ready.then(() => { mapDirty = true; });
    gsap.ticker.add(tick);

    return () => {
      redrawRef.current = () => {};
      gsap.ticker.remove(tick);
      ro.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("click", onClick);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("blur", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("animationend", onIntroEnd);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed top-0 left-0 z-10" />;
}
