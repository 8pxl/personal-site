"use client";

import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollSmoother } from "gsap/ScrollSmoother";
import { MAX_BEAMS, beams, setBeams, Mcl, World, gauss, type Rect } from "./mcl";
import { drawCloud, LINGER_MS } from "./draw";
import { drawDebug, resetDebugTrail } from "./debug";
import { DEFAULTS, RANGE_MAX, mclSettings } from "./settings";

const PARTICLES = 1500;
// Most particles awesome mode can ask for.
const CAPACITY = 3000;
// Adaptive quality: if the filter's per-frame work (step + draw) runs long
// on a slow device, use fewer particles; step back up when there's room.
// Fast machines stay at the top tier.
const TIERS = [1500, 900, 500];
const SLOW_MS = 5; // average work per frame above this: step down
const FAST_MS = 1.5; // below this for a while: step up
const SLOW_FRAMES = 20;
const FAST_FRAMES = 180;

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
// How far around the word "unreliable" its rescatter reaches (KidnapWord).
const KIDNAP_RADIUS = 400; // px
const KIDNAP_BURST = 8; // px: how tightly the dots start bunched on the word

// One step of an Ornstein-Uhlenbeck process: a value that wanders randomly
// but is pulled back toward zero, with spread `sigma` and memory `tau`.
const ou = (v: number, sigma: number, tau: number, dt: number) => {
  const decay = Math.exp(-dt / tau);
  return v * decay + gauss() * sigma * Math.sqrt(1 - decay * decay);
};

// What the beams can hit: the line boxes of every visible text node, plus
// media (videos, and anything marked data-obstacle, like the photo pile) as
// solid boxes. Text is also returned on its own: only text gets the cloud
// faded behind it. Text inside pop-ups (data-cloud-cover: tooltips, link
// previews) is skipped; it's usually hidden.
function collectObstacles(root: Element | null): { all: Rect[]; text: Rect[] } {
  const rects: Rect[] = [];
  if (!root) return { all: rects, text: rects };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement?.closest("[data-cloud-cover]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  });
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
  const all = rects.slice();
  for (const el of root.querySelectorAll("video, [data-obstacle]")) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) all.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  }
  return { all, text: rects };
}

// Starts this long after load, at the next idle moment (or 0.5s later at
// most). Its first getContext() sets up a GPU-backed full-screen canvas,
// which blocks the main thread; at load that froze the intro animations.
const START_DELAY = 1000; // ms

