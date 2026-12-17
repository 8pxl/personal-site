"use client";

import { useRef, useState } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import VideoTile from "../VideoTile";
import { WORK } from "./data";
import { HEADING_SCROLL } from "./WorkHeader";

// Gap between tiles.
const GAP = "0.5rem";

// The first FEATURED things are big (2x2); any after them are smaller tiles
// in rows of three (two on phones), the "tiers" layout.
const FEATURED = 4;

// Whose description shows while nothing is hovered or focused.
const DEFAULT = 0;

// Scroll (px) between one clip starting to rise and the next. Tighter on
// narrow screens, where the whole grid is on screen at once and the last clip
// would otherwise still be faded near the top of it.
const STAGGER =
  typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches ? 40 : 90;

// The work section: the first four clips big in a 2-wide grid, any more as
// smaller tiles in rows of three beneath (two on phones), then a two-column
// section underneath with the titles on the left (all of them; a little gap
// where the small tier starts) and the active one's description on the right.
// Every tile, big or small, hovers the same way.
// - Hovering (or focusing) a title or a clip makes it active. The description
//   swaps immediately, and the other clips dim so the one being described
//   stands out. The dim fades on the link, not the <video>, so a decoding
//   video isn't the layer being faded.
// - When the pointer (or focus) leaves the section, nothing is active: every
//   clip is back at full opacity, and the description column shows the
//   DEFAULT thing's (VEX Robotics), its title in the full text colour (not
//   the accent, which marks the one being hovered).
// - All descriptions sit stacked in one grid cell, with only the active one
//   visible, so the column is as tall as the longest and nothing below jumps.
// - Each clip links to its project (or the full video when there's no link).
// - The clips rise and fade in tied to scroll (scrubbed, so they slide back
//   out when you scroll up), one after another in reading order (big tier,
//   then small), an even
//   STAGGER apart. They run on the heading's scroll clock and the first is
//   exactly in step with it, so the gap under the heading never changes.
//   That runs on a wrapper around each link, so it doesn't fight the link's
//   hover dim. Off with reduced motion.
export default function Work() {
  const [active, setActive] = useState<number | null>(null);
  // The description on show: the active thing's, else the default's.
  const shown = active ?? DEFAULT;
  const grid = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      gsap.registerPlugin(ScrollTrigger);
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        // One timeline on the heading's trigger, 1 unit = 1px of scroll.
        // Each clip runs the heading's tween, the next one STAGGER px later.
        const { start, distance, y, ease } = HEADING_SCROLL;
        const tiles = gsap.utils.toArray<HTMLElement>("[data-tile]");
        const tl = gsap.timeline({
          scrollTrigger: {
            // The element, not "#work": selector text here is scoped to the
            // grid (useGSAP scope), where the heading isn't.
            trigger: document.getElementById("work"),
            start,
            end: `+=${distance + (tiles.length - 1) * STAGGER}`,
            scrub: true,
            invalidateOnRefresh: true,
          },
        });
        tiles.forEach((tile, i) =>
          tl.from(tile, { autoAlpha: 0, y, ease, duration: distance }, i * STAGGER),
        );
      });
      return () => mm.revert();
    },
    { scope: grid },
  );

  const tile = (w: (typeof WORK)[number], i: number) => (
    <div key={w.title} data-tile>
      <a
        href={w.link?.href ?? w.video}
        target="_blank"
        rel="noreferrer"
        aria-label={`${w.title}: open ${w.link?.label ?? "video"}`}
        onPointerEnter={(e) => e.pointerType === "mouse" && setActive(i)}
        onFocus={() => setActive(i)}
        className={`block rounded-xl outline-none transition-opacity duration-300 ease-out ${active === null || i === active ? "" : "opacity-50"}`}
      >
        <VideoTile src={w.video} label={w.title} controls={false} />
      </a>
    </div>
  );

  return (
    // Hover only follows a mouse: a finger "leaves" as soon as it lifts,
    // which would clear the selection a tap just made. Taps select through
    // the titles' click instead.
    <div
      onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setActive(null);
      }}
    >
      <div ref={grid}>
        <div className="grid grid-cols-2" style={{ gap: GAP }}>
          {WORK.slice(0, FEATURED).map((w, i) => tile(w, i))}
        </div>
        {WORK.length > FEATURED && (
          <div className="grid grid-cols-2 sm:grid-cols-3" style={{ gap: GAP, marginTop: GAP }}>
            {WORK.slice(FEATURED).map((w, k) => tile(w, k + FEATURED))}
          </div>
        )}
      </div>

      {/* Narrow screens: the titles wrap in a row like tabs, the description
          under them. From sm: titles in a column on the left. */}
      <div className="mt-6 grid grid-cols-1 gap-y-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] sm:gap-x-8 sm:gap-y-0">
        {/* Each title's hit area is the full column width and the rows touch
            (padding, not gaps), so there's no dead space between them. -my
            keeps the first title level with the description. */}
        <ul className="flex flex-wrap gap-x-4 sm:-my-[3px] sm:flex-col sm:gap-x-0">
          {WORK.map((w, i) => (
            <li key={w.title} className={i === FEATURED ? "sm:mt-3" : undefined}>
              <button
                type="button"
                onPointerEnter={(e) => e.pointerType === "mouse" && setActive(i)}
                onFocus={() => setActive(i)}
                onClick={() => setActive(i)}
                aria-pressed={i === shown}
                className={`block py-[3px] text-left [touch-action:manipulation] sm:w-full font-medium transition-colors duration-150 outline-none focus-visible:underline focus-visible:underline-offset-4 ${
                  i === active ? "text-accent" : i === shown ? "text-fg" : "text-fg/40 hover:text-fg/70"
                }`}
              >
                {w.title}
              </button>
            </li>
          ))}
        </ul>
        <div className="grid">
          {WORK.map((w, i) => (
            <p
              key={w.title}
              aria-hidden={i !== shown}
              className={`col-start-1 row-start-1 text-sm leading-relaxed text-fg/70 ${
                i === shown ? "" : "invisible"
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
