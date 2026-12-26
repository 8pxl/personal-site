"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { HEADING_SCROLL } from "./WorkHeader";
import { Badge } from "../PreviewLink";
import PreviewImage, { useCanHover } from "../PreviewImage";
import { cursorDot } from "../particle-filter/cursor";

const SITES = [
  {
    name: "climbtech",
    href: "https://climbtech.keijay.me",
    icon: "/links/climbtech-icon.svg",
    iconBg: "#000",
    iconScale: 1,
    preview: "/links/climbtech.jpg",
    previewSize: [800, 500],
    description: "a guide to buildering at georgia tech",
  },
  {
    name: "mapped",
    href: "https://mapped.keijay.me",
    icon: "/links/mapped-icon.svg",
    iconBg: "#111214",
    iconScale: 1,
    preview: "/links/mapped.jpg",
    previewSize: [800, 550],
    description: "a daily geography game",
  },
] as const;

const SPEED = 70; // px/s, along each axis
const MARGIN = 12; // px, from the box's edges to where the words bounce
const STOP_TAU = 0.25; // s, a hovered word slowing to a stop
const GO_TAU = 0.5; // s, and getting back up to speed
// ".keijay.me" moving onto a word and back: a critically damped spring,
// this angular frequency (rad/s); it settles in about 4.7/SNAP_W s.
const SNAP_W = 9.4; // ~0.5s
const GAP = 4; // px, between the cursor dot and ".keijay.me"
// Middle of the x-height below the top of the line box, in em (Ortica at
// line-height 1: baseline ~0.86em, x-height ~0.54em after font-size-adjust).
const X_MID = 0.59;
const HIT = 6; // px, around a word, for starting to hover it
const BUMP = 4; // px, how close two words get before they bounce apart
const STICKY = 28; // px, around a hovered word and its ".keijay.me", for keeping it

type Word = { x: number; y: number; dx: number; dy: number; f: number };

