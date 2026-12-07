"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { gsap } from "gsap";
import { ScrollSmoother } from "gsap/ScrollSmoother";
import { PHOTO_SIZES, mod, photos, pushSample, releaseVelocity } from "./shared";

// Where the grid opens from: the carousel frame that was clicked, how far
// its photo was slid inside it (parallax, px), and whether it was opened
// from the keyboard (then focus moves in and back out again).
export type GridStart = { index: number; rect: DOMRect; shift: number; keyboard: boolean };

const COLS = 8;
const ROWS = 5; // 40 cells for 39 photos: the last cell repeats the first
const FILL = 0.78; // a photo's long side, as a share of its cell
const FOLLOW_TAU = 0.08; // s
const DRAG_TAU = 0.03; // s
const THROW = 0.3; // s of release velocity carried on as a glide

// Cells are square. They're at least big enough that the grid is a column
// and a row wider than the screen each way, so wrapping never shows a seam.
function measure(vw: number, vh: number) {
  const cell = Math.max(vw >= 640 ? 340 : 220, vw / (COLS - 2), vh / (ROWS - 2));
  return { cell, W: COLS * cell, H: ROWS * cell };
}

// A photo's box inside its cell, keeping its aspect ratio.
function box(i: number, cell: number) {
  const p = photos[i % photos.length];
  const s = cell * FILL;
  const r = p.width / p.height;
  return r >= 1 ? { w: s, h: s / r } : { w: s * r, h: s };
}

// Centre of cell i in grid space. Odd columns sit half a cell lower.
function centre(i: number, cell: number) {
  const c = i % COLS;
  const r = Math.floor(i / COLS);
  return { x: c * cell + cell / 2, y: r * cell + cell / 2 + (c % 2) * (cell / 2) };
}

