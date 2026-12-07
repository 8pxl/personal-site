"use client";

import { useId, useState } from "react";
import { Peralta } from "next/font/google";
import VideoTile from "../VideoTile";
import { WORK, type Work } from "./data";

const peralta = Peralta({ weight: "400", subsets: ["latin"] });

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

// 6. Margin notes: the caption sits in the wide empty margin to the left of
//    each video (from 1024px up); narrower screens get it underneath.
export function MarginNotes() {
  return (
    <div className="flex flex-col gap-10">
      {WORK.map((w) => (
        <article key={w.title} className="relative">
          <aside className="absolute top-1 right-[calc(100%+2.5rem)] hidden w-52 text-right lg:block">
            <h3 className="font-medium">{w.title}</h3>
            <p className="mt-0.5 text-sm text-fg/50">{w.kind}</p>
            <p className="mt-3 text-sm leading-relaxed text-fg/70">{w.description}</p>
            <OutLink w={w} className="mt-2 inline-block" />
          </aside>
          <VideoTile src={w.video} label={w.title} />
          <div className="mt-3 lg:hidden">
            <Meta w={w} />
            <p className="mt-2 text-sm leading-relaxed text-fg/70">{w.description}</p>
            <OutLink w={w} className="mt-2 inline-block" />
          </div>
        </article>
      ))}
    </div>
  );
}

