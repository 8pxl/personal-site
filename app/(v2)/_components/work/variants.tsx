"use client";

import { useId, useState } from "react";
import VideoTile from "../VideoTile";
import { WORK, type Work } from "./data";

// Prototype: five ways to caption the work videos. Same content, different
// layout / interaction. Picked between with WorkLab's picker.

function Meta({ w, className = "" }: { w: Work; className?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 ${className}`}>
      <h3 className="font-medium">{w.title}</h3>
      <span className="text-sm text-fg/50">{w.kind}</span>
    </div>
  );
}

function OutLink({ w, className = "" }: { w: Work; className?: string }) {
  if (!w.link) return null;
  return (
    <a
      href={w.link.href}
      target="_blank"
      rel="noreferrer"
      className={`text-sm underline decoration-fg/30 underline-offset-4 hover:decoration-fg ${className}`}
    >
      {w.link.label} ↗
    </a>
  );
}

// 1. Placard: a label under each video, like the card next to a painting.
export function Placard() {
  return (
    <div className="flex flex-col gap-12">
      {WORK.map((w) => (
        <article key={w.title}>
          <VideoTile src={w.video} label={w.title} />
          <Meta w={w} className="mt-4" />
          <p className="mt-2 text-sm leading-relaxed text-fg/70">{w.description}</p>
          <OutLink w={w} className="mt-2 inline-block" />
        </article>
      ))}
    </div>
  );
}

// 2. Zig-zag: video and text side by side, alternating sides. Stacks on
//    narrow screens.
export function ZigZag() {
  return (
    <div className="flex flex-col gap-14">
      {WORK.map((w, i) => (
        <article key={w.title} className="grid items-center gap-5 md:grid-cols-[3fr_2fr]">
          <div className={i % 2 ? "md:order-2" : ""}>
            <VideoTile src={w.video} label={w.title} />
          </div>
          <div className={i % 2 ? "md:order-1" : ""}>
            <h3 className="font-medium">{w.title}</h3>
            <p className="mt-0.5 text-sm text-fg/50">{w.kind}</p>
            <p className="mt-3 text-sm leading-relaxed text-fg/70">{w.description}</p>
            <OutLink w={w} className="mt-3 inline-block" />
          </div>
        </article>
      ))}
    </div>
  );
}

// 3. Hover reveal: the caption rises over a darkened video on hover (200ms,
//    strong ease-out). Devices without hover get it under the video instead.
export function HoverReveal() {
  return (
    <div className="flex flex-col gap-6">
      {WORK.map((w) => (
        <article key={w.title}>
          <div className="group relative overflow-hidden rounded-xl">
            <VideoTile src={w.video} label={w.title} />
            <div className="pointer-events-none absolute inset-0 hidden items-end bg-gradient-to-t from-fg/85 via-fg/25 to-transparent p-5 text-bg opacity-0 transition-opacity duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:opacity-100 [@media(hover:hover)]:flex">
              <div className="translate-y-2 transition-[translate] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:translate-y-0 motion-reduce:translate-y-0">
                <div className="flex items-baseline gap-3">
                  <h3 className="font-medium">{w.title}</h3>
                  <span className="text-sm opacity-70">{w.kind}</span>
                </div>
                <p className="mt-1.5 max-w-prose text-sm leading-relaxed opacity-85">{w.description}</p>
              </div>
            </div>
          </div>
          {w.link ? <OutLink w={w} className="mt-2 inline-block [@media(hover:hover)]:hidden" /> : null}
          <div className="mt-3 [@media(hover:hover)]:hidden">
            <Meta w={w} />
            <p className="mt-2 text-sm leading-relaxed text-fg/70">{w.description}</p>
          </div>
        </article>
      ))}
    </div>
  );
}

// 4. Index: a list of projects; each row expands to its video and
//    description (one open at a time, the first by default). Height animates
//    via the grid 0fr -> 1fr trick, 250ms ease-out.
export function Index() {
  const [open, setOpen] = useState(0);
  const id = useId();
  return (
    <div className="border-t border-fg/15">
      {WORK.map((w, i) => {
        const isOpen = open === i;
        return (
          <article key={w.title} className="border-b border-fg/15">
            <h3>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`${id}-${i}`}
                onClick={() => setOpen(isOpen ? -1 : i)}
                className="flex w-full items-baseline justify-between gap-4 py-4 text-left outline-none focus-visible:underline"
              >
                <span className="font-medium">{w.title}</span>
                <span className="flex items-baseline gap-3 text-sm text-fg/50">
                  {w.kind}
                  <span
                    aria-hidden
                    className={`inline-block transition-[rotate] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${isOpen ? "rotate-45" : ""}`}
                  >
                    +
                  </span>
                </span>
              </button>
            </h3>
            <div
              id={`${id}-${i}`}
              className={`grid transition-[grid-template-rows] duration-[250ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
            >
              <div className="overflow-hidden" inert={!isOpen}>
                <div className="pb-6">
                  <VideoTile src={w.video} label={w.title} />
                  <p className="mt-3 text-sm leading-relaxed text-fg/70">{w.description}</p>
                  <OutLink w={w} className="mt-2 inline-block" />
                </div>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

// 5. Strip: a horizontal row of cards, scrolled sideways with snap points;
//    the next card peeks in so it reads as scrollable.
export function Strip() {
  return (
    <div className="-mx-2 flex snap-x snap-mandatory gap-5 overflow-x-auto px-2 pb-4 [scrollbar-width:thin]">
      {WORK.map((w) => (
        <article key={w.title} className="w-[82%] shrink-0 snap-start">
          <VideoTile src={w.video} label={w.title} />
          <Meta w={w} className="mt-3" />
          <p className="mt-2 text-sm leading-relaxed text-fg/70">{w.description}</p>
          <OutLink w={w} className="mt-2 inline-block" />
        </article>
      ))}
    </div>
  );
}

export const VARIANTS = [
  { name: "Placard", Component: Placard },
  { name: "Zig-zag", Component: ZigZag },
  { name: "Hover reveal", Component: HoverReveal },
  { name: "Index", Component: Index },
  { name: "Strip", Component: Strip },
];