// Live particle filter tracking the mouse: a fixed canvas over the page.
export default function ParticleFilter() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    let idle = 0;
    const go = () => setStarted(true);
    const timer = window.setTimeout(() => {
      if ("requestIdleCallback" in window) idle = window.requestIdleCallback(go, { timeout: 500 });
      else go();
    }, START_DELAY);
    return () => {
      window.clearTimeout(timer);
      if (idle) window.cancelIdleCallback(idle);
    };
  }, []);

  useEffect(() => {
    if (!started) return;
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    // Needs a mouse; touch has no hovering pointer to track.
    if (!canvas || !ctx || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    let fg = getComputedStyle(canvas).getPropertyValue("--color-fg").trim() || "#1B1917";
    let bg = getComputedStyle(canvas).getPropertyValue("--color-bg").trim() || "#FFF8F1";
    let accent = getComputedStyle(canvas).getPropertyValue("--color-accent").trim() || "#1F4DFF";
    // Themes (prototype) can change the text colour; follow it.
    const onTheme = () => {
      fg = getComputedStyle(canvas).getPropertyValue("--color-fg").trim() || fg;
      bg = getComputedStyle(canvas).getPropertyValue("--color-bg").trim() || bg;
      accent = getComputedStyle(canvas).getPropertyValue("--color-accent").trim() || accent;
      settled = false;
    };
    window.addEventListener("v2-theme", onTheme);
    const root = document.getElementById("smooth-content");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const world = new World();
    let textRects: Rect[] = [];
    // Pop-ups that are showing right now (tooltips, link previews): the cloud
    // is erased over them entirely. Which ones are open is tracked from their
    // CSS transitions (they all open and close with one), not by reading
    // every pop-up's style each frame, which forced a style + layout pass per
    // frame. Only open ones are measured.
    const openCovers = new Set<Element>();
    const coverOf = (e: Event) => {
      const el = e.target as Element;
      return el.matches?.("[data-cloud-cover]") ? el : null;
    };
    const onTransitionRun = (e: Event) => {
      const el = coverOf(e);
      if (el) openCovers.add(el); // opening or closing: measure until it ends
    };
    const onTransitionEnd = (e: Event) => {
      const el = coverOf(e);
      if (el && parseFloat(getComputedStyle(el).opacity) < 0.02) openCovers.delete(el);
    };
    const covers: Rect[] = [];
    const visibleCovers = () => {
      covers.length = 0;
      for (const el of openCovers) {
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) covers.push({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      }
      return covers;
    };
    const mcl = new Mcl(CAPACITY);
    mcl.setCount(PARTICLES);
    const ranges = new Float32Array(MAX_BEAMS);
    const rangeBias = new Float32Array(MAX_BEAMS);
    let readCount = 0; // beams in the last set of readings (for the debug view)
    let odoBiasX = 0, odoBiasY = 0;
    // Where each particle is drawn; glides toward the particle's state.
    const drawX = new Float32Array(CAPACITY);
    const drawY = new Float32Array(CAPACITY);
    // Awesome mode's knobs (settings.ts), as last applied.
    let cfg = mclSettings.effective();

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
    // The window lost focus (another window or tab). The cursor can come back
    // anywhere (cmd-tab, then a click into the page), so instead of searching
    // outward from the old spot, which with three readings often locked onto
    // a wrong look-alike place, the filter starts over from a uniform spread,
    // like the first load: the kidnapped robot problem.
    let wasAway = false;
    let mapDirty = true;
    let lastScroll = NaN;
    let scattered = false;
    let settled = true; // drawn dots have caught up with the particles
    let moved = false; // pointer moved since the last filter step
    let lastActivity = 0; // for renderers that keep fading after settling
    // "v2-kidnap" (KidnapWord, the word "unreliable"): throw the filter back
    // to a uniform spread within KIDNAP_RADIUS of the word, shown at once.
    // Centred on the word, not the estimate: hovering it says the cursor is
    // there, so the spread always covers the cursor. Done on the next tick.
    let rescatter: { x: number; y: number } | null = null;
    const onKidnap = (e: Event) => {
      rescatter = (e as CustomEvent<{ x: number; y: number }>).detail ?? null;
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

    // The real cursor is hidden (v2.css); a solid dot at the centre of the
    // cloud (the filter's estimate) stands in for it, always at full
    // strength. Lightly smoothed so it doesn't jitter with each frame's noise.
    let arrowX = NaN, arrowY = NaN;
    let arrowBox = { x: 0, y: 0, w: 0, h: 0 };
    const ARROW_TAU = 0.04; // s
    const DOT = 4; // px radius (8px across)
    // Over something clickable the dot expands into a ring: it grows to
    // HOVER_R while a page-coloured disc grows out from its centre, leaving a RING-
    // thick black edge. Eased toward its target (~60ms), both ways.
    const CLICKABLE = "a, button, [role='button'], label, summary, input, select, textarea";
    const HOVER_R = 7; // px (14px across)
    const RING = 3; // px
    const HOVER_TAU = 0.06; // s
    let overClickable = false;
    // Over awesome mode's controls: the real cursor shows there, not the dot.
    let overPanel = false;
    let hoverT = 0;

    // Awesome mode's debug view (debug.ts) draws over the whole canvas, so
    // the whole canvas is cleared the frame after.
    let debugDrawn = false;

    const draw = (dt: number) => {
      if (debugDrawn) {
        ctx.clearRect(0, 0, vw, vh);
        debugDrawn = false;
      } else ctx.clearRect(arrowBox.x, arrowBox.y, arrowBox.w, arrowBox.h);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      const open = visibleCovers();
      drawCloud(ctx, { vw, vh, dt, n: mcl.n, x: drawX, y: drawY, cov: mcl.cov, fg, text: textRects, covers: open });

      arrowBox = { x: 0, y: 0, w: 0, h: 0 };
      if (!present) {
        arrowX = arrowY = NaN;
        resetDebugTrail();
        return;
      }
      const k = reduceMotion || Number.isNaN(arrowX) ? 1 : 1 - Math.exp(-dt / ARROW_TAU);
      arrowX = Number.isNaN(arrowX) ? mcl.mean.x : arrowX + (mcl.mean.x - arrowX) * k;
      arrowY = Number.isNaN(arrowY) ? mcl.mean.y : arrowY + (mcl.mean.y - arrowY) * k;
      if (cfg.debug) {
        drawDebug(ctx, {
          now: performance.now(),
          fg,
          accent,
          world,
          maxRange: mcl.maxRange,
          ranges,
          readCount,
          truth: { x: mouseX, y: mouseY },
          est: { x: arrowX, y: arrowY },
          cov: mcl.cov,
          n: mcl.n,
          px: drawX,
          py: drawY,
        });
        debugDrawn = true;
        // Not over open pop-ups (awesome mode's own popover above all): the
        // canvas sits above the page, so it would draw over the controls.
        for (const r of open) ctx.clearRect(r.left, r.top, r.right - r.left, r.bottom - r.top);
      }
      if (overPanel) return;
      // Solid, at full strength: the cloud's drawing leaves the context's
      // alpha at whatever the rings faded to, so reset it first.
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      const target = overClickable ? 1 : 0;
      hoverT = reduceMotion ? target : hoverT + (target - hoverT) * (1 - Math.exp(-dt / HOVER_TAU));
      if (Math.abs(target - hoverT) < 0.002) hoverT = target;
      const R = DOT + (HOVER_R - DOT) * hoverT;
      ctx.beginPath();
      ctx.arc(arrowX, arrowY, R, 0, Math.PI * 2);
      ctx.fillStyle = fg;
      ctx.fill();
      const inner = (R - RING) * hoverT;
      if (inner > 0.2) {
        ctx.beginPath();
        ctx.arc(arrowX, arrowY, inner, 0, Math.PI * 2);
        ctx.fillStyle = bg; // the page colour, as if the ring were cut out
        ctx.fill();
      }
      const r = R + 2;
      arrowBox = { x: Math.floor(arrowX - r), y: Math.floor(arrowY - r), w: Math.ceil(r * 2) + 1, h: Math.ceil(r * 2) + 1 };
    };

    // Moves the drawn dots toward the particles; returns whether they've
    // caught up.
    const glide = (dt: number) => {
      const k = reduceMotion ? 1 : 1 - Math.exp(-dt / GLIDE_TAU);
      const { x, y } = mcl;
      let maxGap = 0;
      for (let i = 0; i < mcl.n; i++) {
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
      // Nothing on screen until the cursor first moves: then the particles
      // appear spread across the page and start converging.
      if (!everPresent) return;
      const dt = Math.min(deltaMs / 1000, 0.05);

      const scroll = ScrollSmoother.get()?.scrollTop() ?? window.scrollY;
      if (scroll !== lastScroll) {
        lastScroll = scroll;
        mapDirty = true;
      }
      // A search keeps stepping even while the cursor is still.
      const now = performance.now();
      // Kidnapped: start over from a uniform spread (even if the cursor is
      // still).
      if (rescatter && scattered) {
        mcl.scatterAround(rescatter.x, rescatter.y, KIDNAP_RADIUS, vw, vh);
        // The dots burst out of the word: they start bunched on it and the
        // glide (GLIDE_TAU) carries them out to their new spots, ease-out,
        // trailing streaks.
        for (let i = 0; i < mcl.n; i++) {
          drawX[i] = rescatter.x + gauss() * KIDNAP_BURST;
          drawY[i] = rescatter.y + gauss() * KIDNAP_BURST;
        }
        rescatter = null;
        searching = false;
        settled = false;
      }
      const step = present && (moved || mapDirty || searching);
      if (step || !settled) lastActivity = now;
      const lingering = now - lastActivity < LINGER_MS;
      // The debug view animates, so it keeps drawing while the cursor's in.
      if (!step && scattered && settled && !lingering && !(cfg.debug && present)) return;

      const workStart = performance.now();
      if (mapDirty) {
        const obstacles = collectObstacles(root);
        world.build(vw, vh, obstacles.all);
        textRects = obstacles.text;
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

        // TOF readings from the true cursor: noise plus each beam's bias,
        // capped at the sensor's range (a reading at the cap is "no return").
        const reach = mcl.maxRange;
        for (let b = 0; b < beams.n; b++) {
          rangeBias[b] = ou(rangeBias[b], RANGE_BIAS, RANGE_BIAS_TAU, dt);
          const t = world.raycast(mouseX, mouseY, beams.cos[b], beams.sin[b]);
          ranges[b] =
            t >= reach
              ? reach
              : Math.min(reach, Math.max(0, t + rangeBias[b] + gauss() * (RANGE_NOISE + RANGE_NOISE_PER_PX * t)));
        }
        readCount = beams.n;
        mcl.correct(world, ranges);
        if (searching && mcl.bestFit > FOUND_FIT) searching = false;
      }

      settled = glide(dt);
      draw(dt);
      if (step) adapt(performance.now() - workStart);
      readout(now);
    };

    const setParticles = (count: number) => {
      const before = mcl.n;
      mcl.setCount(count);
      // New particles appear where their copies are drawn.
      for (let i = before; i < mcl.n; i++) {
        drawX[i] = mcl.x[i];
        drawY[i] = mcl.y[i];
      }
    };

    // Average work per stepped frame; steps the particle count between tiers
    // (not while awesome mode has set a count).
    let workAvg = 0, slowFor = 0, fastFor = 0, tier = 0;
    const adapt = (ms: number) => {
      workAvg += (ms - workAvg) * 0.1;
      if (cfg.particles !== DEFAULTS.particles) return;
      slowFor = workAvg > SLOW_MS ? slowFor + 1 : 0;
      fastFor = workAvg < FAST_MS ? fastFor + 1 : 0;
      let next = tier;
      if (slowFor >= SLOW_FRAMES && tier < TIERS.length - 1) next = tier + 1;
      else if (fastFor >= FAST_FRAMES && tier > 0) next = tier - 1;
      if (next === tier) return;
      tier = next;
      setParticles(TIERS[tier]);
      slowFor = fastFor = 0;
      workAvg = (SLOW_MS + FAST_MS) / 2;
    };

    // Awesome mode's live numbers, written straight into the panel's
    // readout (if it's open) a few times a second, not through React.
    let readoutAt = 0;
    const readout = (now: number) => {
      if (!mclSettings.get().on || now - readoutAt < 150) return;
      readoutAt = now;
      const el = document.getElementById("mcl-readout");
      if (!el) return;
      const error = present ? `${Math.round(Math.hypot(mcl.mean.x - mouseX, mcl.mean.y - mouseY))}px` : "–";
      const spread = Math.round(Math.sqrt(mcl.cov.xx + mcl.cov.yy));
      el.textContent = `error ${error} · spread ${spread}px · ${mcl.n} particles · ${workAvg.toFixed(1)}ms`;
    };

    // Applies awesome mode's knobs (and puts them back when it's turned off),
    // redrawing even if the cursor is still.
    const applySettings = () => {
      cfg = mclSettings.effective();
      setBeams(cfg.rays);
      mcl.maxRange = cfg.range >= RANGE_MAX ? Infinity : cfg.range;
      setParticles(cfg.particles !== DEFAULTS.particles ? cfg.particles : TIERS[tier]);
      settled = false;
    };

    const onMove = (e: PointerEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
      overClickable = !!(e.target as Element | null)?.closest?.(CLICKABLE);
      overPanel = !!(e.target as Element | null)?.closest?.("[data-mcl-panel]");
      moved = true;
      if (!present) {
        // Coming back from outside the window: no odometry for the jump.
        // The first entry ever starts from the uniform spread; later ones
        // keep the cloud and search outward from it.
        kidnapped = true;
        if (wasAway && everPresent && scattered) {
          mcl.scatter(vw, vh);
          searching = false;
          settled = false;
        } else searching = everPresent;
        wasAway = false;
        everPresent = true;
      }
      present = true;
    };
    // Click anywhere (but on a link or control) to throw the filter back to
    // a uniform spread and watch it re-converge; the dots glide out.
    // Where the last press went down, to tell a click from a drag.
    let downX = 0, downY = 0;
    const onDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || !scattered) return;
      const target = e.target as Element | null;
      if (target?.closest("a, button, input, textarea, select, label, [role='button'], [data-mcl-panel]")) return;
      // Not when selecting or reading text: a drag (selecting), a click
      // that leaves a selection, or a click on text (often deselecting)
      // shouldn't throw away the cursor.
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 4) return;
      if (!(window.getSelection()?.isCollapsed ?? true)) return;
      if (target?.closest("p, h1, h2, h3, h4, li, figcaption, blockquote")) return;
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
      if (document.hidden) onAway();
    };
    const onAway = () => {
      onLeave();
      wasAway = true;
    };
    // No native drag and drop (a press on a link, image or selected text
    // that moves a little): the browser shows the system cursor for the
    // whole drag, whatever the CSS says, and the dot stops tracking.
    const onDragStart = (e: DragEvent) => e.preventDefault();

    applySettings();
    const unsubscribe = mclSettings.subscribe(applySettings);
    resize();
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { passive: true });
    window.addEventListener("click", onClick);
    window.addEventListener("v2-kidnap", onKidnap);
    document.addEventListener("dragstart", onDragStart);
    root?.addEventListener("transitionrun", onTransitionRun);
    root?.addEventListener("transitionend", onTransitionEnd);
    root?.addEventListener("transitioncancel", onTransitionEnd);
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("blur", onAway);
    document.addEventListener("visibilitychange", onVisibility);
    const ro = new ResizeObserver(() => { mapDirty = true; });
    if (root) ro.observe(root);
    document.fonts?.ready.then(() => { mapDirty = true; });
    gsap.ticker.add(tick);

    return () => {
      gsap.ticker.remove(tick);
      unsubscribe();
      window.removeEventListener("v2-theme", onTheme);
      window.removeEventListener("v2-kidnap", onKidnap);
      document.removeEventListener("dragstart", onDragStart);
      ro.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("click", onClick);
      root?.removeEventListener("transitionrun", onTransitionRun);
      root?.removeEventListener("transitionend", onTransitionEnd);
      root?.removeEventListener("transitioncancel", onTransitionEnd);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("blur", onAway);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [started]);

  // Above the whole page, so the cloud shows over photos and video; it's
  // partly erased behind text (see knockOutText in draw.ts).
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed top-0 left-0 z-10" />;
}
