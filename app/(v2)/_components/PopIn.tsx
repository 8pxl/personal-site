"use client";

import { gsap } from "gsap";
import { useLayoutEffect, useRef } from "react";

// Intro for a row of small items: each slides in from the left, as if coming
// off an invisible conveyor belt, and pops into place, overshooting its size
// with a slight tilt that settles. Left to right, ~90ms apart.
//
// Children start hidden (CSS, so there's no flash before hydration). On a
// first visit it waits for the bouncing-ball intro to hand over to the page;
// otherwise (refresh, client navigation) it plays straight away. Reduced
// motion: a plain fade.
const STAGGER = 0.09;

export default function PopIn({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const items = Array.from(el.children) as HTMLElement[];
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let tl: gsap.core.Timeline | null = null;

    const play = () => {
      if (tl) return;
      tl = gsap.timeline();
      if (reduce) {
        tl.to(items, { opacity: 1, duration: 0.3, stagger: STAGGER, ease: "power1.out" });
        return;
      }
      items.forEach((item, i) => {
        const at = i * STAGGER;
        // Slide off the belt...
        tl!.fromTo(item, { x: -28, opacity: 0 }, { x: 0, opacity: 1, duration: 0.45, ease: "power3.out" }, at);
        // ...and pop: overshoot the size, tilt, settle.
        tl!.fromTo(
          item,
          { scale: 0.4, rotation: -18, y: 4 },
          { scale: 1, rotation: 0, y: 0, duration: 0.6, ease: "back.out(2.6)" },
          at
        );
      });
    };

    // Waiting on the intro? It's showing unless a refresh already marked it
    // seen (or this page arrived by client navigation, without one).
    const intro = document.querySelector(".intro");
    const introShowing =
      !!intro && !document.documentElement.hasAttribute("data-intro-seen") && getComputedStyle(intro).display !== "none";
    if (!introShowing) {
      play();
      return () => { tl?.kill(); };
    }
    // Start as the intro begins fading away, so the pop lands on the reveal.
    // (With reduced motion that fade starts at 0.2s, possibly before this
    // runs: if it's already under way, play now.)
    const fade = intro!.getAnimations().find((a) => (a as CSSAnimation).animationName === "intro-out");
    if (fade && fade.effect?.getComputedTiming().progress != null) {
      play();
      return () => { tl?.kill(); };
    }
    const onIntro = (e: AnimationEvent) => {
      if (e.animationName === "intro-out") play();
    };
    document.addEventListener("animationstart", onIntro);
    return () => {
      document.removeEventListener("animationstart", onIntro);
      tl?.kill();
    };
  }, []);

  return (
    <div ref={ref} className={`pop-in ${className ?? ""}`}>
      {children}
    </div>
  );
}
