"use client";

import { useState } from "react";
import VideoTile from "../VideoTile";
import { WORK } from "./data";

// Gap between tiles. The sliding border's offsets are computed from it.
const GAP = "0.5rem";

// The work section: every clip on screen at once in a 2-wide grid, then a
// two-column section underneath with the titles on the left and the active
// one's description on the right.
// - Hovering (or focusing) a title or a clip makes it active. The description
//   swaps immediately, and a border slides across the grid to the clip being
//   described.
// - All descriptions sit stacked in one grid cell, with only the active one
//   visible, so the column is as tall as the longest and nothing below jumps.
// - Each clip links to its project (or the full video when there's no link).
export default function Work() {
  const [active, setActive] = useState(0);
  const col = active % 2;
  const row = Math.floor(active / 2);

  return (
    <div>
      <div className="relative grid grid-cols-2" style={{ gap: GAP }}>
        {WORK.map((w, i) => (
          <a
            key={w.title}
            href={w.link?.href ?? w.video}
            target="_blank"
            rel="noreferrer"
            aria-label={`${w.title}: open ${w.link?.label ?? "video"}`}
            onPointerEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            className="block rounded-xl outline-none"
          >
            <VideoTile src={w.video} label={w.title} controls={false} />
          </a>
        ))}
        {/* Sized to one tile and translated by whole tile+gap steps, so
            percentages of its own size line it up with any cell. */}
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 left-0 aspect-video transition-transform duration-500 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
          style={{
            width: `calc((100% - ${GAP}) / 2)`,
            transform: `translate(calc(${col} * (100% + ${GAP})), calc(${row} * (100% + ${GAP})))`,
          }}
        >
          <div className="absolute -inset-1 rounded-2xl border-2 border-accent" />
        </div>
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
