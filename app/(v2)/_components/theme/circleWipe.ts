import { gsap } from "gsap";

// The site's circle wipe (the overlay in components/transition.tsx, same
// choreography as the page transition in components/providers.tsx), run in
// place from a point instead of around a navigation:
// two circles grow out of (x, y), the ring's outline closes the screen in its
// dark colour, `swap` runs while it's fully covered, then the ring opens back
// out from the same point onto whatever changed underneath.
// Sized so the circles reach the farthest corner from (x, y).
const RING = "#23223D";
const DUR = 0.7;
const OVERLAP = 0.54;
const HOLD = 0.1; // covered pause after the swap, for the restyle to land

const C1 = "#transitionCircle1";
const C2 = "#transitionCircle2";
const RING_EL = "#transitionRing";

export function circleWipe(x: number, y: number, swap: () => void, done?: () => void) {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const r = Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
  const d = r * 2;
  return (
    gsap
      .timeline({ onComplete: done })
      // From the point: the overlay normally sits at the screen's centre.
      .set([C1, C2, RING_EL], { visibility: "visible", left: x, top: y })
      .set([C1, C2], { width: 1, height: 1 })
      .set(RING_EL, { width: 1, height: 1, outlineWidth: 0, background: RING })
      .to(C1, { width: d, height: d, duration: DUR })
      .to(C2, { width: d, height: d, duration: DUR }, `-=${OVERLAP}`)
      .fromTo(RING_EL, { outlineWidth: 0 }, { outlineWidth: r, duration: DUR }, `-=${OVERLAP}`)
      .set(RING_EL, { background: "none" })
      .call(swap)
      // Open back out: the circles drop away under the ring, whose hole grows
      // while its outline thins.
      .set([C1, C2], { width: 0, height: 0 }, `+=${HOLD}`)
      .to(RING_EL, { width: d, height: d, duration: DUR })
      .to(RING_EL, { outlineWidth: 0, duration: DUR }, `-=${DUR / 2}`)
      // Back to the resting state the page transition expects.
      .set(RING_EL, { width: 1, height: 1, background: RING })
      .set([C1, C2, RING_EL], { visibility: "hidden", clearProps: "left,top" })
  );
}
