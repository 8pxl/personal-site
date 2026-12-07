"use client";

import { useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import { HEADING_SCROLL } from "../work/WorkHeader";

// Scroll-in for the words section, the same as the other sections: each
// [data-word] rises and fades in with the heading's tween (scrubbed, so it
// slides back out when you scroll up). The first runs exactly in step with
// the heading, so the gap under it never changes. The rest are spread down
// the page rather than all on one screen like the work clips, so each starts
// at its own position (when its top reaches the same line as the heading's).
// Off with reduced motion.
export default function WordsReveal({ children }: { children: React.ReactNode }) {
  const scope = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      gsap.registerPlugin(ScrollTrigger);
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        const { start, distance, y, ease } = HEADING_SCROLL;
        const heading = document.getElementById("words");
        gsap.utils.toArray<HTMLElement>("[data-word]").forEach((el, i) => {
          gsap.from(el, {
            scrollTrigger: {
              trigger: i === 0 && heading ? heading : el,
              start,
              end: `+=${distance}`,
              scrub: true,
              invalidateOnRefresh: true,
            },
            autoAlpha: 0,
            y,
            ease,
          });
        });
      });
      return () => mm.revert();
    },
    { scope },
  );

  return <div ref={scope}>{children}</div>;
}
