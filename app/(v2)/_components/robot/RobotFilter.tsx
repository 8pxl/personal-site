"use client";

import { useEffect, useRef } from "react";
import { gsap } from "gsap";
import { World, gauss, MAX_RANGE, type Rect } from "../particle-filter/mcl";
import { collectObstacles } from "../particle-filter/ParticleFilter";
import { drawCloud, LINGER_MS } from "../particle-filter/draw";
import { Planner } from "./planner";
import { RobotSim, RADIUS } from "./sim";
import { PoseFilter, SENSOR_ANGLES } from "./poseFilter";
import { purePursuit } from "./controller";

// A small robot that lives on the page and drives to your cursor, around the
// text, photos and videos. It steers by where it *believes* it is: a particle
// filter fed by its noisy wheel odometry and three range sensors. Pick it up
// and drop it somewhere and it's kidnapped: the filter loses it and searches.
// With the cursor gone it drives back to its dock beside your name.
//
// Everything is in page coordinates (x across, y down from the top of the
// content), so the robot sits among the content and scrolls with it.

const PARTICLES = 1000;
const TIERS = [1000, 600, 350]; // adaptive quality, as in the cursor filter
const SLOW_MS = 5;
const FAST_MS = 1.5;
const SLOW_FRAMES = 20;
const FAST_FRAMES = 180;
const MARGIN = 6; // px the planner keeps clear of obstacles beyond the robot's radius
const REPLAN_MOVE = 20; // px the goal must move to replan
const REPLAN_EVERY = 0.4; // s, while driving, to absorb belief corrections
const GLIDE_TAU = 0.12; // s
const SEARCH_RATE = 200; // px / sqrt(s), after being dropped
const FOUND_FIT = 0.5;
const ENC_NOISE = 0.03, ENC_TURN_NOISE = 0.05; // wheel encoder noise
const RANGE_NOISE = 1.5, RANGE_NOISE_PER_PX = 0.01;
const GRAB_RADIUS = RADIUS + 8;

