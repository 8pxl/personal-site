"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "../work/picker.css";
import "./chrome.css";

// Prototype harness: stainless / chrome themes for the whole page, switched
// by data-chrome on the .v2 root. Picker at the top (the work picker is at
// the bottom); keys 1-5 or left/right; persists in ?chrome=N.
const THEMES = [
  { name: "Current", value: "" },
  { name: "Accents", value: "accents" },
  { name: "Brushed", value: "brushed" },
  { name: "Mirror", value: "mirror" },
  { name: "Machined", value: "machined" },
];

export default function ChromeLab() {
  const [current, setCurrent] = useState(0);
  const [mounted, setMounted] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const highlightRef = useRef<HTMLSpanElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useLayoutEffect(() => {
    const n = parseInt(new URLSearchParams(location.search).get("chrome") ?? "", 10);
    if (n >= 1 && n <= THEMES.length) setCurrent(n - 1);
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => navRef.current?.setAttribute("data-ready", ""))
    );
    return () => cancelAnimationFrame(id);
  }, [mounted]);

  // Apply the theme, move the highlight, persist.
  useLayoutEffect(() => {
    if (!mounted) return;
    const root = document.querySelector<HTMLElement>(".v2");
    const value = THEMES[current].value;
    if (root) {
      if (value) root.dataset.chrome = value;
      else delete root.dataset.chrome;
    }
    // The particle filter re-reads its colours.
    window.dispatchEvent(new Event("v2-theme"));
    const move = () => {
      const el = itemRefs.current[current];
      const hl = highlightRef.current;
      if (!el || !hl) return;
      hl.style.width = `${el.offsetWidth}px`;
      hl.style.transform = `translateX(${el.offsetLeft}px)`;
    };
    move();
    const url = new URL(location.href);
    url.searchParams.set("chrome", String(current + 1));
    history.replaceState(history.state, "", url);
    window.addEventListener("resize", move);
    return () => window.removeEventListener("resize", move);
  }, [current, mounted]);

  // Mirror: the reflection follows the cursor's height (--tilt, 0-1),
  // written at most once a frame.
  useEffect(() => {
    if (THEMES[current].value !== "mirror") return;
    const root = document.querySelector<HTMLElement>(".v2");
    if (!root) return;
    let raf = 0, y = 0.5;
    const onMove = (e: PointerEvent) => {
      y = e.clientY / window.innerHeight;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        root.style.setProperty("--tilt", y.toFixed(3));
      });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
      root.style.removeProperty("--tilt");
    };
  }, [current]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const n = THEMES.length;
      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= n) setCurrent(num - 1);
      else if (e.key === "ArrowRight") setCurrent((c) => (c + 1) % n);
      else if (e.key === "ArrowLeft") setCurrent((c) => (c - 1 + n) % n);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  if (!mounted) return null;
  return createPortal(
    <nav ref={navRef} className="proto-picker" data-position="top" aria-label="Chrome themes">
      <span ref={highlightRef} className="proto-picker-highlight" aria-hidden="true" />
      {THEMES.map((t, i) => (
        <button
          key={t.name}
          ref={(el) => { itemRefs.current[i] = el; }}
          className="proto-picker-item"
          data-active={i === current ? "" : undefined}
          aria-current={i === current ? "true" : undefined}
          onClick={() => setCurrent(i)}
        >
          {t.name}
        </button>
      ))}
    </nav>,
    document.body
  );
}
