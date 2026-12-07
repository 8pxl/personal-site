"use client";

import { useRef } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

// The "things" heading, scrubbed in by scroll like v1: it fades up out of a
// slight blur. Off with reduced motion.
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
      });
      return () => mm.revert();
    },
    { scope }
  );

  return (
    <div ref={scope}>
      <h2 id="work" className="mb-6 text-2xl font-medium tracking-tight md:text-3xl">
        things
      </h2>
    </div>
  );
}
