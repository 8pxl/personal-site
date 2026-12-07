"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { VARIANTS } from "./variants";
import "./picker.css";

// Prototype harness: the work list with a picker to flip between caption
// layouts by clicking (the chrome picker owns the number keys); ?w=N.
export default function WorkLab() {
  const [current, setCurrent] = useState(0);
  const [mounted, setMounted] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const highlightRef = useRef<HTMLSpanElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useLayoutEffect(() => {
    const w = parseInt(new URLSearchParams(location.search).get("w") ?? "", 10);
    if (w >= 1 && w <= VARIANTS.length) setCurrent(w - 1);
    setMounted(true);
  }, []);

  // Enable the highlight's slide only after first paint, so load doesn't animate.
  useEffect(() => {
    if (!mounted) return;
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => navRef.current?.setAttribute("data-ready", ""))
    );
    return () => cancelAnimationFrame(id);
  }, [mounted]);

  useLayoutEffect(() => {
    if (!mounted) return;
    const move = () => {
      const el = itemRefs.current[current];
      const hl = highlightRef.current;
      if (!el || !hl) return;
      hl.style.width = `${el.offsetWidth}px`;
      hl.style.transform = `translateX(${el.offsetLeft}px)`;
    };
    move();
    const url = new URL(location.href);
    url.searchParams.set("w", String(current + 1));
    history.replaceState(history.state, "", url);
    window.addEventListener("resize", move);
    return () => window.removeEventListener("resize", move);
  }, [current, mounted]);


  const { Component } = VARIANTS[current];
  return (
    <>
      {/* Keyed so a switch remounts the layout (and its videos). */}
      <Component key={current} />
      {/* Portaled: the page scrolls inside a transformed container, which
          would make a fixed picker scroll with it. */}
      {mounted
        ? createPortal(
            <nav ref={navRef} className="proto-picker" aria-label="Prototype variants">
              <span ref={highlightRef} className="proto-picker-highlight" aria-hidden="true" />
              {VARIANTS.map((v, i) => (
                <button
                  key={v.name}
                  ref={(el) => { itemRefs.current[i] = el; }}
                  className="proto-picker-item"
                  data-active={i === current ? "" : undefined}
                  aria-current={i === current ? "true" : undefined}
                  onClick={() => setCurrent(i)}
                >
                  {v.name}
                </button>
              ))}
            </nav>,
            document.body
          )
        : null}
    </>
  );
}
