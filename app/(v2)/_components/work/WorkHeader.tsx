"use client";

import { useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

// The heading's scroll tween: it starts when the heading's top reaches 85%
// of the viewport and runs over `distance` px of scroll. Exported so the
// clips, carousel and words run on the same clock (the first one exactly in
// step, keeping a constant gap under the heading).
// Narrow screens (phones): content is small relative to the screen, so on
// the desktop timing things were still faded until they were near the top
// third. There it starts as soon as the heading enters and runs over less
// scroll. Read once on load (it's only used in client effects; the server
// copy is never used).
const NARROW = typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches;
export const HEADING_SCROLL = {
  start: NARROW ? "top 100%" : "top 85%",
  distance: NARROW ? 140 : 220,
  y: NARROW ? 24 : 40,
  ease: "none",
} as const;

// A section heading ("things", "photos"), scrubbed in by scroll like v1: it
// fades up out of a slight blur. Off with reduced motion.
export default function WorkHeader({ id = "work", title = "things" }: { id?: string; title?: string }) {
  const scope = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      gsap.registerPlugin(ScrollTrigger);
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        // v1 skipped the blur here: it repaints every frame and those
        // browsers struggle with it.
        const cheap = /^((?!chrome|android).)*safari|firefox/i.test(navigator.userAgent);
        // Its own heading as the trigger, not "h2": a selector trigger can
        // resolve to the page's first h2, so a later heading would run on the
        // first one's scroll position (and be done before you reach it).
        const h2 = scope.current!.querySelector("h2");
        gsap.from(h2, {
          scrollTrigger: {
            trigger: h2,
            start: HEADING_SCROLL.start,
            end: `+=${HEADING_SCROLL.distance}`,
            scrub: true,
            invalidateOnRefresh: true,
          },
          autoAlpha: 0,
          y: HEADING_SCROLL.y,
          ...(cheap ? {} : { filter: "blur(3px)" }),
          ease: HEADING_SCROLL.ease,
        });
      });
      return () => mm.revert();
    },
    { scope }
  );

  return (
    <div ref={scope}>
      <h2 id={id} className="mb-6 text-2xl font-medium tracking-tight md:text-3xl">
        {title}
      </h2>
    </div>
  );
}
