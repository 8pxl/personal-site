"use client";

import Image from "next/image";
import { gsap } from "gsap";
import { useEffect, useRef } from "react";

// A messy pile of photo prints.
// - Click (or Enter / Space): the top print slides off, alternately to the
//   right and left, and tucks under the pile; the rest move up a place.
// - Drag the top print: it follows the pointer 1:1 (direct transform writes,
//   no React state per move). Released past ~100px, or flicked faster than
//   ~700px/s, it carries on the way it was thrown, then tucks under the pile;
//   otherwise it springs back with a small overshoot.
// - Hover (pointer devices only): the top print lifts and straightens and the
//   others fan out, over 500ms.
// Every move retargets from wherever a print is (gsap overwrite), so clicks
// and grabs mid-flight never jump. Reduced motion: dragging still tracks, but
// no throw, fan or overshoot; prints settle in ~150ms.

const PHOTOS = [
  // Landscape prints; the two portrait photos are cropped top and bottom,
  // focused on the face. Their files are already cut down to the rows the
  // frame shows (lossless jpegtran crops of about1 / about3.jpeg: rows
  // 240-960 and 160-880 of 1280), so there are only a few px of travel left;
  // these positions show what "50% 42%" and "50% 30%" did on the full photos.
  { src: "/assets/about1-pile.jpeg", alt: "Keijay taking a photo on a plane", position: "50% 19.3%" },
  { src: "/assets/aboutv2.jpeg", alt: "Keijay in sunglasses by a waterfall", position: "38% 50%" },
  { src: "/assets/about3-pile.jpeg", alt: "Keijay sitting on a train", position: "50% 67.8%" },
];

type Pose = { x: number; y: number; rotation: number; scale: number };

// Resting poses, bottom of the pile first.
const SLOTS: Pose[] = [
  { x: -16, y: 10, rotation: -7, scale: 1 },
  { x: 14, y: 4, rotation: 5, scale: 1 },
  { x: 0, y: 0, rotation: -2, scale: 1 },
];
const TOP = SLOTS.length - 1;

const HOVER_DURATION = 0.5;
const SETTLE = { duration: 0.45, ease: "power3.out" };
const THROW_DISTANCE = 100; // px
const THROW_SPEED = 700; // px/s
const CLICK_SLOP = 5; // px of movement still counted as a click
// s after the page's text reveal starts that the prints are dealt in.
const DEAL_AT = 0.6;

