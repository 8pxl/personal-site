"use client";

import { useEffect, useRef, useState } from "react";
import { FiMoon, FiSun } from "react-icons/fi";
import { circleWipe } from "./circleWipe";
import { THEME_BG } from "./colors";

// Light/dark toggle. The theme is data-theme="dark" on <html> (colour tokens
// in v2.css), remembered in localStorage and applied before first paint by
// the layout's boot script, so a dark page never flashes light.
// Switching runs the site's circle wipe out of the button: the screen closes
// in the wipe's colours, the theme swaps underneath, and it opens back up.
// Reduced motion: switches straight away.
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

  const onClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (busy.current) return;
    const next = document.documentElement.dataset.theme !== "dark";
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return apply(next);
    busy.current = true;
    const r = e.currentTarget.getBoundingClientRect();
    circleWipe(r.left + r.width / 2, r.top + r.height / 2, () => apply(next), () => {
      busy.current = false;
    });
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={dark ? "switch to light mode" : "switch to dark mode"}
      aria-pressed={dark}
      // Same hit area trick as the social icons: padded, with the padding
      // cancelled by negative margins.
      className="-mx-2 -my-3 inline-flex px-2 py-3 text-lg text-fg outline-none transition-opacity duration-200 ease-[ease] [touch-action:manipulation] hover:opacity-60 focus-visible:opacity-60"
    >
      <FiMoon aria-hidden className="theme-icon-light" />
      <FiSun aria-hidden className="theme-icon-dark" />
    </button>
  );
}
