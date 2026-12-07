"use client";

import { gsap } from "gsap";
import { useLayoutEffect } from "react";

// Page-load entrance: every [data-reveal] block fades in while sliding up a
// little, in document order (top to bottom), ~80ms apart, with a strong
// ease-out. They start hidden in CSS (no flash before hydration) and play on
// load. Blocks that
// start below the fold just appear: animating what nobody can see only costs
// frames. Reduced motion: fade only.
const STAGGER = 0.08;
const RISE = 14; // px

export default function RevealOnLoad() {
  useLayoutEffect(() => {
    const all = gsap.utils.toArray<HTMLElement>(".v2 [data-reveal]");
    const items = all.filter((el) => el.getBoundingClientRect().top < window.innerHeight);
    gsap.set(all.filter((el) => !items.includes(el)), { opacity: 1 });
    if (items.length === 0) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const tween = gsap.fromTo(
      items,
      { opacity: 0, y: reduce ? 0 : RISE },
      { opacity: 1, y: 0, duration: 0.7, ease: "power3.out", stagger: STAGGER, clearProps: "transform" }
    );
    return () => {
      tween.kill();
    };
  }, []);

  return null;
}