export default function PhotoStack() {
  const rootRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  // order[slot] = photo index; the last entry is on top.
  const order = useRef(PHOTOS.map((_, i) => i));
  const cycleRef = useRef<() => void>(() => {});

  useEffect(() => {
    const root = rootRef.current;
    const cards = cardRefs.current;
    if (!root || cards.some((c) => !c)) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canHover = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    let hovering = false;

    const pose = (slot: number): Pose => {
      const base = SLOTS[slot];
      if (!hovering || reduce) return base;
      if (slot === TOP) return { x: 0, y: -8, rotation: 0, scale: 1.03 };
      return { x: base.x * 1.8, y: base.y + 2, rotation: base.rotation * 1.5, scale: 1 };
    };

    // Moves every print to its slot. `except` is left alone (it's mid-throw
    // and will tuck itself under).
    const layout = (duration: number, ease: string, except = -1) => {
      order.current.forEach((card, slot) => {
        if (card === except) return;
        cards[card]!.style.zIndex = String(slot);
        gsap.to(cards[card], { ...pose(slot), duration: reduce ? 0.15 : duration, ease, overwrite: "auto" });
      });
    };

    // Top print to the bottom. `dir` is the direction it leaves in.
    // Clicks send the top print out alternately to the right and the left.
    let clickSide = 1;
    const clickDir = () => {
      const dir = { x: clickSide, y: -0.25 };
      clickSide = -clickSide;
      return dir;
    };

    const cycle = (dir: { x: number; y: number }) => {
      const top = order.current[TOP];
      order.current = [top, ...order.current.slice(0, TOP)];
      const el = cards[top]!;
      layout(SETTLE.duration, SETTLE.ease, top);
      if (reduce) {
        el.style.zIndex = "0";
        gsap.to(el, { ...pose(0), duration: 0.15, overwrite: "auto" });
        return;
      }
      // Above everything while it leaves, then under everything.
      el.style.zIndex = String(SLOTS.length);
      const len = Math.hypot(dir.x, dir.y) || 1;
      const x = Number(gsap.getProperty(el, "x")), y = Number(gsap.getProperty(el, "y"));
      gsap.timeline()
        // Out from the pile, still on top...
        .to(el, {
          x: x + (dir.x / len) * 240,
          y: y + (dir.y / len) * 240,
          rotation: Number(gsap.getProperty(el, "rotation")) + (dir.x >= 0 ? 12 : -12),
          duration: 0.28,
          ease: "power2.out",
          overwrite: "auto",
        })
        // ...then tucked under it.
        .call(() => { el.style.zIndex = "0"; })
        .to(el, { ...pose(0), ...SETTLE });
    };
    cycleRef.current = () => cycle(clickDir());

    // Initial pile, dealt in on load: bottom print first,
    // ~140ms apart, each tossed up from below and alternately left / right,
    // over-rotated, and spinning down to its resting tilt with a small
    // overshoot as it lands. Prints start hidden in CSS (opacity-0), so the
    // pile doesn't flash before this. Reduced motion: a fade.
    order.current.forEach((card, slot) => {
      cards[card]!.style.zIndex = String(slot);
      gsap.set(cards[card], pose(slot));
    });
    // Timed from the page's text reveal (CSS, [data-reveal] in v2.css), not
    // from when this runs: that's after hydration, which lands at a
    // different point on every load. DEAL_AT after the reveal starts (its
    // own 0.2s delay included), keeping the page's top-to-bottom order.
    // No reveal still running (it's over): deal now. Not started yet: wait
    // the full DEAL_AT.
    const reveal = document.querySelector("[data-reveal]")?.getAnimations()[0];
    const revealStart = reveal?.startTime;
    const now = document.timeline.currentTime;
    const delay = !reveal
      ? 0
      : typeof revealStart === "number" && typeof now === "number"
        ? Math.max(0, DEAL_AT - (now - revealStart) / 1000)
        : DEAL_AT;
    const deal = gsap.timeline({ delay });
    order.current.forEach((card, slot) => {
      const el = cards[card]!;
      const at = slot * 0.14;
      if (reduce) {
        deal.to(el, { opacity: 1, duration: 0.6, ease: "power1.out" }, at);
        return;
      }
      const side = slot % 2 === 0 ? -1 : 1;
      const rest = pose(slot);
      deal
        .fromTo(
          el,
          { x: rest.x + side * 36, y: rest.y + 48, rotation: rest.rotation + side * 12, scale: 1.03 },
          { ...rest, duration: 0.55, ease: "back.out(1.2)" },
          at
        )
        .fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.5, ease: "none" }, at);
    });

    // ---- dragging the top print ----
    let drag: { el: HTMLElement; id: number; sx: number; sy: number; bx: number; by: number; br: number } | null = null;
    let samples: { t: number; x: number; y: number }[] = [];

    const onDown = (e: PointerEvent) => {
      const el = cards[order.current[TOP]]!;
      if (!el.contains(e.target as Node) || e.button !== 0) return;
      gsap.killTweensOf(el);
      gsap.set(el, { opacity: 1 }); // grabbed mid-deal: don't leave it half faded
      el.setPointerCapture(e.pointerId);
      drag = {
        el,
        id: e.pointerId,
        sx: e.clientX,
        sy: e.clientY,
        bx: Number(gsap.getProperty(el, "x")),
        by: Number(gsap.getProperty(el, "y")),
        br: Number(gsap.getProperty(el, "rotation")),
      };
      samples = [{ t: e.timeStamp, x: e.clientX, y: e.clientY }];
    };
    const onMove = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      // 1:1 with the pointer; a slight tilt with horizontal travel.
      gsap.set(drag.el, { x: drag.bx + dx, y: drag.by + dy, rotation: drag.br + dx * 0.06 });
      samples.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
      while (samples.length > 2 && e.timeStamp - samples[0].t > 80) samples.shift();
    };
    const onUp = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      const { el } = drag;
      const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
      const first = samples[0], dt = (e.timeStamp - first.t) / 1000;
      const vx = dt > 0 ? (e.clientX - first.x) / dt : 0, vy = dt > 0 ? (e.clientY - first.y) / dt : 0;
      const dist = Math.hypot(dx, dy), speed = Math.hypot(vx, vy);
      drag = null;
      if (dist < CLICK_SLOP) {
        cycle(clickDir());
      } else if (dist > THROW_DISTANCE || speed > THROW_SPEED) {
        // Leave the way it was thrown (or dragged, for a slow pull).
        cycle(speed > 300 ? { x: vx, y: vy } : { x: dx, y: dy });
      } else {
        gsap.to(el, { ...pose(TOP), duration: reduce ? 0.15 : 0.45, ease: reduce ? "power3.out" : "back.out(1.6)", overwrite: "auto" });
      }
    };

    // ---- hover: lift the top print, fan the rest ----
    const onEnter = (e: PointerEvent) => {
      if (!canHover || e.pointerType !== "mouse" || drag) return;
      hovering = true;
      layout(HOVER_DURATION, "power3.out");
    };
    const onLeave = (e: PointerEvent) => {
      if (!canHover || e.pointerType !== "mouse") return;
      hovering = false;
      if (!drag) layout(HOVER_DURATION, "power3.out");
    };

    root.addEventListener("pointerdown", onDown);
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerup", onUp);
    root.addEventListener("pointercancel", onUp);
    root.addEventListener("pointerenter", onEnter);
    root.addEventListener("pointerleave", onLeave);
    return () => {
      root.removeEventListener("pointerdown", onDown);
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerup", onUp);
      root.removeEventListener("pointercancel", onUp);
      root.removeEventListener("pointerenter", onEnter);
      root.removeEventListener("pointerleave", onLeave);
      deal.kill();
      gsap.killTweensOf(cards);
    };
  }, []);

  return (
    <section aria-label="Photos of me" className="mt-24 flex justify-center">
      <div
        ref={rootRef}
        // The pile's resting footprint is an obstacle for the particle
        // filter's beams.
        data-obstacle=""
        role="button"
        tabIndex={0}
        aria-label="Photos of me. Press to show the next one."
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            cycleRef.current();
          }
        }}
        // The drag owns the pointer over the pile (no native scroll or image
        // drag fighting it).
        className="relative aspect-[4/3] w-72 cursor-grab touch-none outline-none select-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-8 focus-visible:ring-offset-bg"
      >
        {PHOTOS.map((p, i) => (
          <div
            key={p.src}
            ref={(el) => { cardRefs.current[i] = el; }}
            className="absolute inset-0 bg-white p-2 pb-2.5 opacity-0 shadow-[0_1px_2px_rgba(27,25,23,0.12),0_10px_28px_rgba(27,25,23,0.16)] will-change-transform"
          >
            <div className="relative h-full overflow-hidden">
              <Image
                src={p.src}
                alt={p.alt}
                fill
                // The pile is w-72 (288px), but each print has p-2 with
                // border-box sizing, so the picture box is 272px wide.
                sizes="272px"
                // Above the fold: load all three now, and about1 (the LCP
                // image) first.
                loading="eager"
                fetchPriority={i === 0 ? "high" : "auto"}
                draggable={false}
                className="object-cover"
                style={{ objectPosition: p.position }}
              />
              {/* Faint edge where the photo meets the white border. */}
              <span aria-hidden className="pointer-events-none absolute inset-0 shadow-[inset_0_0_0_1px_rgba(27,25,23,0.08)]" />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
