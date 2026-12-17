"use client"
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ScrollSmoother } from "gsap/ScrollSmoother";
import { useGSAP } from "@gsap/react";
import { useLayoutEffect, useRef, JSX } from "react";
import { usePathname } from "next/navigation";
import { useTransitionState } from "next-transition-router";


interface scrollWrapperProps {
  // Rendered outside the smoothed content: stays put while the page scrolls.
  fixed?: JSX.Element;
  moving: JSX.Element;
  // Routes that open over the page that's already showing (v2's photo grid,
  // an intercepted route): the page underneath doesn't change, so its scroll
  // is left alone going in and coming back out.
  overlays?: string[];
}

// effects() runs a full ScrollTrigger.refresh() on every call unless told not
// to (supported at runtime, missing from the typings). Callers batch it into a
// single refresh of their own.
// Seconds the smoothed scroll takes to catch up with the real one (desktop).
const SMOOTH = 0.85;

const NO_REFRESH ={ refresh: false } as ScrollSmoother.EffectsVars & { refresh: boolean };

// Last scroll position per route, so returning to a page lands where you left
// it. In memory only: a reload starts fresh.
const savedScroll = new Map<string, number>();

// Brings the parallax effects in line with the current DOM: drops effects whose
// elements left with the previous page and adds effects for new [data-speed]
// elements. Elements that persist across routes keep theirs; the caller's
// refresh() recalibrates them.
function syncEffects(smoother: ScrollSmoother) {
  const existing = new Set<Element>();
  smoother.effects().forEach((st) => {
    if (st.trigger?.isConnected) existing.add(st.trigger);
    else st.kill();
  });
  const added = gsap.utils
    .toArray<HTMLElement>("[data-speed]")
    .filter((el) => !existing.has(el));
  if (added.length > 0) {
    smoother.effects(added, NO_REFRESH);
  }
}
export default function ScrollWrapper({ fixed, moving, overlays }: scrollWrapperProps) {
  const pathname = usePathname();
  // Mirrored into a ref so the per-path pass can read the stage at run time
  // without re-running when it changes.
  const { stage } = useTransitionState();
  const stageRef = useRef(stage);
  stageRef.current = stage;
  // The route before this one, and the page an open overlay sits over.
  const lastPath = useRef<string | null>(null);
  const beneath = useRef<string | null>(null);

  // The ScrollSmoother lives for the whole app session. It is NOT recreated on
  // navigation or resize: ScrollTrigger already refreshes itself on resize, and
  // the smooth value is adjusted in place via smoother.smooth() below.
  //
  // Touch-first devices (phones, tablets) get no ScrollSmoother at all, just
  // native scrolling: there it would move the page by transform on every
  // scroll event,
  // which lags behind momentum scrolling and jitters. ScrollTrigger works
  // the same on native scroll, so scroll-scrubbed animations still run.
  useLayoutEffect(() => {
    gsap.registerPlugin(ScrollTrigger, ScrollSmoother);
    // Mobile browsers resize the viewport as the address bar shows and hides;
    // refreshing every trigger on that makes scrubbed animations jump.
    ScrollTrigger.config({ ignoreMobileResize: true });

    ScrollSmoother.get()?.kill();
    const touch = window.matchMedia("(hover: none), (pointer: coarse)").matches;
    const smoother = touch
      ? null
      : ScrollSmoother.create({
          smooth: window.innerWidth < 650 ? 0 : SMOOTH,
          effects: false,
          // No normalizeScroll: it handles every wheel event itself and
          // cancels the browser's own handling, which also killed the
          // two-finger swipe to go back / forward (a sideways wheel
          // gesture). Its job is touch scrolling, and touch devices get no
          // smoother here anyway.
        });

    const mq = window.matchMedia("(max-width: 649px)");
    const applySmooth = () => smoother?.smooth(mq.matches ? 0 : SMOOTH);
    applySmooth();
    mq.addEventListener("change", applySmooth);

    // Recalibrate whenever the content's real size changes. Page content can
    // land AFTER the per-route pass runs (Next streams it into the loading.tsx
    // Suspense boundary), and images/fonts settle later still — without this,
    // parallax effects calibrate against a zero-height page and stay dead.
    // Every navigation also resizes the content, but the per-route pass below
    // has usually refreshed against that size already; skip when nothing
    // changed since the last refresh so the work isn't repeated mid-wipe.
    const content = document.getElementById("smooth-content");
    let refreshedHeight = -1;
    const onRefresh = () => {
      refreshedHeight = content?.offsetHeight ?? -1;
    };
    ScrollTrigger.addEventListener("refresh", onRefresh);
    let recalTimer = 0;
    const recalibrate = () => {
      window.clearTimeout(recalTimer);
      recalTimer = window.setTimeout(() => {
        if (content && content.offsetHeight === refreshedHeight) return;
        if (smoother) syncEffects(smoother);
        ScrollTrigger.refresh();
      }, 150);
    };
    const ro = new ResizeObserver(recalibrate);
    if (content) ro.observe(content);

    return () => {
      ro.disconnect();
      ScrollTrigger.removeEventListener("refresh", onRefresh);
      window.clearTimeout(recalTimer);
      mq.removeEventListener("change", applySmooth);
      smoother?.kill();
    };
  }, []);

  // Per-page pass, runs at DOM commit for every navigation (and once on load):
  // reset scroll -> (re)apply data-speed parallax effects -> single refresh ->
  // restore the saved position. Pages build their own scroll triggers in
  // their own effects; children's effects run before this one, so they are
  // in place for the refresh.
  useGSAP(() => {
    gsap.registerPlugin(ScrollTrigger, ScrollSmoother);
    const smoother = ScrollSmoother.get();
    const save = () => savedScroll.set(pathname, smoother ? smoother.scrollTop() : window.scrollY);

    // An overlay opening over a page, or closing back to it: same page
    // underneath, nothing to reset, refresh or restore. (Restoring here put
    // the page under the photo grid wherever it had been the last time the
    // grid was open, and snapped it back on close.) An overlay loaded
    // directly has no page under it and takes the normal pass.
    const from = lastPath.current;
    lastPath.current = pathname;
    const isOverlay = (p: string | null) => !!p && !!overlays?.includes(p);
    if (isOverlay(pathname) && from !== null && from !== pathname) {
      beneath.current = from;
      return;
    }
    const back = isOverlay(from) && beneath.current === pathname;
    beneath.current = null;
    if (back) return save;

    // Deterministic scroll position before anything measures the new page —
    // but only for wipe navigations (stage is "leaving" when this commit runs
    // mid-transition). Initial load, refresh, and browser back/forward all
    // arrive with stage "none" and keep the browser's scroll restoration.
    // (Native scroll when there's no smoother: touch devices.)
    if (stageRef.current !== "none") {
      if (smoother) smoother.scrollTo(0, false);
      else window.scrollTo(0, 0);
    }

    // Hook up parallax effects for the new page's data-speed elements. Deferred
    // a frame: at commit time the fresh DOM can still measure zero
    // scrollHeight, which would calibrate the clamp() ranges (and trigger
    // positions) to nothing. The single refresh recalibrates everything —
    // new and persisting effects alike — against real layout.
    // Restoring has to wait for this refresh: scrollTo() clamps to the scroll
    // height measured by the last one.
    const rafId = window.requestAnimationFrame(() => {
      if (smoother) syncEffects(smoother);
      ScrollTrigger.refresh();
      const saved = savedScroll.get(pathname);
      if (saved) {
        if (smoother) smoother.scrollTo(saved, false);
        else window.scrollTo(0, saved);
      }
    });
    return () => {
      // Runs as the next route commits, before anything resets the scroll.
      save();
      window.cancelAnimationFrame(rafId);
    };
  }, { dependencies: [pathname], revertOnUpdate: true })

  return (
    <div id="smooth-wrapper">
      {fixed}
      <div id="smooth-content">
        {moving}
      </div>
    </div>
  )
}
