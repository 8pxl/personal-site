"use client";

import VideoTile from "../../VideoTile";
import type { Work } from "../data";

// Pieces the prototype layouts share, matching the live work section:
// mouse-only hover (a finger "leaves" as it lifts), taps select via click,
// the other clips dim while one is active.

export const GAP = "0.5rem";

export type Select = (i: number | null) => void;

export const mouseOnly = (fn: () => void) => (e: React.PointerEvent) => {
  if (e.pointerType === "mouse") fn();
};

export function Tile({ item, i, active, select }: { item: Work; i: number; active: number | null; select: Select }) {
  return (
    <a
      href={item.link?.href ?? item.video}
      target="_blank"
      rel="noreferrer"
      aria-label={`${item.title}: open ${item.link?.label ?? "video"}`}
      onPointerEnter={mouseOnly(() => select(i))}
      onFocus={() => select(i)}
      className={`block rounded-xl outline-none transition-opacity duration-300 ease-out ${
        active === null || i === active ? "" : "opacity-35"
      }`}
    >
      <VideoTile src={item.video} label={item.title} controls={false} />
    </a>
  );
}

// Titles on the left (wrapping like tabs on narrow screens), the active one's
// description on the right. `breakAfter`: indices after which the list gets a
// little extra space (to show groups).
export function Below({
  items,
  active,
  select,
  breakAfter = [],
}: {
  items: Work[];
  active: number | null;
  select: Select;
  breakAfter?: number[];
}) {
  return (
    <div className="mt-6 grid grid-cols-1 gap-y-3 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)] sm:gap-x-8 sm:gap-y-0">
      <ul className="flex flex-wrap gap-x-4 sm:-my-[3px] sm:flex-col sm:gap-x-0">
        {items.map((w, i) => (
          <li key={w.title} className={breakAfter.includes(i - 1) ? "sm:mt-3" : ""}>
            <button
              type="button"
              onPointerEnter={mouseOnly(() => select(i))}
              onFocus={() => select(i)}
              onClick={() => select(i)}
              aria-pressed={i === active}
              className={`block py-[3px] text-left font-medium transition-colors duration-150 outline-none [touch-action:manipulation] focus-visible:underline focus-visible:underline-offset-4 sm:w-full ${
                i === active ? "text-accent" : "text-fg/40 hover:text-fg/70"
              }`}
            >
              {w.title}
            </button>
          </li>
        ))}
      </ul>
      <div className="grid">
        {items.map((w, i) => (
          <p
            key={w.title}
            aria-hidden={i !== active}
            className={`col-start-1 row-start-1 text-sm leading-relaxed text-fg/70 ${i === active ? "" : "invisible"}`}
          >
            {w.description}
          </p>
        ))}
      </div>
    </div>
  );
}

// The section wrapper: leaving it (mouse) or tabbing out clears the
// selection.
export function Section({ select, children }: { select: Select; children: React.ReactNode }) {
  return (
    <div
      onPointerLeave={mouseOnly(() => select(null))}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) select(null);
      }}
    >
      {children}
    </div>
  );
}
