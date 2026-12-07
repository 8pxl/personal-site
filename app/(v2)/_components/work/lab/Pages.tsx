"use client";

import { useState } from "react";
import { ITEMS } from "./items";
import { Below, GAP, Section, Tile } from "./shared";

// Direction B, "Pages": the grid always shows four, big. The list indexes
// everything (grouped in fours); hovering a title from another group swaps
// the grid to that group with a quick fade, its tile active. Dots under the
// grid page through without the list. The page stays put when the pointer
// leaves; only the selection clears.
const PER = 4;
const PAGES = Math.ceil(ITEMS.length / PER);

export default function Pages() {
  const [active, setActive] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const select = (i: number | null) => {
    setActive(i);
    if (i !== null) setPage(Math.floor(i / PER));
  };
  const first = page * PER;

  return (
    <Section select={select}>
      {/* Keyed by page: a new set mounts and fades in (instant swap, short
          fade, ease-out; no exit, so hovering down the list never waits). */}
      <div
        key={page}
        className="grid grid-cols-2"
        style={{ gap: GAP, animation: "reveal-fade 220ms cubic-bezier(0.23, 1, 0.32, 1)" }}
      >
        {ITEMS.slice(first, first + PER).map((w, k) => (
          <Tile key={w.title} item={w} i={first + k} active={active} select={select} />
        ))}
      </div>
      <div className="mt-3 flex justify-center gap-1" role="group" aria-label="pages">
        {Array.from({ length: PAGES }, (_, p) => (
          <button
            key={p}
            type="button"
            aria-label={`page ${p + 1}`}
            aria-current={p === page}
            onClick={() => {
              setPage(p);
              setActive(null);
            }}
            className="grid size-6 place-items-center outline-none [touch-action:manipulation]"
          >
            <span
              className={`size-1.5 rounded-full transition-colors duration-150 ${p === page ? "bg-fg/70" : "bg-fg/20"}`}
            />
          </button>
        ))}
      </div>
      <Below
        items={ITEMS}
        active={active}
        select={select}
        breakAfter={Array.from({ length: PAGES - 1 }, (_, p) => (p + 1) * PER - 1)}
      />
    </Section>
  );
}
