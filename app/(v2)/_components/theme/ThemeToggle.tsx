"use client";

import { useEffect, useRef, useState } from "react";
import { FiMoon, FiSun } from "react-icons/fi";
import { THEME_BG } from "./colors";

// Light/dark toggle. The theme is data-theme="dark" on <html> (colour tokens
// in v2.css), remembered in localStorage and applied before first paint by
// the layout's boot script, so a dark page never flashes light.
// Switching is a circle wipe from the centre of the screen, the same
// mechanism as the page wipe: the browser snapshots the page, the theme
// swaps underneath, and the page in its new colours is revealed over the
// snapshot by a growing circle (data-wipe="circle", CSS in globals.css).
// Without view transitions, or with reduced motion, it switches straight
// away.
// Both icons are rendered and CSS shows the right one ([data-theme] in
// v2.css), so the icon is right from the first paint, before hydration.
export default function ThemeToggle() {
  const [dark, setDark] = useState(false);
  const busy = useRef(false);

  useEffect(() => setDark(document.documentElement.dataset.theme === "dark"), []);

  const apply = (next: boolean) => {
    const root = document.documentElement;
    if (next) root.dataset.theme = "dark";
    else delete root.dataset.theme;
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {}
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next ? THEME_BG.dark : THEME_BG.light);
    // The particle filter re-reads its colours.
    window.dispatchEvent(new Event("v2-theme"));
    setDark(next);
  };

  const onClick = () => {
    if (busy.current) return;
    const root = document.documentElement;
    const next = root.dataset.theme !== "dark";
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !("startViewTransition" in document)) return apply(next);
    busy.current = true;
    root.dataset.wipe = "circle";
    const vt = document.startViewTransition(() => apply(next));
    vt.finished.finally(() => {
      delete root.dataset.wipe;
      busy.current = false;
    });
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={dark ? "switch to light mode" : "switch to dark mode"}
      aria-pressed={dark}
      className="grid size-10 place-items-center text-[17px] text-fg/45 outline-none transition-colors duration-200 ease-[ease] [touch-action:manipulation] hover:text-fg focus-visible:text-fg"
    >
      <FiMoon aria-hidden className="theme-icon-light" />
      <FiSun aria-hidden className="theme-icon-dark" />
    </button>
  );
}