// "things": the keijay.me subdomains, as words bouncing around a box like
// the DVD logo. Inside the box the filter's rings (contours) fade out and
// ".keijay.me" rides beside its cursor dot. When the dot is on a word, the
// word comes to a gradual stop, ".keijay.me" snaps onto its end
// ("mapped.keijay.me") and the link's preview card opens.
// The words also bounce off each other.
// Clicking anywhere while a word is hovered opens it. Hover is hit-tested
// every frame (the words move under a still pointer), so it's driven by
// data-open, not :hover. Mouse only; on touch the words just bounce and tap
// through. Reduced motion: the words hold still.
// So on touch the cards have no photos (see PreviewImage), unless a word is
// focused from a keyboard, which opens its card too.
export default function Subdomains() {
  const canHover = useCanHover();
  const [focused, setFocused] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const links = useRef<(HTMLAnchorElement | null)[]>([]);
  const suffix = useRef<HTMLSpanElement>(null);
  const active = useRef(-1);

  useLayoutEffect(() => {
    const el = box.current!;
    const sfx = suffix.current!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");

    // Spread out, each heading off diagonally.
    const words: Word[] = SITES.map((_, i) => ({
      x: MARGIN + Math.random() * Math.max(0, el.clientWidth - 160),
      y: MARGIN + ((i + 0.5) / SITES.length) * (el.clientHeight - 2 * MARGIN - 24),
      dx: Math.random() < 0.5 ? -1 : 1,
      dy: Math.random() < 0.5 ? -1 : 1,
      f: 1,
    }));
    // A plain 2D transform, not a promoted layer (will-change), which got
    // resampled between pixels and blurred the text. Moving, positions are
    // fractional, so the motion is even (rounding every frame made uneven
    // steps, a visible judder at low speed); at rest they're snapped to whole
    // device pixels.
    const dpr = window.devicePixelRatio || 1;
    const px1 = (v: number) => Math.round(v * dpr) / dpr;
    const place = () =>
      words.forEach((w, i) => {
        const a = links.current[i];
        const x = w.f === 0 ? px1(w.x) : w.x, y = w.f === 0 ? px1(w.y) : w.y;
        if (a) a.style.transform = `translate(${x}px, ${y}px)`;
      });
    place();

    let mx = NaN, my = NaN; // pointer, in client coordinates
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      mx = e.clientX;
      my = e.clientY;
    };
    const onLeave = () => (mx = my = NaN);
    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);

    // ".keijay.me" is drawn at its anchor (the pointer, or the hovered
    // word's end) plus an offset that a critically damped spring pulls to
    // zero. Switching anchors keeps it where it is (the offset takes up the
    // difference) and the spring carries it over.
    let offX = 0, offY = 0, velX = 0, velY = 0;
    let anchor = -2; // hovered word, -1 for the pointer, -2 when hidden
    let sx = 0, sy = 0;

    const setActive = (i: number) => {
      if (i === active.current) return;
      links.current[active.current]?.removeAttribute("data-open");
      if (i >= 0) links.current[i]?.setAttribute("data-open", "");
      active.current = i;
    };

    let raf = 0, last = 0, running = false;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      // All layout reads first, before this frame's writes, so none of them
      // forces a synchronous style/layout pass.
      const W = el.clientWidth, H = el.clientHeight;
      const r = el.getBoundingClientRect();
      const ws = links.current.map((a) => a!.getBoundingClientRect().width);
      const hs = links.current.map((a) => a!.offsetHeight);
      const sw = sfx.offsetWidth;
      const fs = parseFloat(getComputedStyle(sfx).fontSize);
      const ox = r.left + el.clientLeft, oy = r.top + el.clientTop;
      // Inside: by the real pointer. Hover: by the filter's dot, which is
      // what's shown (the real pointer if it isn't drawn).
      const inside = fine.matches && mx >= ox && my >= oy && mx <= ox + W && my <= oy + H;
      const shown = !Number.isNaN(cursorDot.x);
      const px = (shown ? cursorDot.x : mx) - ox, py = (shown ? cursorDot.y : my) - oy;

      // Which word is hovered: the one under the dot. The hovered one
      // keeps it while the dot is anywhere near it or its ".keijay.me"
      // (it slides a little as it stops, and shouldn't slide out from under
      // the pointer and start up again).
      let hover = -1;
      if (inside) {
        const hit = (i: number, extra: number, pad: number) => {
          const w = words[i];
          return px >= w.x - pad && px <= w.x + ws[i] + extra + pad && py >= w.y - pad && py <= w.y + hs[i] + pad;
        };
        if (active.current >= 0 && hit(active.current, sw, STICKY)) hover = active.current;
        else hover = words.findIndex((_, i) => hit(i, 0, HIT));
      }
      setActive(hover);

      // The words bounce off each other: while two overlap, each heads away
      // from the other along the axis they overlap least on (the side they
      // touched on). Only headings change, never positions, so nothing
      // jumps. A hovered word counts with its ".keijay.me", and being
      // stopped, works as a wall.
      for (let i = 0; i < words.length; i++) {
        for (let j = i + 1; j < words.length; j++) {
          const a = words[i], b = words[j];
          const aw = ws[i] + (i === hover ? sw : 0), bw = ws[j] + (j === hover ? sw : 0);
          const ox = Math.min(a.x + aw, b.x + bw) - Math.max(a.x, b.x) + BUMP;
          const oy = Math.min(a.y + hs[i], b.y + hs[j]) - Math.max(a.y, b.y) + BUMP;
          if (ox <= 0 || oy <= 0) continue;
          if (ox < oy) {
            a.dx = a.x + aw / 2 < b.x + bw / 2 ? -1 : 1;
            b.dx = -a.dx;
          } else {
            a.dy = a.y + hs[i] / 2 < b.y + hs[j] / 2 ? -1 : 1;
            b.dy = -a.dy;
          }
        }
      }

      words.forEach((w, i) => {
        const target = reduce || i === hover ? 0 : 1;
        w.f += (target - w.f) * (1 - Math.exp(-dt / (target < w.f ? STOP_TAU : GO_TAU)));
        if (w.f < 0.002 && target === 0) w.f = 0;
        const step = SPEED * w.f * dt;
        w.x += w.dx * step;
        w.y += w.dy * step;
        const maxX = W - ws[i] - MARGIN, maxY = H - hs[i] - MARGIN;
        if (w.x < MARGIN) [w.x, w.dx] = [MARGIN, 1];
        else if (w.x > maxX) [w.x, w.dx] = [Math.max(MARGIN, maxX), -1];
        if (w.y < MARGIN) [w.y, w.dy] = [MARGIN, 1];
        else if (w.y > maxY) [w.y, w.dy] = [Math.max(MARGIN, maxY), -1];
      });
      place();

      sfx.style.opacity = inside ? "1" : "0";
      if (!inside) {
        anchor = -2;
        return;
      }
      // Its anchor: the hovered word's end, or just right of the cursor dot,
      // centred on it.
      let ax: number, ay: number;
      if (hover >= 0) {
        const w = words[hover];
        ax = (w.f === 0 ? px1(w.x) : w.x) + ws[hover];
        ay = w.f === 0 ? px1(w.y) : w.y;
      } else {
        ax = px + (shown ? cursorDot.r : 4) + GAP;
        ay = py - fs * X_MID;
      }
      if (anchor === -2) {
        offX = offY = velX = velY = 0; // just came in: straight onto it
      } else if (anchor !== hover) {
        offX = sx - ax;
        offY = sy - ay;
      }
      anchor = hover;
      sfx.toggleAttribute("data-on", hover >= 0);
      if (reduce) {
        offX = offY = velX = velY = 0;
      } else {
        // Semi-implicit Euler, in small steps for stability.
        const n = Math.ceil(dt / 0.004);
        const h = dt / n;
        for (let j = 0; j < n; j++) {
          velX += (-SNAP_W * SNAP_W * offX - 2 * SNAP_W * velX) * h;
          velY += (-SNAP_W * SNAP_W * offY - 2 * SNAP_W * velY) * h;
          offX += velX * h;
          offY += velY * h;
        }
        if (Math.abs(offX) + Math.abs(offY) < 0.05 && Math.abs(velX) + Math.abs(velY) < 0.5) offX = offY = velX = velY = 0;
      }
      sx = ax + offX;
      sy = ay + offY;
      // Snapped like the words once it's settled on one that's stopped.
      const still = hover >= 0 && words[hover].f === 0 && offX === 0 && offY === 0;
      sfx.style.transform = still ? `translate(${px1(sx)}px, ${px1(sy)}px)` : `translate(${sx}px, ${sy}px)`;
    };

    // Only while the box is on screen.
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !running) {
        running = true;
        last = performance.now();
        raf = requestAnimationFrame(frame);
      } else if (!e.isIntersecting && running) {
        running = false;
        cancelAnimationFrame(raf);
      }
    });
    io.observe(el);

    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  // The subheader and box rise and fade in with scroll like the headings and
  // clips (scrubbed, on their own position). Off with reduced motion.
  useGSAP(() => {
    gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(wrap.current, {
        scrollTrigger: {
          trigger: wrap.current,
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

  // Clicking off the word itself (on its ".keijay.me") while it's hovered.
  const onClick = (e: React.MouseEvent) => {
    const a = links.current[active.current];
    if (a && !a.contains(e.target as Node)) a.click();
  };

  return (
    // z-20: the scroll tween leaves a transform on this wrapper, which makes
    // it a stacking context; without it the preview cards would slide under
    // the sections after it.
    <div ref={wrap} className="relative z-20 mt-16">
      <h3 className="mb-4 text-xl font-medium tracking-tight">more websites</h3>
      {/* data-mcl-no-rings: the filter doesn't draw its rings in here. */}
      <div
        ref={box}
        data-mcl-no-rings=""
        onClick={onClick}
        className="relative h-56 rounded-2xl border border-fg/10 sm:h-64"
      >
      {SITES.map((s, i) => (
        <a
          key={s.name}
          ref={(a) => {
            links.current[i] = a;
          }}
          href={s.href}
          target="_blank"
          rel="noreferrer"
          onFocus={(e) => {
            if (e.currentTarget.matches(":focus-visible")) setFocused(true);
          }}
          className="group absolute top-0 left-0 data-[open]:z-30 text-xl leading-none font-medium whitespace-nowrap text-fg outline-none"
        >
          <span className="decoration-fg/30 underline-offset-4 group-focus-visible:underline group-data-[open]:underline">
            {s.name}
          </span>
          {/* The same card as PreviewLink's, opened by data-open. */}
          <span
            aria-hidden
            data-cloud-cover=""
            className="pointer-events-none invisible absolute top-full left-0 z-20 mt-3 w-80 origin-top-left scale-[0.96] rounded-2xl border border-fg/10 bg-surface p-2 text-left text-base leading-normal font-normal whitespace-normal opacity-0 shadow-[0_12px_32px_rgba(27,25,23,0.18)] transition-[opacity,scale,visibility] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] select-none group-focus-visible:visible group-focus-visible:scale-100 group-focus-visible:opacity-100 group-data-[open]:visible group-data-[open]:scale-100 group-data-[open]:opacity-100 group-data-[open]:delay-100 motion-reduce:scale-100"
          >
            <span className="block overflow-hidden rounded-xl border border-fg/10">
              <PreviewImage show={canHover || focused} src={s.preview} width={s.previewSize[0]} height={s.previewSize[1]} sizes="304px" />
            </span>
            <span className="flex items-center justify-between gap-3 px-2 pt-3 text-[15px]">
              <span className="flex items-center gap-2 font-medium">
                <Badge icon={s.icon} iconBg={s.iconBg} iconScale={s.iconScale} />
                {s.name}
              </span>
              <span className="text-fg/45">{s.name}.keijay.me</span>
            </span>
            <span className="block px-2 pt-1.5 pb-2 text-sm leading-relaxed text-fg/60">{s.description}</span>
          </span>
        </a>
      ))}
      <span
        ref={suffix}
        aria-hidden
        // Fades in and out with the pointer entering and leaving the box;
        // underlined with the word it's on (data-on).
        className="pointer-events-none absolute top-0 left-0 z-10 text-xl leading-none font-medium whitespace-nowrap text-fg/45 decoration-fg/30 underline-offset-4 opacity-0 transition-opacity duration-300 ease-out select-none data-[on]:underline"
      >
        .keijay.me
      </span>
      </div>
    </div>
  );
}