// Full-screen grid of every photo that wraps forever in both directions, so
// you can pan it any way without hitting an edge.
// - Pan by dragging (mouse or touch, with a flick to throw), the wheel or
//   trackpad (both axes), or the arrow keys. Esc or "close" shuts it.
// - Opening: the clicked photo grows from its carousel frame into the
//   middle of the screen, uncropping to its full width on the way, and the
//   rest fade up around it, nearest first. Closing is a quick fade.
// - The page behind stops scrolling while it's open (ScrollSmoother paused).
// - The real cursor (a grab hand) shows here: the particle filter's dot is
//   drawn under it.
// Reduced motion: opens and closes with a short fade; no glide.
export default function PhotoGrid({ start, onClose }: { start: GridStart; onClose: () => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const tiles = useRef<(HTMLDivElement | null)[]>([]);
  const boxes = useRef<(HTMLDivElement | null)[]>([]);
  const closing = useRef(false);
  const [size, setSize] = useState(() => ({ vw: window.innerWidth, vh: window.innerHeight }));
  const { cell } = measure(size.vw, size.vh);
  // Latest size for the frame loop and listeners, which are set up once.
  const sizeRef = useRef(size);
  const [reduce] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  // Pan state lives across resizes (scaled with the cell size).
  const pan = useRef<{ x: number; y: number; tx: number; ty: number; cell: number } | null>(null);
  if (!pan.current) {
    const c = centre(start.index, cell);
    const x = c.x - size.vw / 2;
    const y = c.y - size.vh / 2;
    pan.current = { x, y, tx: x, ty: y, cell };
  }

  const close = () => {
    if (closing.current) return;
    closing.current = true;
    gsap.to(rootRef.current, {
      autoAlpha: 0,
      duration: reduce ? 0.15 : 0.2,
      ease: "power1.out",
      onComplete: onClose,
    });
  };

  // Place every tile for the current pan. Runs before paint on open (so
  // the opening animation has the right target) and then every frame.
  const place = () => {
    const p = pan.current!;
    const { cell, W, H } = measure(sizeRef.current.vw, sizeRef.current.vh);
    for (let i = 0; i < COLS * ROWS; i++) {
      const el = tiles.current[i];
      if (!el) continue;
      const c = centre(i, cell);
      const b = box(i, cell);
      const x = mod(c.x - p.x + cell, W) - cell;
      const y = mod(c.y - p.y + cell, H) - cell;
      el.style.transform = `translate3d(${x - b.w / 2}px,${y - b.h / 2}px,0)`;
    }
  };

  // Resize: keep the same spot in the middle of the screen.
  useLayoutEffect(() => {
    sizeRef.current = size;
    const p = pan.current!;
    if (p.cell !== cell) {
      const k = cell / p.cell;
      p.x *= k;
      p.y *= k;
      p.tx *= k;
      p.ty *= k;
      p.cell = cell;
    }
    place();
  });

  // Opening animation.
  useLayoutEffect(() => {
    const ctx = gsap.context(() => {
      if (reduce) {
        gsap.from(rootRef.current, { autoAlpha: 0, duration: 0.15, ease: "power1.out" });
        return;
      }
      gsap.from(bgRef.current, { opacity: 0, duration: 0.35, ease: "power2.out" });
      gsap.from(closeRef.current, { opacity: 0, duration: 0.3, delay: 0.25, ease: "power2.out" });

      // The clicked photo: from its frame's rect to the middle of the screen.
      const i = start.index;
      const b = box(i, cell);
      // The frame shows the photo's full height, so heights set the scale.
      // The photo's centre sat `shift` px off the frame's; the box starts
      // there, clipped to the frame's width, and the clip opens out.
      const r = start.rect;
      const s = r.height / b.h;
      const dx = r.left + r.width / 2 + start.shift - size.vw / 2;
      const dy = r.top + r.height / 2 - size.vh / 2;
      const fw = r.width / s; // frame width in the box's own px
      const left = b.w / 2 - start.shift / s - fw / 2;
      const right = b.w / 2 + start.shift / s - fw / 2;
      const radius = 12; // rounded-xl
      gsap.from(boxes.current[i], { x: dx, y: dy, scale: s, duration: 0.65, ease: "power3.out" });
      gsap.fromTo(
        boxes.current[i],
        { clipPath: `inset(0px ${right}px 0px ${left}px round ${radius / s}px)` },
        { clipPath: `inset(0px 0px 0px 0px round ${radius}px)`, duration: 0.65, ease: "power3.out", clearProps: "clipPath" }
      );

      // The rest: fade up around it, nearest first.
      const others: HTMLDivElement[] = [];
      const delays: number[] = [];
      const ci = centre(i, cell);
      const { W, H } = measure(size.vw, size.vh);
      for (let j = 0; j < COLS * ROWS; j++) {
        const el = boxes.current[j];
        if (j === i || !el) continue;
        const c = centre(j, cell);
        // Shortest wrapped distance, in cells.
        const ddx = Math.abs(mod(c.x - ci.x + W / 2, W) - W / 2);
        const ddy = Math.abs(mod(c.y - ci.y + H / 2, H) - H / 2);
        others.push(el);
        delays.push(Math.min((Math.hypot(ddx, ddy) / cell) * 0.06, 0.4));
      }
      gsap.from(others, {
        opacity: 0,
        scale: 0.9,
        duration: 0.5,
        ease: "power3.out",
        delay: 0.1,
        stagger: (j) => delays[j],
      });
    }, rootRef);
    return () => ctx.revert();
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Panning, the frame loop, keys, and pausing the page.
  useEffect(() => {
    const root = rootRef.current!;
    const smoother = ScrollSmoother.get();
    smoother?.paused(true);
    const before = start.keyboard ? (document.activeElement as HTMLElement | null) : null;
    // From the keyboard, focus moves in. From a pointer the dialog itself
    // takes it (no ring), and Tab still lands on "close".
    if (start.keyboard) closeRef.current?.focus({ preventScroll: true });
    else root.focus({ preventScroll: true });

    const p = pan.current!;
    let dragging = false;
    let raf = 0, prev = 0;
    const tick = (now: number) => {
      const dt = prev ? Math.min((now - prev) / 1000, 0.05) : 1 / 60;
      prev = now;
      if (reduce) {
        p.x = p.tx;
        p.y = p.ty;
      } else {
        const k = 1 - Math.exp(-dt / (dragging ? DRAG_TAU : FOLLOW_TAU));
        p.x += (p.tx - p.x) * k;
        p.y += (p.ty - p.y) * k;
      }
      if (Math.abs(p.tx - p.x) > 0.05 || Math.abs(p.ty - p.y) > 0.05) {
        place();
        raf = requestAnimationFrame(tick);
      } else {
        p.x = p.tx;
        p.y = p.ty;
        place();
        raf = 0;
      }
    };
    const wake = () => {
      if (!raf) {
        prev = 0;
        raf = requestAnimationFrame(tick);
      }
    };

    let down: { id: number; x: number; y: number } | null = null;
    const samples: { t: number; x: number; y: number }[] = [];
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || (e.target as Element).closest("button")) return;
      down = { id: e.pointerId, x: e.clientX, y: e.clientY };
      dragging = true;
      samples.length = 0;
      pushSample(samples, e);
      root.setPointerCapture(e.pointerId);
      root.dataset.dragging = "";
    };
    const onMove = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      p.tx -= e.clientX - down.x;
      p.ty -= e.clientY - down.y;
      down.x = e.clientX;
      down.y = e.clientY;
      pushSample(samples, e);
      wake();
    };
    const onUp = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      pushSample(samples, e);
      if (!reduce) {
        const v = releaseVelocity(samples);
        p.tx -= v.x * THROW;
        p.ty -= v.y * THROW;
      }
      down = null;
      dragging = false;
      delete root.dataset.dragging;
      wake();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const k = e.deltaMode === 1 ? 16 : 1;
      // Shift + wheel pans sideways on a plain mouse wheel.
      if (e.shiftKey && !e.deltaX) p.tx += e.deltaY * k;
      else {
        p.tx += e.deltaX * k;
        p.ty += e.deltaY * k;
      }
      wake();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close();
      if (e.key === "Tab") {
        // The close button is the only stop in here.
        e.preventDefault();
        closeRef.current?.focus();
        return;
      }
      const step = p.cell / 2;
      const moves: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      const m = moves[e.key];
      if (!m) return;
      e.preventDefault();
      p.tx += m[0];
      p.ty += m[1];
      wake();
    };
    const onResize = () => setSize({ vw: window.innerWidth, vh: window.innerHeight });

    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerup", onUp);
    root.addEventListener("pointercancel", onUp);
    root.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerup", onUp);
      root.removeEventListener("pointercancel", onUp);
      root.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      smoother?.paused(false);
      if (before && before !== document.body) before.focus({ preventScroll: true });
    };
    // Everything here reads the latest state through refs, so it runs once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const target = document.querySelector(".v2") ?? document.body;
  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label="all photos"
      tabIndex={-1}
      // Clicks in here shouldn't reach the particle filter's
      // click-to-scatter (a window listener).
      onClick={(e) => e.stopPropagation()}
      className="v2-pan fixed inset-0 z-50 touch-none overflow-hidden overscroll-none outline-none select-none"
    >
      <div ref={bgRef} className="absolute inset-0 bg-bg" />
      {Array.from({ length: COLS * ROWS }, (_, i) => {
        const p = photos[i % photos.length];
        const b = box(i, cell);
        return (
          <div
            key={i}
            ref={(el) => {
              tiles.current[i] = el;
            }}
            className="absolute top-0 left-0 will-change-transform"
            style={{ width: b.w, height: b.h }}
          >
            <div
              ref={(el) => {
                boxes.current[i] = el;
              }}
              className="relative h-full w-full overflow-hidden rounded-xl bg-fg/5"
            >
              <Image src={p.src} alt="" fill sizes={PHOTO_SIZES} draggable={false} className="object-cover" />
            </div>
          </div>
        );
      })}
      <button
        ref={closeRef}
        type="button"
        onClick={close}
        className="absolute top-5 right-5 rounded-full border border-fg/10 bg-surface px-4 py-1.5 text-sm font-medium shadow-[0_4px_16px_rgba(27,25,23,0.12)] outline-none transition-transform duration-150 ease-out active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-accent"
      >
        close
      </button>
    </div>,
    target
  );
}
