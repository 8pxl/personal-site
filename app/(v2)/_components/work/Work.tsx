"use client";

import { useState } from "react";
import VideoTile from "../VideoTile";
import { WORK } from "./data";

// Gap between tiles.
const GAP = "0.5rem";

// The work section: every clip on screen at once in a 2-wide grid, then a
// two-column section underneath with the titles on the left and the active
// one's description on the right.
// - Hovering (or focusing) a title or a clip makes it active. The description
//   swaps immediately, and the other clips dim so the one being described
//   stands out. The dim fades on the link, not the <video>, so a decoding
//   video isn't the layer being faded.
// - All descriptions sit stacked in one grid cell, with only the active one
//   visible, so the column is as tall as the longest and nothing below jumps.
// - Each clip links to its project (or the full video when there's no link).
export default function Work() {
  const [active, setActive] = useState(0);

  return (
    <div>
      <div className="grid grid-cols-2" style={{ gap: GAP }}>
        {WORK.map((w, i) => (
          <a
            key={w.title}
            href={w.link?.href ?? w.video}
            target="_blank"
            rel="noreferrer"
            aria-label={`${w.title}: open ${w.link?.label ?? "video"}`}
            onPointerEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            className={`block rounded-xl outline-none transition-opacity duration-300 ease-out ${i === active ? "" : "opacity-35"}`}
          >
            <VideoTile src={w.video} label={w.title} controls={false} />
          </a>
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