export default function RobotFilter() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    const content = document.getElementById("smooth-content");
    // Needs a mouse to chase; touch screens don't get the robot.
    if (!canvas || !ctx || !content || !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let fg = getComputedStyle(canvas).getPropertyValue("--color-fg").trim() || "#1B1917";
    const accent = getComputedStyle(canvas).getPropertyValue("--color-accent").trim() || "#502DFF";

    // How far the content has scrolled (ScrollSmoother moves it by transform).
    const scrollY = () => -Number(gsap.getProperty(content, "y")) || 0;

    const world = new World();
    const planner = new Planner();
    let textPage: Rect[] = [];
    let pageW = 0, pageH = 0;
    let dock = { x: 60, y: 140 };
    let path: number[] | null = null;

    const rebuild = () => {
      const s = scrollY();
      const toPage = (r: Rect): Rect => ({ left: r.left, right: r.right, top: r.top + s, bottom: r.bottom + s });
      const { all, text } = collectObstacles(content);
      const rects = all.map(toPage);
      textPage = text.map(toPage);
      pageW = window.innerWidth;
      pageH = content.offsetHeight;
      world.build(pageW, pageH, rects);
      planner.build(pageW, pageH, rects, RADIUS, MARGIN);
      const name = document.querySelector(".v2-name")?.getBoundingClientRect();
      if (name) dock = { x: Math.max(RADIUS + 12, name.left - 48), y: name.top + s + name.height / 2 };
      path = null;
    };

    // ---- state ----
    let vw = 0, vh = 0;
    rebuild();
    const robot = new RobotSim(dock.x, dock.y, 0);
    const pf = new PoseFilter(PARTICLES);
    pf.init(dock.x, dock.y, 0);
    const drawX = new Float32Array(PARTICLES), drawY = new Float32Array(PARTICLES);
    const viewY = new Float32Array(PARTICLES);
    drawX.set(pf.x);
    drawY.set(pf.y);
    const ranges = new Float32Array(SENSOR_ANGLES.length);
    const valid = new Uint8Array(SENSOR_ANGLES.length);
    let plannedGoal = { x: NaN, y: NaN };
    let sincePlan = 0;
    let arrived = true;
    let searching = false;
    let mouseX = 0, mouseY = 0, present = false;
    let dragging = false, ignoreClick = false;
    let lastMoveAt = 0, lastActivity = 0, settled = true, dirty = true;

    const resize = () => {
      vw = window.innerWidth;
      vh = window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(vw * dpr);
      canvas.height = Math.round(vh * dpr);
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      rebuild();
      dirty = true;
    };

    // Open pop-ups (tooltips, previews) clear the cloud; tracked from their
    // transitions, as in the cursor filter.
    const openCovers = new Set<Element>();
    const isCover = (e: Event) => ((e.target as Element).matches?.("[data-cloud-cover]") ? (e.target as Element) : null);
    const onTransitionRun = (e: Event) => {
      const el = isCover(e);
      if (el) openCovers.add(el);
    };
    const onTransitionEnd = (e: Event) => {
      const el = isCover(e);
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
    const textView: Rect[] = [];

    // ---- drawing ----
    let robotBox = { x0: 0, y0: 0, x1: 0, y1: 0 };
    const draw = (dt: number, scroll: number) => {
      // Clear where the robot and its path were; drawCloud handles its own.
      ctx.clearRect(robotBox.x0, robotBox.y0, robotBox.x1 - robotBox.x0, robotBox.y1 - robotBox.y0);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";

      const n = pf.n;
      for (let i = 0; i < n; i++) viewY[i] = drawY[i] - scroll;
      textView.length = 0;
      for (const r of textPage) {
        if (r.bottom - scroll < -50 || r.top - scroll > vh + 50) continue;
        textView.push({ left: r.left, right: r.right, top: r.top - scroll, bottom: r.bottom - scroll });
      }
      drawCloud(ctx, {
        vw, vh, dt, n, x: drawX, y: viewY, cov: pf.cov, fg,
        text: textView, covers: visibleCovers(), idle: (performance.now() - lastMoveAt) / 1000,
      });

      // Planned path: a faint dotted line from where it thinks it is.
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const grow = (x: number, y: number, r: number) => {
        x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r);
        x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r);
      };
      if (path && path.length >= 2 && !arrived && !dragging) {
        ctx.save();
        ctx.globalAlpha = 0.3;
        ctx.strokeStyle = fg;
        ctx.lineWidth = 1.25;
        ctx.setLineDash([2, 5]);
        ctx.beginPath();
        ctx.moveTo(pf.mean.x, pf.mean.y - scroll);
        grow(pf.mean.x, pf.mean.y - scroll, 2);
        for (let i = 0; i < path.length; i += 2) {
          ctx.lineTo(path[i], path[i + 1] - scroll);
          grow(path[i], path[i + 1] - scroll, 2);
        }
        ctx.stroke();
        ctx.restore();
      }

      // The robot, top-down, at its true pose: body, two wheels, and a front
      // sensor in the accent colour.
      const rx = robot.x, ry = robot.y - scroll;
      ctx.save();
      ctx.translate(rx, ry);
      ctx.rotate(robot.th);
      if (dragging) ctx.scale(1.12, 1.12);
      ctx.globalAlpha = 1;
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.roundRect(-8, -12, 14, 4, 1.5);
      ctx.roundRect(-8, 8, 14, 4, 1.5);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(-10, -9, 20, 18, 5);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(6, 0, 2.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      grow(rx, ry, 18);
      robotBox = { x0: Math.floor(x0), y0: Math.floor(y0), x1: Math.ceil(x1), y1: Math.ceil(y1) };
    };

    const glide = (dt: number) => {
      const k = reduceMotion ? 1 : 1 - Math.exp(-dt / GLIDE_TAU);
      let maxGap = 0;
      for (let i = 0; i < pf.n; i++) {
        const gx = pf.x[i] - drawX[i], gy = pf.y[i] - drawY[i];
        drawX[i] += gx * k;
        drawY[i] += gy * k;
        maxGap = Math.max(maxGap, Math.abs(gx), Math.abs(gy));
      }
      return maxGap < 0.25;
    };

    // ---- adaptive quality ----
    let workAvg = 0, slowFor = 0, fastFor = 0, tier = 0;
    const adapt = (ms: number) => {
      workAvg += (ms - workAvg) * 0.1;
      slowFor = workAvg > SLOW_MS ? slowFor + 1 : 0;
      fastFor = workAvg < FAST_MS ? fastFor + 1 : 0;
      let next = tier;
      if (slowFor >= SLOW_FRAMES && tier < TIERS.length - 1) next = tier + 1;
      else if (fastFor >= FAST_FRAMES && tier > 0) next = tier - 1;
      if (next === tier) return;
      const before = pf.n;
      tier = next;
      pf.setCount(TIERS[tier]);
      for (let i = before; i < pf.n; i++) {
        drawX[i] = pf.x[i];
        drawY[i] = pf.y[i];
      }
      slowFor = fastFor = 0;
      workAvg = (SLOW_MS + FAST_MS) / 2;
    };

    // ---- the loop ----
    const tick = (_time: number, deltaMs: number) => {
      const dt = Math.min(deltaMs / 1000, 0.05);
      const now = performance.now();
      const scroll = scrollY();
      const goal = present ? { x: mouseX, y: mouseY + scroll } : dock;
      const goalMoved = Math.hypot(goal.x - plannedGoal.x, goal.y - plannedGoal.y) > REPLAN_MOVE;
      const busy = dragging || searching || !arrived || goalMoved || robot.v !== 0 || robot.w !== 0;
      if (busy || !settled || dirty) lastActivity = now;
      if (!busy && settled && !dirty && now - lastActivity > LINGER_MS) return;
      const workStart = now;
      dirty = false;

      let ds = 0, dth = 0;
      if (dragging) {
        robot.v = robot.w = 0;
        lastMoveAt = now;
      } else {
        sincePlan += dt;
        if (goalMoved || !path || (!arrived && sincePlan > REPLAN_EVERY)) {
          path = planner.plan(pf.mean.x, pf.mean.y, goal.x, goal.y);
          plannedGoal = { x: goal.x, y: goal.y };
          sincePlan = 0;
        }
        const cmd = path ? purePursuit(pf.mean, path) : { v: 0, w: 0, arrived: true };
        arrived = cmd.arrived;
        ({ ds, dth } = robot.step(cmd.v, cmd.w, dt, planner));
        if (Math.abs(ds) > 0.01 || Math.abs(dth) > 1e-4) lastMoveAt = now;
      }

      // Localise: only while it moves or searches (like AMCL, a parked robot
      // doesn't update, so a still robot gets a still cloud).
      const moved = Math.abs(ds) > 0.01 || Math.abs(dth) > 1e-4;
      if (!dragging && (moved || searching)) {
        if (searching) pf.diffuse(SEARCH_RATE * Math.sqrt(dt), pageW, pageH);
        pf.predict(ds * (1 + gauss() * ENC_NOISE), dth * (1 + gauss() * ENC_TURN_NOISE), pageW, pageH);
        for (let b = 0; b < SENSOR_ANGLES.length; b++) {
          const a = robot.th + SENSOR_ANGLES[b];
          const t = world.raycast(robot.x, robot.y, Math.cos(a), Math.sin(a));
          valid[b] = t < MAX_RANGE ? 1 : 0;
          ranges[b] = Math.max(0, t + gauss() * (RANGE_NOISE + RANGE_NOISE_PER_PX * t));
        }
        pf.correct(world, ranges, valid);
        if (searching && pf.bestFit > FOUND_FIT) searching = false;
      }

      settled = glide(dt);
      draw(dt, scroll);
      if (moved) adapt(performance.now() - workStart);
    };

    // ---- input ----
    const robotScreen = () => ({ x: robot.x, y: robot.y - scrollY() });
    const nearRobot = (x: number, y: number) => {
      const r = robotScreen();
      return Math.hypot(x - r.x, y - r.y) < GRAB_RADIUS;
    };
    let cursorSet = false;
    const setCursor = (c: string | null) => {
      document.documentElement.style.cursor = c ?? "";
      cursorSet = !!c;
    };
    const onMove = (e: PointerEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
      present = true;
      if (dragging) {
        robot.x = Math.min(pageW - RADIUS, Math.max(RADIUS, e.clientX));
        robot.y = Math.min(pageH - RADIUS, Math.max(RADIUS, e.clientY + scrollY()));
      } else if (nearRobot(e.clientX, e.clientY)) setCursor("grab");
      else if (cursorSet) setCursor(null);
    };
    // Capture phase, so grabbing the robot wins over whatever is under it
    // (e.g. the photo pile's own drag).
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || !nearRobot(e.clientX, e.clientY)) return;
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      path = null;
      setCursor("grabbing");
    };
    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      ignoreClick = true;
      // Kidnapped: the filter never saw the move. It searches outward from
      // where it last believed the robot was until the readings fit again.
      searching = true;
      arrived = false;
      setCursor("grab");
    };
    const onClick = (e: MouseEvent) => {
      if (ignoreClick) {
        ignoreClick = false;
        e.stopPropagation();
        return;
      }
      if (e.button !== 0) return;
      if ((e.target as Element | null)?.closest("a, button, input, textarea, select, label, [role='button']")) return;
      // Global localisation from scratch: it has to work out where it is.
      pf.scatter(pageW, pageH);
      searching = false;
      settled = false;
    };
    const onLeave = () => {
      present = false; // back to the dock
    };
    const onVisibility = () => {
      if (document.hidden) onLeave();
    };
    let themeFg = fg;
    const onTheme = () => {
      themeFg = getComputedStyle(canvas).getPropertyValue("--color-fg").trim() || themeFg;
      fg = themeFg;
      dirty = true;
    };

    resize();
    const ro = new ResizeObserver(() => {
      rebuild();
      dirty = true;
    });
    ro.observe(content);
    document.fonts?.ready.then(() => {
      rebuild();
      dirty = true;
    });
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerdown", onDown, { capture: true });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("click", onClick, { capture: true });
    window.addEventListener("blur", onLeave);
    window.addEventListener("v2-theme", onTheme);
    document.documentElement.addEventListener("pointerleave", onLeave);
    document.addEventListener("visibilitychange", onVisibility);
    content.addEventListener("transitionrun", onTransitionRun);
    content.addEventListener("transitionend", onTransitionEnd);
    content.addEventListener("transitioncancel", onTransitionEnd);
    gsap.ticker.add(tick);

    return () => {
      gsap.ticker.remove(tick);
      ro.disconnect();
      if (cursorSet) setCursor(null);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerdown", onDown, { capture: true });
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("click", onClick, { capture: true });
      window.removeEventListener("blur", onLeave);
      window.removeEventListener("v2-theme", onTheme);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      content.removeEventListener("transitionrun", onTransitionRun);
      content.removeEventListener("transitionend", onTransitionEnd);
      content.removeEventListener("transitioncancel", onTransitionEnd);
    };
  }, []);

  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed top-0 left-0 z-10" />;
}
