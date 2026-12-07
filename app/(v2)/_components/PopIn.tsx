"use client";

import { gsap } from "gsap";
import { useLayoutEffect, useRef } from "react";
import { whenRevealed } from "./introGate";

// Intro for a row of small items: each jumps in from the left along a real
// parabola, as if tossed off an invisible conveyor belt. Horizontal speed is
// constant (linear), height follows gravity (decelerating up, accelerating
// down), and it turns from -45deg to upright on the way, landing with a small
// hop. The rightmost lands first (first off the belt), ~90ms apart.
//
// Children start hidden (CSS, so there's no flash before hydration). On a
// first visit it waits for the bouncing-ball intro to hand over to the page;
// otherwise (refresh, client navigation) it plays straight away. Reduced
// motion: a plain fade.
const STAGGER = 0.09;
const JUMP = 0.5; // s from take-off to landing
const DISTANCE = 36; // px travelled sideways
const HEIGHT = 22; // px at the top of the arc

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
        tl.to(items, { opacity: 1, duration: 0.3, stagger: { each: STAGGER, from: "end" }, ease: "power1.out" });
        return;
      }
      items.forEach((item, i) => {
        const at = (items.length - 1 - i) * STAGGER;
        // Across at constant speed, turning upright.
        tl!.fromTo(item, { x: -DISTANCE, rotation: -45 }, { x: 0, rotation: 0, duration: JUMP, ease: "none" }, at);
        tl!.fromTo(item, { opacity: 0 }, { opacity: 1, duration: JUMP * 0.3, ease: "none" }, at);
        // Up and down under gravity: quadratic ease out to the apex, then in.
        tl!.fromTo(item, { y: 0 }, { y: -HEIGHT, duration: JUMP / 2, ease: "power1.out" }, at)
          .to(item, { y: 0, duration: JUMP / 2, ease: "power1.in" }, at + JUMP / 2)
          // A small hop on landing.
          .to(item, { y: -3, duration: 0.09, ease: "power1.out" }, at + JUMP)
          .to(item, { y: 0, duration: 0.09, ease: "power1.in" }, at + JUMP + 0.09);
      });
    };

    const stop = whenRevealed(play);
    return () => {
      stop();
      tl?.kill();
    };
  }, []);

  return (
    <div ref={ref} className={`pop-in ${className ?? ""}`}>
      {children}
    </div>
  );
}
