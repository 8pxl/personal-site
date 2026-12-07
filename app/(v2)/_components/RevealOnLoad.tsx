"use client";

import { gsap } from "gsap";
import { useLayoutEffect } from "react";
import { whenRevealed } from "./introGate";

// Page-load entrance: every [data-reveal] block fades in while sliding up a
// little, in document order (top to bottom), ~80ms apart, with a strong
// ease-out. They start hidden in CSS (no flash before hydration) and play
// when the page is revealed (after the intro on a first visit). Reduced
// motion: fade only.
const STAGGER = 0.08;
const RISE = 14; // px

export default function RevealOnLoad() {
  useLayoutEffect(() => {
    const items = gsap.utils.toArray<HTMLElement>(".v2 [data-reveal]");
    if (items.length === 0) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let tween: gsap.core.Tween | null = null;
    const stop = whenRevealed(() => {
      tween = gsap.fromTo(
        items,
        { opacity: 0, y: reduce ? 0 : RISE },
        { opacity: 1, y: 0, duration: 0.7, ease: "power3.out", stagger: STAGGER, clearProps: "transform" }
      );
    });
    return () => {
      stop();
      tween?.kill();
    };
  }, []);

  return null;
}
