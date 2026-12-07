"use client";

import { useLayoutEffect, useRef, useState } from "react";

// Caps its text at `lines` lines. The cap is plain CSS (max-height in `lh`),
// so it's in the server HTML and nothing jumps on load; after hydration, only
// text that actually overflows gets the fade and a "more" button, which opens
// it to full height (350ms ease-out, instant with reduced motion). One way:
// collapsing again would yank the page up under the reader.
export default function Clamp({
  lines = 10,
  className = "",
  children,
}: {
  lines?: number;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"fits" | "clamped" | "open">("fits");

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && el.scrollHeight > el.clientHeight + 1) setState("clamped");
  }, []);

  const open = () => {
    const el = ref.current;
    if (!el) return;
    // Animate to the measured height, then let it size itself (so a later
    // resize/reflow isn't capped).
    el.style.maxHeight = `${el.scrollHeight}px`;
    const done = () => {
      el.style.maxHeight = "none";
      el.removeEventListener("transitionend", done);
    };
    el.addEventListener("transitionend", done);
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) done();
    setState("open");
  };

  return (
    <>
      <div
        ref={ref}
        style={{ maxHeight: state === "open" ? undefined : `${lines}lh` }}
        className={`overflow-hidden transition-[max-height] duration-[350ms] ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${
          state === "clamped" ? "[mask-image:linear-gradient(to_bottom,black_60%,transparent)]" : ""
        } ${className}`}
      >
        {children}
      </div>
      {state === "clamped" ? (
        <button
          type="button"
          onClick={open}
          className="mt-2 text-sm text-fg/50 underline decoration-fg/30 underline-offset-4 transition-colors hover:text-fg hover:decoration-fg"
        >
          more
        </button>
      ) : null}
    </>
  );
}
