"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { gsap } from "gsap";
import { ScrollSmoother } from "gsap/ScrollSmoother";
import {
  PHOTO_SIZES,
  mod,
  photos,
  pushSample,
  releaseVelocity,
} from "./shared";

// Where the grid opens from: the photo to centre, the carousel frame that
// was clicked (null when there's none, e.g. /photos loaded directly), how
// far its photo was slid inside it (parallax, px), and whether it was opened
// from the keyboard (then focus moves in and back out again).
export type GridStart = {
  index: number;
  rect: DOMRect | null;
  shift: number;
  keyboard: boolean;
};

const COLS = 8;
const ROWS = 5; // 40 cells for 39 photos: the last cell repeats the first
const FILL = 0.78; // a photo's long side, as a share of its cell
const FOLLOW_TAU = 0.08; // s
const DRAG_TAU = 0.03; // s
const THROW = 0.3; // s of release velocity carried on as a glide
const ZOOM_MAX = 3; // zoom in up to 3x the grid's base size
const HI_RES_AT = 1.3; // past this zoom, ask for bigger images
const HOLD_MAX = 4000; // ms the off-screen photos wait for the on-screen ones

// Cells are square. They're at least big enough that the grid is a column
// and a row wider than the screen each way, so wrapping never shows a seam.
function measure(vw: number, vh: number) {
  const cell = Math.max(
    vw >= 640 ? 340 : 220,
    vw / (COLS - 2),
    vh / (ROWS - 2),
  );
  return { cell, W: COLS * cell, H: ROWS * cell };
}

// A photo's box inside its cell, keeping its aspect ratio.
function box(i: number, cell: number) {
  const p = photos[i % photos.length];
  const s = cell * FILL;
  const r = p.width / p.height;
  return r >= 1 ? { w: s, h: s / r } : { w: s * r, h: s };
}

// The `sizes` of a tile's image: the width box() gives it, times HI_RES_AT so
// it's still sharp at the most zoom it covers. This is measure()'s cell in
// CSS (keep the two in step), so the browser follows a resize or rotation by
// itself and the attribute never changes (changing it blanks the image).
function tileSizes(i: number) {
  const p = photos[i % photos.length];
  const k = FILL * Math.min(1, p.width / p.height) * HI_RES_AT;
  const cell = (min: number) =>
    `max(${(min * k).toFixed(1)}px, ${((100 * k) / (COLS - 2)).toFixed(2)}vw, ${((100 * k) / (ROWS - 2)).toFixed(2)}vh)`;
  return `(min-width: 640px) ${cell(340)}, ${cell(220)}`;
}

// The same for a photo lifted out to fill the screen: focusRect()'s width,
// but never less than PHOTO_SIZES, so it's no softer than the image under it.
function focusSizes(i: number) {
  const p = photos[i % photos.length];
  const r = (p.width / p.height).toFixed(4);
  const fit = (floor: number, pad: number) =>
    `max(${floor}px, min(100vw - ${2 * pad}px, (100vh - ${2 * pad}px) * ${r}))`;
  return `(min-width: 640px) ${fit(520, 64)}, ${fit(360, 16)}`;
}

// The photos the carousel already has, by index. (Its images are in photo
// order; there are none on /photos loaded directly.)
function carouselPhotos() {
  const have = new Set<number>();
  document
    .querySelectorAll<HTMLImageElement>(".v2-carousel-img")
    .forEach((img, i) => {
      if (img.complete && img.naturalWidth) have.add(i);
    });
  return have;
}

// Centre of cell i in grid space. Odd columns sit half a cell lower.
function centre(i: number, cell: number) {
  const c = i % COLS;
  const r = Math.floor(i / COLS);
  return {
    x: c * cell + cell / 2,
    y: r * cell + cell / 2 + (c % 2) * (cell / 2),
  };
}

// Where that puts tile i's centre on the screen, wrapped, for a pan.
function spot(i: number, cell: number, pan: { x: number; y: number }) {
  const c = centre(i, cell);
  return {
    x: mod(c.x - pan.x + cell, COLS * cell) - cell,
    y: mod(c.y - pan.y + cell, ROWS * cell) - cell,
  };
}

