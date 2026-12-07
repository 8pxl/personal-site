"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./picker.css";
import Work from "../Work";
import Tiers from "./Tiers";
import Pages from "./Pages";

// Prototype harness for the "things" section with more than four things.
// Picker at the bottom; keys 1-3 or left/right; persists in ?things=N.
// Switching re-mounts the variant.
const VARIANTS = [
  { name: "Current", C: Work },
  { name: "Tiers", C: Tiers },
  { name: "Pages", C: Pages },
];

export default function WorkLab() {
  const [current, setCurrent] = useState(0);
  const [mounted, setMounted] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const highlightRef = useRef<HTMLSpanElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useLayoutEffect(() => {
    const n = parseInt(new URLSearchParams(location.search).get("things") ?? "", 10);
    if (n >= 1 && n <= VARIANTS.length) setCurrent(n - 1);
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => navRef.current?.setAttribute("data-ready", ""))
    );
    return () => cancelAnimationFrame(id);
  }, [mounted]);

  // Move the highlight, persist.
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
    url.searchParams.set("things", String(current + 1));
    history.replaceState(history.state, "", url);
    window.addEventListener("resize", move);
    return () => window.removeEventListener("resize", move);
  }, [current, mounted]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // The photo grid uses the arrows to pan while it's open.
      if (document.querySelector(".v2-pan")) return;
      const n = VARIANTS.length;
      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= n) setCurrent(num - 1);
      else if (e.key === "ArrowRight") setCurrent((c) => (c + 1) % n);
      else if (e.key === "ArrowLeft") setCurrent((c) => (c - 1 + n) % n);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const { C } = VARIANTS[current];
  return (
    <>
      <C key={current} />
      {mounted &&
        createPortal(
          <nav ref={navRef} className="proto-picker" aria-label="Things layouts">
            <span ref={highlightRef} className="proto-picker-highlight" aria-hidden="true" />
            {VARIANTS.map((v, i) => (
              <button
                key={v.name}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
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
        )}
    </>
  );
}
