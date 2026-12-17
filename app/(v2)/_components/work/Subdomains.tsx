"use client";

import Image from "next/image";
import { useLayoutEffect, useRef } from "react";
import { Badge } from "../PreviewLink";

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
    previewSize: [800, 325],
    description: "a daily geography game",
  },
] as const;

const SPEED = 70; // px/s, along each axis
const MARGIN = 12; // px, from the box's edges to where the words bounce
const STOP_TAU = 0.25; // s, a hovered word slowing to a stop
const GO_TAU = 0.5; // s, and getting back up to speed
const SNAP_TAU = 0.06; // s, ".keijay.me" moving onto a word and back
const HIT = 6; // px, around a word, for hovering it
// The period's centre below the top of its line box, in em (Inter at
// line-height 1: baseline at ~0.86em, the period ~0.12em tall).
const DOT_Y = 0.8;

type Word = { x: number; y: number; dx: number; dy: number; f: number };

// "things": the keijay.me subdomains, as words bouncing around a box like
// the DVD logo. Inside the box the filter's dot is replaced by ".keijay.me",
// its period where the pointer is. Hovering a word brings it to a gradual
// stop, ".keijay.me" snaps onto its end ("mapped.keijay.me") and the link's
// preview card opens. Clicking anywhere while a word is hovered opens it.
// Hover is hit-tested every frame (the words move under a still pointer),
// so it's driven by data-open, not :hover. Mouse only; on touch the words
// just bounce and tap through. Reduced motion: the words hold still.
export default function Subdomains() {
  const box = useRef<HTMLDivElement>(null);
  const links = useRef<(HTMLAnchorElement | null)[]>([]);
  const suffix = useRef<HTMLSpanElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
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
    const place = () =>
      words.forEach((w, i) => {
        const a = links.current[i];
        if (a) a.style.transform = `translate3d(${w.x}px, ${w.y}px, 0)`;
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

    // ".keijay.me": where it's drawn, and (when it's following the pointer)
    // how far it still is from where it should be, easing to nothing.
    let sx = NaN, sy = NaN, offX = 0, offY = 0;
    let attached = false;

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
      const W = el.clientWidth, H = el.clientHeight;
      const r = el.getBoundingClientRect();
      const px = mx - r.left - el.clientLeft, py = my - r.top - el.clientTop;
      const inside = fine.matches && px >= 0 && py >= 0 && px <= W && py <= H;
      const sw = sfx.offsetWidth;

      // Which word is hovered: the one under the pointer, keeping the one
      // already hovered while the pointer is on it or its ".keijay.me".
      let hover = -1;
      if (inside) {
        const hit = (i: number, extra: number, pad: number) => {
          const a = links.current[i]!;
          const w = words[i];
          return px >= w.x - pad && px <= w.x + a.offsetWidth + extra + pad && py >= w.y - pad && py <= w.y + a.offsetHeight + pad;
        };
        if (active.current >= 0 && hit(active.current, sw, HIT * 2)) hover = active.current;
        else hover = words.findIndex((_, i) => hit(i, 0, HIT));
      }
      setActive(hover);

      words.forEach((w, i) => {
        const a = links.current[i]!;
        const target = reduce || i === hover ? 0 : 1;
        w.f += (target - w.f) * (1 - Math.exp(-dt / (target < w.f ? STOP_TAU : GO_TAU)));
        const step = SPEED * w.f * dt;
        w.x += w.dx * step;
        w.y += w.dy * step;
        const maxX = W - a.offsetWidth - MARGIN, maxY = H - a.offsetHeight - MARGIN;
        if (w.x < MARGIN) [w.x, w.dx] = [MARGIN, 1];
        else if (w.x > maxX) [w.x, w.dx] = [Math.max(MARGIN, maxX), -1];
        if (w.y < MARGIN) [w.y, w.dy] = [MARGIN, 1];
        else if (w.y > maxY) [w.y, w.dy] = [Math.max(MARGIN, maxY), -1];
      });
      place();

      // ".keijay.me": on the hovered word's end, or with its period on the
      // pointer.
      sfx.style.opacity = inside ? "1" : "0";
      if (!inside) {
        sx = NaN;
        attached = false;
        return;
      }
      const fs = parseFloat(getComputedStyle(sfx).fontSize);
      const freeX = px - dot.current!.offsetWidth / 2, freeY = py - fs * DOT_Y;
      const k = reduce ? 1 : 1 - Math.exp(-dt / SNAP_TAU);
      if (hover >= 0) {
        const w = words[hover];
        const tx = w.x + links.current[hover]!.offsetWidth, ty = w.y;
        if (Number.isNaN(sx)) [sx, sy] = [tx, ty];
        sx += (tx - sx) * k;
        sy += (ty - sy) * k;
        attached = true;
      } else {
        if (attached) [offX, offY] = [sx - freeX, sy - freeY];
        else if (Number.isNaN(sx)) offX = offY = 0;
        attached = false;
        offX *= 1 - k;
        offY *= 1 - k;
        sx = freeX + offX;
        sy = freeY + offY;
      }
      sfx.style.transform = `translate3d(${sx}px, ${sy}px, 0)`;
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

  // Clicking off the word itself (on its ".keijay.me") while it's hovered.
  const onClick = (e: React.MouseEvent) => {
    const a = links.current[active.current];
    if (a && !a.contains(e.target as Node)) a.click();
  };

  return (
    // data-mcl-no-dot: the filter doesn't draw its dot in here.
    <div
      ref={box}
      data-mcl-no-dot=""
      onClick={onClick}
      className="relative mt-16 h-56 rounded-2xl border border-fg/10 sm:h-64"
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
          className="group absolute top-0 left-0 data-[open]:z-30 text-xl leading-none font-medium whitespace-nowrap text-fg outline-none will-change-transform"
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
              <Image src={s.preview} alt="" width={s.previewSize[0]} height={s.previewSize[1]} sizes="304px" loading="lazy" fetchPriority="low" className="block h-auto w-full" />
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
        className="pointer-events-none absolute top-0 left-0 z-10 text-xl leading-none font-medium whitespace-nowrap opacity-0 select-none"
      >
        <span ref={dot}>.</span>
        <span className="text-fg/45">keijay.me</span>
      </span>
    </div>
  );
}
