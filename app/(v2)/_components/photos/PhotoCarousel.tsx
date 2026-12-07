"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { SmoothCorners } from "@lisse/react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { usePathname, useRouter } from "next/navigation";
import { photoName, setPendingStart } from "./store";
import { HEADING_SCROLL } from "../work/WorkHeader";
import { PARALLAX, PHOTO_SIZES, mod, photos, pushSample, releaseVelocity } from "./shared";
import { SMOOTHING } from "../Squircle";

const CORNERS = { radius: 12, smoothing: SMOOTHING };

const GAP = 12; // px between frames
const SCROLL_PUSH = 0.5; // carousel px per px of page scroll
const FOLLOW_TAU = 0.1; // s: how fast the strip catches up with its target
const DRAG_TAU = 0.035; // s: tighter while a finger/mouse is on it
const THROW = 0.3; // s of release velocity carried on as a glide
const SQUEEZE = 0.05; // frames shrink by up to 5% while moving fast
// The photo the strip starts on, lined up with the column's left edge: the
// one just before DSC03696.
const FIRST =
  (Math.max(0, photos.findIndex((p) => p.src.endsWith("/DSC03696.jpg"))) - 1 + photos.length) % photos.length;

// A strip of every photo, within the page column, that loops forever (each frame is
// placed modulo the strip's length, so there are no ends).
// - Drag it sideways (mouse or touch; a mostly vertical touch drag still
//   scrolls the page), flick it to throw, or use a horizontal wheel/trackpad
//   swipe. Scrolling the page also pushes it along.
// - Parallax: each frame is narrower than its photo (the photo always shows
//   its full height), and the photo slides against the frame's motion, so
//   it seems to sit further back than the frame.
// - While it moves fast the frames shrink a touch, and settle back.
// - It rises and fades in on the "photos" heading's scroll clock, exactly in
//   step with it (like the first work video under "things").
// - Clicking a photo opens the grid at /photos?p=<photo> (over this page:
//   an intercepted route, no page wipe), the photo growing into
//   its place there.
// Frames are sized from the strip's height (CSS) and each photo's aspect
// ratio less the parallax slack; JS only places them. The loop only runs while the strip is on
// screen and something is moving. Reduced motion: no parallax, squeeze,
// scroll push or glide; dragging still tracks 1:1.
export default function PhotoCarousel() {
  const revealRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const frames = useRef<(HTMLButtonElement | null)[]>([]);
  const inners = useRef<(HTMLDivElement | null)[]>([]);
  // Each inner image's current parallax shift (px), for the grid's FLIP.
  const shifts = useRef<number[]>([]);
  const suppressClick = useRef(false);
  const bringIntoView = useRef<(i: number) => void>(() => {});
  const resume = useRef<() => void>(() => {});
  const router = useRouter();
  const gridIsOpen = usePathname() === "/photos";
  const gridOpen = useRef(false);
  gridOpen.current = gridIsOpen;

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let vw = 0, total = 0, buffer = 0;
    let widths: number[] = [];
    let starts: number[] = [];
    let target = 0, current = 0, last = 0, squeeze = 0;
    let dirty = true;
    let dragging = false;
    let first = true;

    const layout = () => {
      vw = track.clientWidth;
      const h = track.clientHeight;
      widths = photos.map((p) => (h * p.width) / p.height / (1 + PARALLAX));
      let x = 0;
      starts = widths.map((w) => {
        const s = x;
        x += w + GAP;
        return s;
      });
      total = x;
      buffer = Math.max(...widths) + GAP;
      if (first) {
        target = current = last = starts[FIRST];
        first = false;
      }
      dirty = true;
    };

    // Page scroll, as the visible (smoothed) position. ScrollSmoother moves
    // #smooth-content with an inline matrix3d whose y is the 14th value;
    // with smoothing off (small screens) there's none and the page scrolls
    // natively.
    const content = document.getElementById("smooth-content");
    const pageY = () => {
      const m = content?.style.transform.match(/matrix3d\((?:[^,]+,){13}\s*([^,]+),/);
      return m ? -parseFloat(m[1]) : window.scrollY;
    };
    let lastY = pageY();

    const render = (dt: number) => {
      const y = pageY();
      if (!reduce) target += (y - lastY) * SCROLL_PUSH;
      lastY = y;

      if (reduce) current = target;
      else current += (target - current) * (1 - Math.exp(-dt / (dragging ? DRAG_TAU : FOLLOW_TAU)));
      const v = dt > 0 ? (current - last) / dt : 0;
      last = current;
      const want = reduce ? 0 : Math.min(Math.abs(v) / 6000, 1) * SQUEEZE;
      squeeze += (want - squeeze) * (1 - Math.exp(-dt / 0.12));

      const moving = Math.abs(target - current) > 0.05 || squeeze > 0.0005;
      if (!moving && !dirty) return;
      if (!moving) {
        current = target;
        squeeze = 0;
      }
      dirty = false;

      for (let i = 0; i < photos.length; i++) {
        const frame = frames.current[i];
        const inner = inners.current[i];
        if (!frame || !inner) continue;
        const w = widths[i];
        const x = mod(starts[i] - current + buffer, total) - buffer;
        frame.style.transform = `translate3d(${x}px,0,0) scale(${1 - squeeze})`;
        if (x > vw || x + w < 0) continue;
        const p = Math.max(-1, Math.min(1, (x + w / 2 - vw / 2) / (vw / 2 + w / 2)));
        const shift = reduce ? 0 : (-p * w * PARALLAX) / 2;
        shifts.current[i] = shift;
        inner.style.transform = `translate3d(${shift}px,0,0)`;
      }
      track.style.visibility = "visible";
    };

    // The loop runs while the strip is near the screen and the grid is shut.
    let raf = 0, prev = 0, visible = false;
    const tick = (now: number) => {
      raf = 0;
      if (!visible || gridOpen.current) return;
      render(prev ? Math.min((now - prev) / 1000, 0.05) : 1 / 60);
      prev = now;
      raf = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (!raf && visible) {
        prev = 0;
        raf = requestAnimationFrame(tick);
      }
    };
    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) {
          lastY = pageY(); // don't replay the scroll that happened off screen
          dirty = true;
          wake();
        }
      },
      { rootMargin: "200px 0px" }
    );
    io.observe(track);

    const ro = new ResizeObserver(() => {
      layout();
      wake();
    });
    ro.observe(track);
    layout();

    // Dragging. The first ~6px decide the axis: sideways drags the strip,
    // vertical is left to the page.
    let down: { id: number; x: number; y: number } | null = null;
    let axis: "x" | "y" | null = null;
    let lastX = 0;
    const samples: { t: number; x: number; y: number }[] = [];
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      down = { id: e.pointerId, x: e.clientX, y: e.clientY };
      axis = null;
      lastX = e.clientX;
      suppressClick.current = false;
      samples.length = 0;
      pushSample(samples, e);
    };
    const onMove = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      if (!axis) {
        const dx = e.clientX - down.x, dy = e.clientY - down.y;
        if (Math.hypot(dx, dy) < 6) return;
        axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        if (axis === "x") {
          dragging = true;
          suppressClick.current = true;
          track.setPointerCapture(e.pointerId);
          track.dataset.dragging = "";
        }
      }
      if (axis !== "x") return;
      target -= e.clientX - lastX;
      lastX = e.clientX;
      pushSample(samples, e);
      wake();
    };
    const onUp = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      if (dragging) {
        pushSample(samples, e);
        if (!reduce) target -= releaseVelocity(samples).x * THROW;
        dragging = false;
        delete track.dataset.dragging;
        // Swallow only the click this drag would end with.
        setTimeout(() => (suppressClick.current = false), 0);
        wake();
      }
      down = null;
    };

    // Horizontal wheel / trackpad swipes move the strip; vertical ones
    // scroll the page as usual.
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      target += e.deltaX * (e.deltaMode === 1 ? 16 : 1);
      wake();
    };

    resume.current = () => {
      lastY = pageY();
      dirty = true;
      wake();
    };

    // Tabbing to a frame that's off screen slides it into the middle.
    bringIntoView.current = (i) => {
      const w = widths[i];
      const x = mod(starts[i] - current + buffer, total) - buffer;
      if (x >= 0 && x + w <= vw) return;
      target += x - (vw - w) / 2;
      wake();
    };

    track.addEventListener("pointerdown", onDown);
    track.addEventListener("pointermove", onMove);
    track.addEventListener("pointerup", onUp);
    track.addEventListener("pointercancel", onUp);
    track.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      track.removeEventListener("pointerdown", onDown);
      track.removeEventListener("pointermove", onMove);
      track.removeEventListener("pointerup", onUp);
      track.removeEventListener("pointercancel", onUp);
      track.removeEventListener("wheel", onWheel);
    };
  }, []);

  useGSAP(() => {
    gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(revealRef.current, {
        scrollTrigger: {
          trigger: "#photos",
          start: HEADING_SCROLL.start,
          end: `+=${HEADING_SCROLL.distance}`,
          scrub: true,
          invalidateOnRefresh: true,
        },
        autoAlpha: 0,
        y: HEADING_SCROLL.y,
        ease: HEADING_SCROLL.ease,
      });
    });
    return () => mm.revert();
  });

  // Fetch the grid's route ahead of time so a click opens it at once.
  useEffect(() => router.prefetch("/photos"), [router]);

  // Restart the loop when the grid closes.
  useEffect(() => {
    if (!gridIsOpen) resume.current();
  }, [gridIsOpen]);

  // `keyboard`: opened with Enter/Space (a click with no pointer), so focus
  // comes back to the photo on close. With a pointer it doesn't, which
  // would otherwise light up the focus ring.
  const open = (i: number, keyboard: boolean) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    const frame = frames.current[i];
    if (!frame) return;
    setPendingStart({ index: i, rect: frame.getBoundingClientRect(), shift: shifts.current[i] ?? 0, keyboard });
    router.push(`/photos?p=${encodeURIComponent(photoName(i))}`, { scroll: false });
  };

  return (
    <div ref={revealRef}>
      {/* Squircle corners (lisse's clip-path, see Squircle.tsx) on the track
          and each photo; the clip also keeps the moving photos inside. */}
      <SmoothCorners asChild autoEffects={false} corners={CORNERS}>
        <div
          ref={trackRef}
          role="region"
          aria-roledescription="carousel"
          aria-label="photos"
          className="relative h-[220px] w-full touch-pan-y overflow-hidden select-none sm:h-[280px]"
          style={{ visibility: "hidden" }}
        >
          {photos.map((p, i) => (
            <SmoothCorners key={p.src} asChild autoEffects={false} corners={CORNERS}>
              <button
                ref={(el) => {
                  frames.current[i] = el;
                }}
                type="button"
                aria-label={`photo ${i + 1} of ${photos.length}: open the grid`}
                onClick={(e) => open(i, e.detail === 0)}
                // Keyboard focus only: a mouse click focuses the button too, and
                // sliding the clicked photo to the middle as the grid opens over
                // it looked like a glitch.
                onFocus={(e) => {
                  if (e.currentTarget.matches(":focus-visible")) bringIntoView.current(i);
                }}
                className="group/frame absolute top-0 left-0 h-full overflow-hidden bg-fg/5 outline-none will-change-transform [-webkit-tap-highlight-color:transparent]"
                style={{ aspectRatio: `${p.width} / ${p.height * (1 + PARALLAX)}` }}
              >
                <div
                  ref={(el) => {
                    inners.current[i] = el;
                  }}
                  className="absolute inset-y-0"
                  style={{ left: `${(-PARALLAX / 2) * 100}%`, width: `${(1 + PARALLAX) * 100}%` }}
                >
                  <Image src={p.src} alt="" fill sizes={PHOTO_SIZES} draggable={false} className="v2-carousel-img object-cover" />
                </div>
                {/* Focus ring, inside: the squircle clip cuts off anything outside. */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-0 rounded-xl opacity-0 ring-2 ring-accent ring-inset group-focus-visible/frame:opacity-100"
                />
              </button>
            </SmoothCorners>
          ))}
        </div>
      </SmoothCorners>
    </div>
  );
}
