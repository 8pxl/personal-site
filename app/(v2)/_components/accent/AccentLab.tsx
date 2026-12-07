"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "../work/picker.css";

// Prototype harness: shades of blue for the accent, set as --color-accent on
// the .v2 root (every text-accent / ring-accent reads it). Picker at the top;
// keys 1-5 or left/right; persists in ?accent=N.
const SHADES = [
  { name: "Current", value: "#502DFF" }, // violet-leaning electric
  { name: "Cobalt", value: "#1F4DFF" }, // true electric blue
  { name: "Klein", value: "#002FA7" }, // deep ultramarine
  { name: "Azure", value: "#0A7CFF" }, // bright, toward sky
  { name: "Ink", value: "#23305E" }, // near-navy, quiet
];

export default function AccentLab() {
  const [current, setCurrent] = useState(0);
  const [mounted, setMounted] = useState(false);
  const navRef = useRef<HTMLElement>(null);
  const highlightRef = useRef<HTMLSpanElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useLayoutEffect(() => {
    const n = parseInt(new URLSearchParams(location.search).get("accent") ?? "", 10);
    if (n >= 1 && n <= SHADES.length) setCurrent(n - 1);
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => navRef.current?.setAttribute("data-ready", ""))
    );
    return () => cancelAnimationFrame(id);
  }, [mounted]);

  // Apply the shade, move the highlight, persist.
  useLayoutEffect(() => {
    if (!mounted) return;
    const root = document.querySelector<HTMLElement>(".v2");
    root?.style.setProperty("--color-accent", SHADES[current].value);
    const move = () => {
      const el = itemRefs.current[current];
      const hl = highlightRef.current;
      if (!el || !hl) return;
      hl.style.width = `${el.offsetWidth}px`;
      hl.style.transform = `translateX(${el.offsetLeft}px)`;
    };
    move();
    const url = new URL(location.href);
    url.searchParams.set("accent", String(current + 1));
    history.replaceState(history.state, "", url);
    window.addEventListener("resize", move);
    return () => {
      window.removeEventListener("resize", move);
      root?.style.removeProperty("--color-accent");
    };
  }, [current, mounted]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const n = SHADES.length;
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
    <nav ref={navRef} className="proto-picker" data-position="top" aria-label="Accent shades">
      <span ref={highlightRef} className="proto-picker-highlight" aria-hidden="true" />
      {SHADES.map((s, i) => (
        <button
          key={s.name}
          ref={(el) => { itemRefs.current[i] = el; }}
          className="proto-picker-item"
          data-active={i === current ? "" : undefined}
          aria-current={i === current ? "true" : undefined}
          onClick={() => setCurrent(i)}
        >
          {s.name}
        </button>
      ))}
    </nav>,
    document.body
  );
}
