"use client";

import { useState } from "react";
import { ITEMS } from "./items";
import { Below, GAP, Section, Tile } from "./shared";

// Direction A, "Tiers": the best four stay big in the 2x2, everything after
// them is a smaller tile in rows of three (two on phones). Every tile hovers
// the same way: the rest dim and its description shows. The list on the left
// indexes all of them, with a gap where the small tier starts.
const FEATURED = 4;

export default function Tiers() {
  const [active, setActive] = useState<number | null>(null);
  return (
    <Section select={setActive}>
      <div className="grid grid-cols-2" style={{ gap: GAP }}>
        {ITEMS.slice(0, FEATURED).map((w, i) => (
          <Tile key={w.title} item={w} i={i} active={active} select={setActive} />
        ))}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3" style={{ gap: GAP, marginTop: GAP }}>
        {ITEMS.slice(FEATURED).map((w, k) => (
          <Tile key={w.title} item={w} i={k + FEATURED} active={active} select={setActive} />
        ))}
      </div>
      <Below items={ITEMS} active={active} select={setActive} breakAfter={[FEATURED - 1]} />
    </Section>
  );
}