// Full-screen grid of every photo that wraps forever in both directions, so
// you can pan it any way without hitting an edge.
// - Pan by dragging (mouse or touch, with a flick to throw), the wheel or
//   trackpad (both axes), or the arrow keys. Esc or the X button shuts it.
// - Zoom (around the pointer) by pinching (trackpad or two fingers),
//   ctrl + wheel, or + / - / 0. Zoom scales the cell size the whole layout
//   is built on, and the tiles are resized (not CSS-scaled) so photos stay
//   sharp. In: up to ZOOM_MAX. Out: only as far as the wrapping grid still
//   covers the screen with no seam.
// - Opening: the clicked photo opens in place, where its carousel frame
//   was (the grid is lined up under it), uncropping to its full width, and
//   the rest fade up around it, nearest first. Closing is a quick fade.
// - Loading: the photos on screen are fetched first, the rest once those are
//   in, or as soon as the grid moves them near the screen. Each is fetched
//   at its tile's size, or reuses the copy the carousel has.
// - The page behind stops scrolling while it's open (ScrollSmoother paused).
// - The real cursor (a grab hand) shows here: the particle filter's dot is
//   drawn under it.
// - Clicking a photo (a press that doesn't drag) lifts it out to fill the
//   screen over a dimmed grid; clicking again or Esc puts it back. The
//   enlarged copy starts on the grid-sized image (already loaded) and fades
//   up sharper ones as they arrive.
// Reduced motion: opens and closes with a short fade; no glide.
export default function PhotoGrid({
  start,
  onClose,
}: {
  start: GridStart;
  onClose: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const tiles = useRef<(HTMLDivElement | null)[]>([]);
  const boxes = useRef<(HTMLDivElement | null)[]>([]);
  const closing = useRef(false);
  // The hover lift (v2.css) waits while photos are being animated into
  // place (opening, putting a lifted-out photo back): the root carries
  // data-settling until the pointer moves after `hoverAfter` (ms). Without
  // it, photos flying under a still cursor got scaled mid-flight.
  const hoverAfter = useRef(0);
  const settle = (ms: number) => {
    hoverAfter.current = performance.now() + ms;
    if (rootRef.current) rootRef.current.dataset.settling = "";
  };
  // The photo lifted out of the grid (a tile index), if any.
  const [focused, setFocused] = useState<number | null>(null);
  const focusedRef = useRef<number | null>(null);
  focusedRef.current = focused;
  const lbRef = useRef<HTMLDivElement>(null);
  const lbBgRef = useRef<HTMLDivElement>(null);
  const lbPhotoRef = useRef<HTMLDivElement>(null);
  const unfocusing = useRef(false);
  // When the photo was lifted out: the click that ended the press can land
  // on the new overlay, which shouldn't put it straight back.
  const focusedAt = useRef(0);
  const [size, setSize] = useState(() => ({
    vw: window.innerWidth,
    vh: window.innerHeight,
  }));
  const { cell } = measure(size.vw, size.vh);
  // Latest size for the frame loop and listeners, which are set up once.
  const sizeRef = useRef(size);
  sizeRef.current = size;
  const [reduce] = useState(
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  // Zoomed in far enough that the grid's images need a bigger source. A
  // sharper copy is then layered over each tile's image and fades in once
  // it has loaded (lazily: only tiles near the screen fetch it), so nothing
  // blanks out the way swapping the images' `sizes` did.
  const [hiRes, setHiRes] = useState(false);
  // The cell size the tiles were last sized for (place() resizes them only
  // when it changes, i.e. on zoom or resize).
  const sizedCell = useRef(0);

  // Pan state lives across resizes and zooms (scaled with the cell size).
  // x/y: current pan, tx/ty: where it's easing to. z/tz: zoom and its
  // target, around the screen point fx/fy. cell: the cell size the pan
  // coordinates are in (base cell * z).
  const pan = useRef<{
    x: number;
    y: number;
    tx: number;
    ty: number;
    z: number;
    tz: number;
    fx: number;
    fy: number;
    cell: number;
  } | null>(null);
  // Opened from a carousel frame: the grid is lined up so the clicked photo
  // sits right where it was in the frame (its centre is `shift` px off the
  // frame's, from the parallax), so it opens in place rather than flying to
  // the middle. Otherwise that photo starts in the middle of the screen.
  if (!pan.current) {
    const c = centre(start.index, cell);
    const r = start.rect;
    const ax = r ? r.left + r.width / 2 + start.shift : size.vw / 2;
    const ay = r ? r.top + r.height / 2 : size.vh / 2;
    const x = c.x - ax;
    const y = c.y - ay;
    pan.current = { x, y, tx: x, ty: y, z: 1, tz: 1, fx: 0, fy: 0, cell };
  }

  // What to fetch right away, and which photos use the carousel's `sizes` (so
  // its copy shows at once, never blanking as the grid opens). Decided on
  // open. The clicked photo always counts: if it's still on its way, this
  // joins that request.
  const [first] = useState(() => {
    const reuse = carouselPhotos();
    if (start.rect) reuse.add(start.index);
    const now = new Set<number>();
    for (let i = 0; i < COLS * ROWS; i++) {
      const s = spot(i, cell, pan.current!);
      const b = box(i, cell);
      if (
        reuse.has(i % photos.length) ||
        (Math.abs(s.x - size.vw / 2) < (size.vw + b.w) / 2 &&
          Math.abs(s.y - size.vh / 2) < (size.vh + b.h) / 2)
      )
        now.add(i);
    }
    return { now, reuse };
  });
  const sizesOf = (i: number) =>
    first.reuse.has(i % photos.length) ? PHOTO_SIZES : tileSizes(i);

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

  // Place every tile for the current pan and zoom. Runs before paint on
  // open (so the opening animation has the right target) and then every
  // frame. Tiles are only resized when the cell size changed.
  const place = () => {
    const p = pan.current!;
    const cell = measure(sizeRef.current.vw, sizeRef.current.vh).cell * p.z;
    const resize = sizedCell.current !== cell;
    sizedCell.current = cell;
    for (let i = 0; i < COLS * ROWS; i++) {
      const el = tiles.current[i];
      if (!el) continue;
      const { x, y } = spot(i, cell, p);
      const b = box(i, cell);
      if (resize) {
        el.style.width = `${b.w}px`;
        el.style.height = `${b.h}px`;
      }
      el.style.transform = `translate3d(${x - b.w / 2}px,${y - b.h / 2}px,0)`;
    }
  };

  // Resize: keep the same spot in the middle of the screen. (Runs on every
  // render: React may have just written the base size back onto the tiles,
  // so they're re-sized for the current zoom too.)
  useLayoutEffect(() => {
    sizeRef.current = size;
    const p = pan.current!;
    const now = cell * p.z;
    if (p.cell !== now) {
      const k = now / p.cell;
      p.x *= k;
      p.y *= k;
      p.tx *= k;
      p.ty *= k;
      p.cell = now;
    }
    sizedCell.current = 0;
    place();
  });

  // Opening animation.
  useLayoutEffect(() => {
    // The longest opening tween: the rest fade in up to ~1s after open.
    settle(reduce ? 150 : 1000);
    const ctx = gsap.context(() => {
      if (reduce) {
        gsap.from(rootRef.current, {
          autoAlpha: 0,
          duration: 0.15,
          ease: "power1.out",
        });
        return;
      }
      gsap.from(bgRef.current, {
        opacity: 0,
        duration: 0.35,
        ease: "power2.out",
      });
      gsap.from(closeRef.current, {
        opacity: 0,
        duration: 0.3,
        delay: 0.25,
        ease: "power2.out",
      });

      // The clicked photo: from its frame's rect, in place (the grid is lined
      // up under it, see pan above), growing to its grid size as the crop
      // opens out. With no frame to come from it fades up with the rest,
      // first.
      const i = start.index;
      const b = box(i, cell);
      const r = start.rect;
      if (r) {
        // The frame shows the photo's full height, so heights set the scale.
        // The photo's centre sat `shift` px off the frame's; the box starts
        // there, clipped to the frame's width, and the clip opens out.
        const s = r.height / b.h;
        const fw = r.width / s; // frame width in the box's own px
        const left = b.w / 2 - start.shift / s - fw / 2;
        const right = b.w / 2 + start.shift / s - fw / 2;
        const radius = 12; // rounded-xl
        gsap.from(boxes.current[i], {
          scale: s,
          duration: 0.65,
          ease: "power3.out",
        });
        gsap.fromTo(
          boxes.current[i],
          {
            clipPath: `inset(0px ${right}px 0px ${left}px round ${radius / s}px)`,
          },
          {
            clipPath: `inset(0px 0px 0px 0px round ${radius}px)`,
            duration: 0.65,
            ease: "power3.out",
            clearProps: "clipPath",
          },
        );
      }

      // The rest: fade up around it, nearest first.
      const others: HTMLDivElement[] = [];
      const delays: number[] = [];
      const ci = centre(i, cell);
      const { W, H } = measure(size.vw, size.vh);
      for (let j = 0; j < COLS * ROWS; j++) {
        const el = boxes.current[j];
        if ((r && j === i) || !el) continue;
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

  // Where a focused photo sits: as large as fits, with a margin.
  const focusRect = (i: number) => {
    const { vw, vh } = sizeRef.current;
    const pad = vw >= 640 ? 64 : 16;
    const ph = photos[i % photos.length];
    const k = Math.min((vw - 2 * pad) / ph.width, (vh - 2 * pad) / ph.height);
    const w = ph.width * k;
    const h = ph.height * k;
    return { left: (vw - w) / 2, top: (vh - h) / 2, width: w, height: h };
  };

  // The FLIP between a tile and the focused rect, as a from/to vars object.
  const fromTile = (i: number) => {
    const src = boxes.current[i]!.getBoundingClientRect();
    const dst = focusRect(i);
    const s = src.width / dst.width;
    return {
      x: src.left + src.width / 2 - (dst.left + dst.width / 2),
      y: src.top + src.height / 2 - (dst.top + dst.height / 2),
      scale: s,
    };
  };

  // Lift out: the tile hides, the copy grows from where it was.
  useLayoutEffect(() => {
    if (focused === null) return;
    const tile = boxes.current[focused];
    if (tile) tile.style.visibility = "hidden";
    unfocusing.current = false;
    focusedAt.current = performance.now();
    const ctx = gsap.context(() => {
      if (reduce) {
        gsap.from(lbRef.current, {
          opacity: 0,
          duration: 0.15,
          ease: "power1.out",
        });
        return;
      }
      gsap.from(lbBgRef.current, {
        opacity: 0,
        duration: 0.3,
        ease: "power2.out",
      });
      gsap.from(lbPhotoRef.current, {
        ...fromTile(focused),
        duration: 0.5,
        ease: "power3.out",
      });
    }, lbRef);
    return () => ctx.revert();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused]);

  // Put back: the copy shrinks into the tile's spot, then the tile shows.
  const unfocus = () => {
    const i = focusedRef.current;
    if (
      i === null ||
      unfocusing.current ||
      performance.now() - focusedAt.current < 250
    )
      return;
    unfocusing.current = true;
    const done = () => {
      const tile = boxes.current[i];
      if (tile) tile.style.visibility = "";
      setFocused(null);
      settle(0);
    };
    if (reduce) {
      gsap.to(lbRef.current, {
        opacity: 0,
        duration: 0.15,
        ease: "power1.out",
        onComplete: done,
      });
      return;
    }
    gsap.to(lbBgRef.current, { opacity: 0, duration: 0.3, ease: "power2.out" });
    gsap.to(lbPhotoRef.current, {
      ...fromTile(i),
      duration: 0.35,
      ease: "power2.out",
      onComplete: done,
    });
  };

  // Panning, the frame loop, keys, and pausing the page.
  useEffect(() => {
    const root = rootRef.current!;
    const smoother = ScrollSmoother.get();
    smoother?.paused(true);
    const before = start.keyboard
      ? (document.activeElement as HTMLElement | null)
      : null;
    // From the keyboard, focus moves in. From a pointer the dialog itself
    // takes it (no ring), and Tab still lands on "close".
    if (start.keyboard) closeRef.current?.focus({ preventScroll: true });
    else root.focus({ preventScroll: true });

    // The photos that started off screen are hidden, which keeps the browser
    // from fetching them (they're lazy). They're all shown once every
    // on-screen one has loaded or failed, or after HOLD_MAX if one hangs.
    // Until then, once the grid moves, the ones it brings near the screen
    // are shown as they get there. (Set on the elements: no React render
    // while panning.)
    const held = new Map<Element, HTMLImageElement>();
    const waiting = new Set<EventTarget>();
    tiles.current.forEach((el, i) => {
      const img = el?.querySelector("img");
      if (!el || !img) return;
      if (!first.now.has(i)) held.set(el, img);
      else if (!img.complete) waiting.add(img);
    });
    const near = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          held.get(e.target)!.hidden = false;
          near.unobserve(e.target);
        }
      },
      { root, rootMargin: "200px" },
    );
    let watching = false;
    const watchNear = () => {
      if (watching) return;
      watching = true;
      held.forEach((_, el) => near.observe(el));
    };
    // While offline they'd only fail, for good: wait for the connection.
    const showAll = () => {
      if (!navigator.onLine) {
        window.addEventListener("online", showAll, { once: true });
        return;
      }
      watching = true;
      near.disconnect();
      held.forEach((img) => (img.hidden = false));
    };
    const holdTimer = setTimeout(showAll, HOLD_MAX);
    const onSettled = (e: Event) => {
      if (waiting.delete(e.target!) && !waiting.size) showAll();
    };
    // Image load and error events don't bubble, but they can be captured.
    root.addEventListener("load", onSettled, true);
    root.addEventListener("error", onSettled, true);
    if (!waiting.size) showAll();

    const p = pan.current!;
    let dragging = false;
    // Fingers move the grid 1:1 (drag and pinch): easing behind a finger
    // reads as the grid slipping out from under it. A mouse drag keeps a
    // touch of easing.
    let touchDrag = false;
    // After a throw, the glide eases out over THROW, so it starts at the
    // speed the drag let go at (an exponential ease's starting speed is
    // distance / time constant, and the distance is velocity * THROW).
    let glide = false;
    let raf = 0,
      prev = 0;
    const tick = (now: number) => {
      const dt = prev ? Math.min((now - prev) / 1000, 0.05) : 1 / 60;
      prev = now;
      if (p.z !== p.tz) {
        const kz = reduce ? 1 : 1 - Math.exp(-dt / FOLLOW_TAU);
        const z = p.z + (p.tz - p.z) * kz;
        setZoom(Math.abs(p.tz - z) < 0.0005 ? p.tz : z);
      }
      if (reduce) {
        p.x = p.tx;
        p.y = p.ty;
      } else if ((dragging && touchDrag) || pinch) {
        p.x = p.tx;
        p.y = p.ty;
      } else {
        const tau = dragging ? DRAG_TAU : glide ? THROW : FOLLOW_TAU;
        const k = 1 - Math.exp(-dt / tau);
        p.x += (p.tx - p.x) * k;
        p.y += (p.ty - p.y) * k;
      }
      if (
        p.z !== p.tz ||
        Math.abs(p.tx - p.x) > 0.05 ||
        Math.abs(p.ty - p.y) > 0.05
      ) {
        place();
        raf = requestAnimationFrame(tick);
      } else {
        p.x = p.tx;
        p.y = p.ty;
        place();
        raf = 0;
        delete root.dataset.moving;
      }
    };
    // data-moving while the grid glides (drag, throw, wheel, keys): the
    // hover lift is off then, so photos sliding under a still cursor don't
    // each pop up in turn (v2.css).
    const wake = () => {
      watchNear();
      if (!raf) {
        prev = 0;
        root.dataset.moving = "";
        raf = requestAnimationFrame(tick);
      }
    };

    // Zoom. The grid point under the focus (fx, fy) stays put: a screen
    // point s shows grid point s + pan, so scaling the grid by k moves the
    // pan to (f + pan) * k - f (and the same for the pan's target).
    const baseCell = () =>
      measure(sizeRef.current.vw, sizeRef.current.vh).cell;
    const zoomRange = () => {
      const { vw, vh } = sizeRef.current;
      // Smallest cell that still leaves the grid a cell wider than the
      // screen each way (no seam when it wraps).
      const min = Math.max(vw / (COLS - 2), vh / (ROWS - 2)) / baseCell();
      return [Math.min(min, 1), ZOOM_MAX] as const;
    };
    const setZoom = (z: number) => {
      const k = z / p.z;
      if (k === 1) return;
      p.x = (p.fx + p.x) * k - p.fx;
      p.y = (p.fy + p.y) * k - p.fy;
      p.tx = (p.fx + p.tx) * k - p.fx;
      p.ty = (p.fy + p.ty) * k - p.fy;
      p.z = z;
      p.cell = baseCell() * z;
    };
    // Aim the zoom at `z` around screen point (fx, fy); `instant` for
    // gestures that already move smoothly (pinches), eased otherwise.
    const zoomTo = (z: number, fx: number, fy: number, instant = false) => {
      if (focusedRef.current !== null) return;
      const [lo, hi] = zoomRange();
      glide = false;
      if (p.z !== p.tz) setZoom(p.tz); // finish the last step at its focus
      p.fx = fx;
      p.fy = fy;
      p.tz = Math.min(hi, Math.max(lo, z));
      if (instant || reduce) setZoom(p.tz);
      if (p.tz > HI_RES_AT) setHiRes(true);
      wake();
    };

    let down: { id: number; x: number; y: number } | null = null;
    // For telling a click on a photo from a drag that started on one.
    let pressed: { tile: number | null; x: number; y: number } | null = null;
    const samples: { t: number; x: number; y: number }[] = [];
    // Every pointer on the grid, for two-finger pinch: with two down it
    // zooms by the change in their distance around their midpoint, and pans
    // with the midpoint. Lifting one hands the drag to the other.
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch: { d: number; z: number; mx: number; my: number } | null = null;
    const pinchState = () => {
      const [a, b] = [...pointers.values()];
      return {
        d: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        mx: (a.x + b.x) / 2,
        my: (a.y + b.y) / 2,
      };
    };
    const onDown = (e: PointerEvent) => {
      if (
        e.button !== 0 ||
        focusedRef.current !== null ||
        (e.target as Element).closest("button")
      )
        return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      root.setPointerCapture(e.pointerId);
      touchDrag = e.pointerType !== "mouse";
      glide = false;
      if (pointers.size === 2) {
        const s0 = pinchState();
        pinch = { d: s0.d, z: p.tz, mx: s0.mx, my: s0.my };
        pressed = null; // a pinch is never a click
        down = null;
        return;
      }
      if (pointers.size > 2) return;
      const t = (e.target as Element).closest<HTMLElement>("[data-tile]");
      pressed = {
        tile: t ? Number(t.dataset.tile) : null,
        x: e.clientX,
        y: e.clientY,
      };
      down = { id: e.pointerId, x: e.clientX, y: e.clientY };
      dragging = true;
      samples.length = 0;
      pushSample(samples, e);
      root.dataset.dragging = "";
    };
    const onMove = (e: PointerEvent) => {
      if (pointers.has(e.pointerId))
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size >= 2) {
        const s1 = pinchState();
        p.tx -= s1.mx - pinch.mx;
        p.ty -= s1.my - pinch.my;
        pinch.mx = s1.mx;
        pinch.my = s1.my;
        zoomTo(pinch.z * (s1.d / pinch.d), s1.mx, s1.my, true);
        return;
      }
      if (!down || e.pointerId !== down.id) return;
      p.tx -= e.clientX - down.x;
      p.ty -= e.clientY - down.y;
      down.x = e.clientX;
      down.y = e.clientY;
      pushSample(samples, e);
      wake();
    };
    const onUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pinch) {
        if (pointers.size >= 2) return;
        pinch = null;
        // The finger still down carries on as a plain drag (never a click).
        const [rest] = [...pointers.entries()];
        if (rest) {
          down = { id: rest[0], x: rest[1].x, y: rest[1].y };
          samples.length = 0;
        } else {
          down = null;
          dragging = false;
          delete root.dataset.dragging;
          wake();
        }
        return;
      }
      if (!down || e.pointerId !== down.id) return;
      pushSample(samples, e);
      const click =
        e.type === "pointerup" &&
        pressed?.tile != null &&
        Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) < 5;
      if (click) {
        p.tx = p.x;
        p.ty = p.y;
        setFocused(pressed!.tile);
      } else if (!reduce) {
        const v = releaseVelocity(samples);
        p.tx -= v.x * THROW;
        p.ty -= v.y * THROW;
        glide = true;
      }
      down = null;
      pressed = null;
      dragging = false;
      delete root.dataset.dragging;
      wake();
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (focusedRef.current !== null) return;
      glide = false;
      const k = e.deltaMode === 1 ? 16 : 1;
      // Ctrl + wheel zooms: that's also what a trackpad pinch sends (Chrome,
      // Firefox, Edge). Small deltas are a pinch, followed 1:1; a mouse
      // wheel's big steps ease.
      if (e.ctrlKey) {
        const dy = Math.max(-60, Math.min(60, e.deltaY * k));
        zoomTo(p.tz * Math.exp(-dy * 0.01), e.clientX, e.clientY, Math.abs(dy) < 25);
        return;
      }
      // Shift + wheel pans sideways on a plain mouse wheel.
      if (e.shiftKey && !e.deltaX) p.tx += e.deltaY * k;
      else {
        p.tx += e.deltaX * k;
        p.ty += e.deltaY * k;
      }
      wake();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape")
        return focusedRef.current !== null ? unfocus() : close();
      if (e.key === "Tab") {
        // The close button is the only stop in here.
        e.preventDefault();
        closeRef.current?.focus();
        return;
      }
      if (!e.metaKey && !e.ctrlKey && focusedRef.current === null) {
        const { vw, vh } = sizeRef.current;
        const z =
          e.key === "+" || e.key === "=" ? p.tz * 1.25
          : e.key === "-" || e.key === "_" ? p.tz / 1.25
          : e.key === "0" ? 1
          : null;
        if (z !== null) {
          e.preventDefault();
          zoomTo(z, vw / 2, vh / 2);
          return;
        }
      }
      const step = p.cell / 2;
      const moves: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step],
      };
      const m = moves[e.key];
      if (!m || focusedRef.current !== null) return;
      e.preventDefault();
      glide = false;
      p.tx += m[0];
      p.ty += m[1];
      wake();
    };
    const onResize = () => {
      setSize({ vw: window.innerWidth, vh: window.innerHeight });
      watchNear();
    };

    // Touch: the paused ScrollSmoother preventDefault()s every touch on the
    // page (GSAP observers on the document), which kills the browser's own
    // tap -> click. GSAP then fakes the click itself, but not reliably, so on
    // phones "close" and tapping a lifted-out photo did nothing: no way out.
    // Touches in here are marked for GSAP to leave alone (its _gsapAllow
    // flag), so taps are real clicks again. Nothing scrolls natively in here
    // anyway: the grid is touch-action: none.
    const allowTouch = (e: TouchEvent) => {
      (e as TouchEvent & { _gsapAllow?: boolean })._gsapAllow = true;
    };
    const touchTypes = ["touchstart", "touchmove", "touchend"] as const;
    touchTypes.forEach((t) => root.addEventListener(t, allowTouch, { passive: true }));
    const onHoverMove = () => {
      if (performance.now() >= hoverAfter.current) delete root.dataset.settling;
    };
    // Safari's trackpad pinch: gesture events (scale is relative to the
    // start of the gesture), not ctrl + wheel. iOS Safari sends them for a
    // two-finger touch pinch too, which the pointers above already handle:
    // with fingers down they're only prevented (no page zoom), or the two
    // would zoom around different points every move and jitter.
    type Gesture = Event & { scale: number; clientX: number; clientY: number };
    let gestureZ = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureZ = p.tz;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      if (pointers.size) return;
      const g = e as Gesture;
      zoomTo(gestureZ * g.scale, g.clientX, g.clientY, true);
    };
    root.addEventListener("gesturestart", onGestureStart);
    root.addEventListener("gesturechange", onGestureChange);
    root.addEventListener("pointermove", onHoverMove);
    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerup", onUp);
    root.addEventListener("pointercancel", onUp);
    root.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(holdTimer);
      near.disconnect();
      window.removeEventListener("online", showAll);
      root.removeEventListener("load", onSettled, true);
      root.removeEventListener("error", onSettled, true);
      touchTypes.forEach((t) => root.removeEventListener(t, allowTouch));
      root.removeEventListener("gesturestart", onGestureStart);
      root.removeEventListener("gesturechange", onGestureChange);
      root.removeEventListener("pointermove", onHoverMove);
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerup", onUp);
      root.removeEventListener("pointercancel", onUp);
      root.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      smoother?.paused(false);
      if (before && before !== document.body)
        before.focus({ preventScroll: true });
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
            data-tile={i}
            className="absolute top-0 left-0 will-change-transform"
            style={{ width: b.w, height: b.h }}
          >
            <div
              ref={(el) => {
                boxes.current[i] = el;
              }}
              className="v2-photo relative h-full w-full overflow-hidden rounded-xl bg-fg/5"
            >
              <Image
                src={p.src}
                alt=""
                fill
                sizes={sizesOf(i)}
                loading={first.now.has(i) ? "eager" : "lazy"}
                fetchPriority={first.now.has(i) ? "high" : undefined}
                hidden={!first.now.has(i)}
                draggable={false}
                className="object-cover"
              />
              {hiRes ? (
                <Image
                  src={p.src}
                  alt=""
                  fill
                  sizes="(min-width: 640px) 760px, 520px"
                  draggable={false}
                  onLoad={(e) => {
                    e.currentTarget.style.opacity = "1";
                  }}
                  className="object-cover opacity-0 transition-opacity duration-300"
                />
              ) : null}
            </div>
          </div>
        );
      })}
      {focused !== null && (
        <div
          ref={lbRef}
          className="v2-zoom-out absolute inset-0 z-10"
          onClick={unfocus}
        >
          <div ref={lbBgRef} className="absolute inset-0 bg-bg/90" />
          <div
            ref={lbPhotoRef}
            className="absolute overflow-hidden rounded-xl bg-fg/5 shadow-[0_24px_64px_rgba(27,25,23,0.22)]"
            style={focusRect(focused)}
          >
            <Image
              src={photos[focused % photos.length].src}
              alt=""
              fill
              sizes={sizesOf(focused)}
              draggable={false}
              className="object-cover"
            />
            {/* Then the carousel's size, in quickly, while the full one is on
                its way. (Often they're the same file, fetched once.) */}
            {[PHOTO_SIZES, focusSizes(focused)].map((sizes, n) => (
              <Image
                key={n}
                src={photos[focused % photos.length].src}
                alt=""
                fill
                sizes={sizes}
                draggable={false}
                onLoad={(e) =>
                  gsap.to(e.currentTarget, {
                    opacity: 1,
                    duration: 0.2,
                    ease: "power1.out",
                  })
                }
                className="object-cover opacity-0"
              />
            ))}
          </div>
        </div>
      )}
      <button
        ref={closeRef}
        type="button"
        onClick={close}
        aria-label="close"
        className="absolute top-5 right-5 z-20 grid size-10 place-items-center rounded-full border border-fg/10 bg-surface shadow-[0_4px_16px_rgba(27,25,23,0.12)] outline-none transition-transform duration-150 ease-out active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-accent"
      >
        <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round">
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
    </div>,
    target,
  );
}
