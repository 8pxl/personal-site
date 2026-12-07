"use client";

import { startTransition, useRef } from "react";
import { gsap } from "gsap";
import { TransitionRouter } from "next-transition-router";
import TransitionLayer from "./transition";


export default function Providers({ children }: { children: React.ReactNode }) {
  // The router only blocks re-navigation during "leaving" — a click during the
  // enter wipe starts a new leave while the old enter timeline is still alive,
  // and its onComplete would fire a stray stage change mid-wipe. Track it so
  // leave() can kill it first.
  const enterTlRef = useRef<gsap.core.Timeline | null>(null);
  // Covered pause between the page swap and the reveal. It absorbs the
  // ScrollTrigger refresh that runs the frame after the new page mounts.
  const enterHold = 0.1;
  const wipeDir = 0.7;
  const staggerOffset = 0.54;
  const ringColor = "#23223D";
  // Measured at call time — a hook-based size is null on the first render,
  // which made transitions invisible if triggered right after load.
  const getDiagonal = () =>
    Math.sqrt(window.innerWidth ** 2 + window.innerHeight ** 2);

  // v2 <-> v2 navigations get their own transition (v1 keeps the circles).
  // A page-coloured panel wipes the screen empty, right to left going into a
  // sub-page (/words, ...) and left to right coming back to "/". Under that
  // cover the page swaps, then the panel drops and the new page's content
  // fades in out of a blur. Only #smooth-content blurs: it's one composited
  // layer (will-change), so the blur is applied on the GPU rather than
  // repainting the page every frame. Reduced motion: the panel and content
  // just fade.
  // `to` is the link's href, so it may carry a ?query or #hash.
  const path = (href?: string) => href?.split(/[?#]/)[0] || "/";
  const isV2 = (p?: string) => !!p && !path(p).startsWith("/v1");
  const v2Nav = (from?: string, to?: string) => isV2(from) && isV2(to);
  // enter() isn't told the route, so leave() records which kind this was.
  const v2NavRef = useRef(false);
  const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const v2Leave = (next: () => void, to?: string) => {
    const intoSubpage = path(to) !== "/";
    const wipe = "#transitionWipe";
    const tl = gsap.timeline();
    // Baseline first: an interrupted enter can leave the content blurred.
    tl.set("#smooth-content", { clearProps: "opacity,filter,willChange" });
    if (reduced()) {
      tl.set(wipe, { visibility: "visible", opacity: 0, xPercent: 0 })
        .to(wipe, { opacity: 1, duration: 0.3, ease: "power1.out" });
    } else {
      tl.set(wipe, {
        visibility: "visible",
        opacity: 1,
        xPercent: intoSubpage ? 100 : -100,
        // A soft shadow on the leading edge so the wipe reads as a sheet.
        boxShadow: `${intoSubpage ? -16 : 16}px 0 32px rgba(27,25,23,0.08)`,
      }).to(wipe, { xPercent: 0, duration: 0.6, ease: "power3.inOut" });
    }
    // Swap a frame after the cover is complete (as with the circles).
    tl.call(() => {
      requestAnimationFrame(() => startTransition(next));
    });
  };
  const v2Enter = (next: () => void) => {
    const tl = gsap.timeline({
      onComplete: () => {
        enterTlRef.current = null;
        next();
      },
    });
    enterTlRef.current = tl;
    const blur = !reduced();
    tl
      // Content hidden before the panel goes, so the screen stays empty.
      .set("#smooth-content", {
        opacity: 0,
        willChange: blur ? "opacity, filter" : "opacity",
        ...(blur ? { filter: "blur(10px)" } : {}),
        delay: enterHold,
      })
      .set("#transitionWipe", { visibility: "hidden", boxShadow: "none" })
      .to("#smooth-content", {
        opacity: 1,
        ...(blur ? { filter: "blur(0px)" } : {}),
        duration: blur ? 0.6 : 0.3,
        ease: "power2.out",
      })
      .set("#smooth-content", { clearProps: "opacity,filter,willChange" });
    return () => tl.kill();
  };
  return (
    <TransitionRouter
      auto={true}

      leave={(next, from, to) => {
        enterTlRef.current?.kill();
        enterTlRef.current = null;
        v2NavRef.current = v2Nav(from, to);
        if (v2NavRef.current) return v2Leave(next, to);
        const diagonal = getDiagonal();
        const tl = gsap.timeline({});
        tl
          // A killed enter animation can leave the overlay mid-state;
          // snap everything back to its baseline before wiping.
          // The overlay rests as 1px dots, hidden so they don't show on a
          // light page.
          .set(["#transitionCircle1", "#transitionCircle2", "#transitionRing"], { visibility: "visible" })
          .set(["#transitionCircle1", "#transitionCircle2"], { width: "1px", height: "1px" })
          .set("#transitionRing", { width: "1px", height: "1px", outlineWidth: "0px", background: ringColor })
          .to("#transitionCircle1", { width: diagonal, height: diagonal, duration: wipeDir })
          .to("#transitionCircle2", { width: diagonal, height: diagonal, duration: wipeDir }, `-=${staggerOffset}`)
          .fromTo("#transitionRing",
            { outlineWidth: "0px" },
            { outlineWidth: `${diagonal / 2.0}px`, duration: wipeDir }, `-=${staggerOffset}`
          )
          .set("#transitionRing", { background: "none" })
          // Swap only once the ring fully covers the screen: mounting the new
          // page and recalibrating ScrollTrigger costs a long frame or two,
          // which stutters the wipe if it is still moving but is invisible
          // behind a static cover.
          .call(() => {
            requestAnimationFrame(() => startTransition(next));
          });
        // No cleanup here: the router runs it right after next() fires.
        // Stray state from interruptions is handled by the baseline .set
        // calls at the top of this timeline instead.
      }}
      enter={(next) => {
        if (v2NavRef.current) return v2Enter(next);
        const diagonal = getDiagonal();
        const tl = gsap.timeline({
          onComplete: () => {
            enterTlRef.current = null;
            next();
          },
        });
        enterTlRef.current = tl;
        tl
          .set("#transitionCircle1", {
            width: 0, height: 0, delay: enterHold
          })
          .set("#transitionCircle2", { width: 0, height: 0 })
          .to("#transitionRing", { width: diagonal, height: diagonal, duration: 0.7 })
          .to("#transitionRing", { outlineWidth: "0px", duration: 0.7 }, "-=0.35")
          .set("#transitionRing", { width: "1px", height: "1px", background: ringColor })
          .set(["#transitionCircle1", "#transitionCircle2", "#transitionRing"], { visibility: "hidden" });
        return () => tl.kill();
      }}
    >
      <main>{children}</main>
      <TransitionLayer />
    </TransitionRouter>
  );
}
