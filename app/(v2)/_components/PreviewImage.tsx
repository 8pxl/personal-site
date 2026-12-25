// The photo in a hover card (HoverNote, PreviewLink, the bouncing words).
// The cards are hidden with `visibility`, which still counts as on screen for
// a lazy image, so every one of them was fetched as the page loaded. With a
// mouse that's wanted (the first hover shows a finished card); on a phone
// most of them can never be seen, and they load alongside the first photo.
// So each card says when it wants its photo (`show`), and until then an
// empty box of the same shape holds its place: the card never changes size.
// Decided after hydration, not in the server's HTML: an image that's in the
// HTML starts loading before a script could take it back out.
"use client";

import Image from "next/image";
import { useSyncExternalStore } from "react";

const HOVER = "(hover: hover) and (pointer: fine)";
const never = () => false;

let mq: MediaQueryList | undefined;
const hover = () => (mq ??= window.matchMedia(HOVER));
const onHoverChange = (changed: () => void) => {
  hover().addEventListener("change", changed);
  return () => hover().removeEventListener("change", changed);
};
const canHover = () => hover().matches;

// A mouse that can hover. False on the server and while hydrating, then the
// real answer straight away (and again if it changes: a trackpad paired with
// a tablet).
export function useCanHover() {
  return useSyncExternalStore(onHoverChange, canHover, never);
}

// Once the page has loaded and the browser has a spare moment: what the page
// shows first has its bytes by then.
let settled = false;
let waiting = false;
const listeners = new Set<() => void>();
const isSettled = () => settled;
const onSettled = (changed: () => void) => {
  listeners.add(changed);
  if (!waiting && !settled) {
    waiting = true;
    const done = () => {
      settled = true;
      listeners.forEach((l) => l());
    };
    // Safari has no requestIdleCallback.
    const idle = () =>
      "requestIdleCallback" in window ? requestIdleCallback(done, { timeout: 2000 }) : setTimeout(done, 200);
    if (document.readyState === "complete") idle();
    else window.addEventListener("load", idle, { once: true });
  }
  return () => listeners.delete(changed);
};

export function usePageSettled() {
  return useSyncExternalStore(onSettled, isSettled, never);
}

export default function PreviewImage({
  show,
  src,
  width,
  height,
  sizes,
}: {
  show: boolean;
  src: string;
  width: number;
  height: number;
  sizes: string;
}) {
  if (!show) return <span className="block" style={{ aspectRatio: `${width} / ${height}` }} />;
  return (
    <Image
      src={src}
      alt=""
      width={width}
      height={height}
      sizes={sizes}
      loading="lazy"
      fetchPriority="low"
      className="block h-auto w-full"
    />
  );
}
