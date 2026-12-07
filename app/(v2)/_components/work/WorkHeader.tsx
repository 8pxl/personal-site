"use client";

import { useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

// The "work" heading and divider, scrubbed in by scroll like v1: the heading
// fades up out of a slight blur, then the divider draws out from the left.
// The divider grows with scaleX rather than v1's width, so it stays on the
// compositor instead of re-laying out every frame. Off with reduced motion.
export default function WorkHeader() {
  const scope = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      gsap.registerPlugin(ScrollTrigger);
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        // v1 skipped the blur here: it repaints every frame and those
        // browsers struggle with it.
        const cheap = /^((?!chrome|android).)*safari|firefox/i.test(navigator.userAgent);
        gsap.from("h2", {
          scrollTrigger: { trigger: "h2", start: "top 85%", end: "+=360", scrub: true, invalidateOnRefresh: true },
          autoAlpha: 0,
          y: 40,
          ...(cheap ? {} : { filter: "blur(3px)" }),
          ease: "none",
        });
        gsap.from("hr", {
          scrollTrigger: { trigger: "hr", start: "top 85%", end: "+=420", scrub: true, invalidateOnRefresh: true },
          scaleX: 0,
          transformOrigin: "left center",
          ease: "power2.out",
        });
      });
      return () => mm.revert();
    },
    { scope }
  );

  return (
    <div ref={scope}>
      <h2 id="work" className="text-2xl font-medium tracking-tight md:text-3xl">
        work
      </h2>
      <hr className="v2-divider mt-4 mb-20 border-fg/15" />
    </div>
  );
}
