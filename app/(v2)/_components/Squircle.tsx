// Squircle (smooth, iOS-style) corners, from lisse (corne.rs): it clips the
// element to a smoothed-corner path with clip-path, kept in sync with its
// size by a ResizeObserver. Until that lands (server render, before
// hydration) it's a plain border-radius of the same size.
// A clip-path also clips the element's own border and box-shadow, so:
//   - `border`: a 1px fg/10 border, drawn by lisse as an SVG stroke on the
//     squircle beside the element (in its parent). It's stroked in
//     currentColor, which v2.css sets to the theme's fg, so it follows the
//     theme toggle;
//   - shadows go on the parent as a CSS drop-shadow filter, which follows
//     the clipped shape.
// Renders the element itself, no wrapper, so it's safe inside a <p>.
"use client";

import { createElement, useRef } from "react";
import { useSmoothCorners } from "@lisse/react";

export const SMOOTHING = 0.6; // Figma's (and corne.rs's) default

const BORDER = { width: 1, color: "currentColor", opacity: 0.1 };

export default function Squircle({
  as = "span",
  radius,
  border = false,
  className,
  style,
  children,
}: {
  as?: "span" | "div";
  radius: number;
  border?: boolean;
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const fallback = `${radius}px`;
  useSmoothCorners(
    ref,
    { radius, smoothing: SMOOTHING },
    { autoEffects: false, effects: border ? { innerBorder: BORDER } : undefined, fallbackBorderRadius: fallback },
  );
  return createElement(as, { ref, className, style: { borderRadius: fallback, ...style } }, children);
}
