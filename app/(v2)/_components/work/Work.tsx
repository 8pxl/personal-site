"use client";

import { useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import VideoTile from "../VideoTile";
import { WORK } from "./data";

// Gap between tiles.
const GAP = "0.5rem";

// Shown in the description column while nothing is active.
const INTRO = "a selection of things ive done";

// The work section: every clip on screen at once in a 2-wide grid, then a
// two-column section underneath with the titles on the left and the active
// one's description on the right.
// - Hovering (or focusing) a title or a clip makes it active. The description
//   swaps immediately, and the other clips dim so the one being described
//   stands out. The dim fades on the link, not the <video>, so a decoding
//   video isn't the layer being faded.
// - When the pointer (or focus) leaves the section, nothing is active: every
//   clip is back at full opacity and the description reads INTRO.
// - All descriptions sit stacked in one grid cell, with only the active one
//   visible, so the column is as tall as the longest and nothing below jumps.
// - Each clip links to its project (or the full video when there's no link).
// - The clips rise and fade in tied to scroll (scrubbed, so they slide back
//   out when you scroll up), each by its own position, the right column a
//   beat behind the left. That runs on a wrapper around each link, so it
//   doesn't fight the link's hover dim. Off with reduced motion.
export default function Work() {
  const [active, setActive] = useState<number | null>(null);
  const grid = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      gsap.registerPlugin(ScrollTrigger);
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.utils.toArray<HTMLElement>("[data-tile]").forEach((tile, i) => {
          const lag = (i % 2) * 6; // % of the viewport
          gsap.from(tile, {
            scrollTrigger: {
              trigger: tile,
              start: `top ${100 - lag}%`,
              end: `top ${65 - lag}%`,
              scrub: true,
              invalidateOnRefresh: true,
            },
            autoAlpha: 0,
            y: 60,
            ease: "power2.out",
          });
        });
      });
      return () => mm.revert();
    },
    { scope: grid },
  );

  return (
    <div
      onPointerLeave={() => setActive(null)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setActive(null);
      }}
    >
      <div ref={grid} className="grid grid-cols-2" style={{ gap: GAP }}>
        {WORK.map((w, i) => (
          <div key={w.title} data-tile>
            <a
              href={w.link?.href ?? w.video}
              target="_blank"
              rel="noreferrer"
              aria-label={`${w.title}: open ${w.link?.label ?? "video"}`}
              onPointerEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              className={`block rounded-xl outline-none transition-opacity duration-300 ease-out ${active === null || i === active ? "" : "opacity-35"}`}
            >
              <VideoTile src={w.video} label={w.title} controls={false} />
            </a>
          </div>
        ))}
      </div>

      <div className="mt-6 grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] gap-x-8">
        <ul className="flex flex-col gap-1.5">
          {WORK.map((w, i) => (
            <li key={w.title}>
              <button
                type="button"
                onPointerEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onClick={() => setActive(i)}
                aria-pressed={i === active}
                className={`text-left font-medium transition-colors duration-150 outline-none focus-visible:underline focus-visible:underline-offset-4 ${
                  i === active ? "text-accent" : "text-fg/40 hover:text-fg/70"
                }`}
              >
                {w.title}
              </button>
            </li>
          ))}
        </ul>
        <div className="grid">
          <p
            aria-hidden={active !== null}
            className={`col-start-1 row-start-1 text-sm leading-relaxed text-fg/70 ${
              active === null ? "" : "invisible"
            }`}
          >
            {INTRO}
          </p>
          {WORK.map((w, i) => (
            <p
              key={w.title}
              aria-hidden={i !== active}
              className={`col-start-1 row-start-1 text-sm leading-relaxed text-fg/70 ${
                i === active ? "" : "invisible"
              }`}
            >
              {w.description}
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