// 7. Editorial: a big index number, the video, then a split row: title and
//    kind on the left, description on the right, like a magazine spread.
export function Editorial() {
  return (
    <div className="flex flex-col gap-16">
      {WORK.map((w, i) => (
        <article key={w.title}>
          <VideoTile src={w.video} label={w.title} />
          <div className="mt-5 grid gap-3 md:grid-cols-[1fr_2fr] md:gap-8">
            <div>
              <span className="text-sm text-fg/40 tabular-nums">{String(i + 1).padStart(2, "0")}</span>
              <h3 className="mt-1 text-xl font-medium">{w.title}</h3>
              <p className="mt-0.5 text-sm text-fg/50">{w.kind}</p>
            </div>
            <div>
              <p className="text-sm leading-relaxed text-fg/70">{w.description}</p>
              <OutLink w={w} className="mt-3 inline-block" />
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

// 8. Preview list: one player on top, a list of projects below. Hovering or
//    focusing (or tapping) a row puts its video in the player and its
//    description under the row.
export function PreviewList() {
  const [active, setActive] = useState(0);
  const w = WORK[active];
  return (
    <div>
      <VideoTile key={w.video} src={w.video} label={w.title} />
      <ul className="mt-6 border-t border-fg/15">
        {WORK.map((item, i) => {
          const on = i === active;
          return (
            <li key={item.title} className="border-b border-fg/15">
              <button
                type="button"
                aria-pressed={on}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onClick={() => setActive(i)}
                className={`flex w-full items-baseline justify-between gap-4 py-3 text-left outline-none transition-colors duration-150 ${on ? "text-fg" : "text-fg/45 hover:text-fg/80"}`}
              >
                <span className="font-medium">{item.title}</span>
                <span className="text-sm">{item.kind}</span>
              </button>
              {on ? (
                <div className="pb-4">
                  <p className="text-sm leading-relaxed text-fg/70">{item.description}</p>
                  <OutLink w={item} className="mt-2 inline-block" />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// 9. Tabs: project names as tabs; one video and its caption at a time.
//    (For production, Base UI's Tabs would handle the arrow-key roving.)
export function Tabs() {
  const [active, setActive] = useState(0);
  const id = useId();
  const w = WORK[active];
  return (
    <div>
      <div role="tablist" aria-label="Projects" className="flex flex-wrap gap-2">
        {WORK.map((item, i) => {
          const on = i === active;
          return (
            <button
              key={item.title}
              type="button"
              role="tab"
              id={`${id}-tab-${i}`}
              aria-selected={on}
              aria-controls={`${id}-panel`}
              onClick={() => setActive(i)}
              className={`rounded-full border px-3.5 py-1.5 text-sm outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-accent/40 ${on ? "border-fg bg-fg text-bg" : "border-fg/15 text-fg/70 hover:border-fg/40"}`}
            >
              {item.title}
            </button>
          );
        })}
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${active}`} className="mt-5">
        <VideoTile key={w.video} src={w.video} label={w.title} />
        <Meta w={w} className="mt-4" />
        <p className="mt-2 text-sm leading-relaxed text-fg/70">{w.description}</p>
        <OutLink w={w} className="mt-2 inline-block" />
      </div>
    </div>
  );
}

// 10. Polaroid: each video framed like the photo prints, title written on the
//     frame, slightly tilted, description underneath. Matches the pile above.
export function Polaroid() {
  return (
    <div className="flex flex-col gap-14">
      {WORK.map((w, i) => (
        <article key={w.title}>
          <div
            className={`bg-white p-3 pb-4 shadow-[0_1px_2px_rgba(27,25,23,0.12),0_10px_28px_rgba(27,25,23,0.14)] ${i % 2 ? "rotate-[0.6deg]" : "-rotate-[0.6deg]"}`}
          >
            <div className="overflow-hidden">
              <VideoTile src={w.video} label={w.title} />
            </div>
            <div className="mt-3 flex items-baseline justify-between gap-4 px-1">
              <h3 className={`${peralta.className} text-lg`}>{w.title}</h3>
              <span className="text-sm text-fg/45">{w.kind}</span>
            </div>
          </div>
          <p className="mt-5 text-sm leading-relaxed text-fg/70">{w.description}</p>
          <OutLink w={w} className="mt-2 inline-block" />
        </article>
      ))}
    </div>
  );
}

// 11. Shelving: the work hung on a wall system. Brushed-steel rails with
//     slot perforations run down both sides; each video sits on an accent-
//     blue shelf (thin plate, upturned ends, spanning rail to rail) with a
//     cabinet hanging below it: the top drawer is the caption (click to pull
//     it open for the description), the bottom drawer the link.

// Steel: banded grey gradient (brushed highlights), with a slot every 14px.
const STEEL =
  "linear-gradient(to right, #8b9096 0%, #d9dde1 22%, #f6f7f8 38%, #b5bbc1 55%, #eef0f2 72%, #8e949a 100%)";
const SLOTS = "repeating-linear-gradient(to bottom, transparent 0 8px, rgba(20,22,26,0.55) 8px 14px)";

function Rail({ side }: { side: "left" | "right" }) {
  return (
    <div
      aria-hidden
      // Phones: the side padding is narrower than the rails' offset, so no rails.
      className={`pointer-events-none absolute top-0 bottom-0 hidden w-2.5 rounded-[2px] sm:block shadow-[1px_0_2px_rgba(27,25,23,0.18)] ${side === "left" ? "-left-8" : "-right-8"}`}
      style={{ background: STEEL }}
    >
      <div className="absolute inset-y-2 left-1/2 w-[2px] -translate-x-1/2 rounded-full" style={{ background: SLOTS }} />
    </div>
  );
}

// The shelf in front view: a thin plate with its ends bent up, spanning from
// rail to rail (it overhangs the column by the rails' offset).
function Shelf() {
  return (
    <div aria-hidden className="relative -mx-2 -mt-[13px] h-[18px] sm:-mx-[1.85rem]">
      <div className="absolute inset-0 rounded-b-[7px] border-x-[5px] border-b-[5px] border-accent shadow-[0_6px_10px_-4px_rgba(27,25,23,0.35)]" />
    </div>
  );
}

function Cabinet({ w }: { w: Work }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const handle = "absolute top-2 left-1/2 h-[7px] w-16 -translate-x-1/2 rounded-full bg-fg/55 shadow-[inset_0_2px_2px_rgba(0,0,0,0.45)]";
  return (
    <div className="mt-3 overflow-hidden rounded-[3px] bg-accent p-1.5 text-bg shadow-[0_8px_18px_-8px_rgba(27,25,23,0.45)]">
      {/* Top drawer: the caption. */}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="relative block w-full rounded-[2px] border border-white/15 bg-white/[0.06] px-4 pt-6 pb-3 text-left outline-none transition-colors duration-150 hover:bg-white/[0.1] focus-visible:ring-2 focus-visible:ring-white/50"
      >
        <span aria-hidden className={handle} />
        <span className="flex items-baseline justify-between gap-4">
          <span className="font-medium">{w.title}</span>
          <span className="text-sm opacity-70">{w.kind}</span>
        </span>
      </button>
      <div
        id={id}
        className={`grid transition-[grid-template-rows] duration-[250ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="overflow-hidden" inert={!open}>
          <p className="px-4 pt-3 pb-2 text-sm leading-relaxed opacity-90">{w.description}</p>
        </div>
      </div>
      {/* Bottom drawer: the link. */}
      {w.link ? (
        <a
          href={w.link.href}
          target="_blank"
          rel="noreferrer"
          className="relative mt-1.5 block rounded-[2px] border border-white/15 bg-white/[0.06] px-4 pt-6 pb-3 text-sm outline-none transition-colors duration-150 hover:bg-white/[0.1] focus-visible:ring-2 focus-visible:ring-white/50"
        >
          <span aria-hidden className={handle} />
          {w.link.label} ↗
        </a>
      ) : null}
    </div>
  );
}

export function Shelving() {
  return (
    <div className="relative py-2">
      <Rail side="left" />
      <Rail side="right" />
      <div className="flex flex-col gap-14">
        {WORK.map((w) => (
          <article key={w.title}>
            <VideoTile src={w.video} label={w.title} />
            <Shelf />
            <Cabinet w={w} />
          </article>
        ))}
      </div>
    </div>
  );
}

export const VARIANTS = [
  { name: "Placard", Component: Placard },
  { name: "Zig-zag", Component: ZigZag },
  { name: "Hover reveal", Component: HoverReveal },
  { name: "Index", Component: Index },
  { name: "Strip", Component: Strip },
  { name: "Margin notes", Component: MarginNotes },
  { name: "Editorial", Component: Editorial },
  { name: "Preview list", Component: PreviewList },
  { name: "Tabs", Component: Tabs },
  { name: "Polaroid", Component: Polaroid },
  { name: "Shelving", Component: Shelving },
];
