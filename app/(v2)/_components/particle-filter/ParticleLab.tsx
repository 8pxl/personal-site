"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import ParticleFilter from "./ParticleFilter";
import { RENDERERS } from "./renderers";
import "./picker.css";

// Prototype harness: the particle filter plus a picker to flip between ways
// of drawing it. Keys 1-N or left/right; the choice persists in ?v=N.
export default function ParticleLab() {
  const [current, setCurrent] = useState(0);
  const navRef = useRef<HTMLElement>(null);
  const highlightRef = useRef<HTMLSpanElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useLayoutEffect(() => {
    const v = parseInt(new URLSearchParams(location.search).get("v") ?? "", 10);
    if (v >= 1 && v <= RENDERERS.length) setCurrent(v - 1);
    // Enable the slide only after first paint, so load doesn't animate.
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => navRef.current?.setAttribute("data-ready", ""))
    );
    return () => cancelAnimationFrame(id);
  }, []);

  useLayoutEffect(() => {
    const move = () => {
      const el = itemRefs.current[current];
      const hl = highlightRef.current;
      if (!el || !hl) return;
      hl.style.width = `${el.offsetWidth}px`;
      hl.style.transform = `translateX(${el.offsetLeft}px)`;
    };
    move();
    const url = new URL(location.href);
    url.searchParams.set("v", String(current + 1));
    history.replaceState(history.state, "", url);
    window.addEventListener("resize", move);
    return () => window.removeEventListener("resize", move);
  }, [current]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const n = RENDERERS.length;
      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= n) setCurrent(num - 1);
      else if (e.key === "ArrowRight") setCurrent((c) => (c + 1) % n);
      else if (e.key === "ArrowLeft") setCurrent((c) => (c - 1 + n) % n);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <ParticleFilter renderer={RENDERERS[current]} />
      <nav ref={navRef} className="proto-picker" aria-label="Prototype variants">
        <span ref={highlightRef} className="proto-picker-highlight" aria-hidden="true" />
        {RENDERERS.map((r, i) => (
          <button
            key={r.name}
            ref={(el) => { itemRefs.current[i] = el; }}
            className="proto-picker-item"
            data-active={i === current ? "" : undefined}
            aria-current={i === current ? "true" : undefined}
            onClick={() => setCurrent(i)}
          >
            {r.name}
          </button>
        ))}
      </nav>
    </>
  );
}
