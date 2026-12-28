"use client";

import { useEffect, useState, type ComponentType } from "react";

// Loads the particle filter (the cursor dot and its cloud) only where it
// runs: a mouse that can hover. Touch devices never download its code.
// Renders nothing on the server and on the first client render, then decides
// once, on mount, with the same test the filter and v2.css use.
//
// A plain import() started at mount, so the code downloads during the
// filter's own start delay, which still counts from this mount (`since`):
// the dot appears when it did before.
//
// If the code fails to load there is no dot, so the real cursor (hidden by
// v2.css) is given back: data-cursor-fallback on <html>.
export default function ParticleFilterLazy() {
  const [loaded, setLoaded] = useState<{ Filter: ComponentType<{ since: number }>; since: number } | null>(null);

  useEffect(() => {
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const since = performance.now();
    let unmounted = false;
    import("./ParticleFilter").then(
      (m) => {
        if (unmounted) return;
        document.documentElement.removeAttribute("data-cursor-fallback");
        setLoaded({ Filter: m.default, since });
      },
      () => document.documentElement.setAttribute("data-cursor-fallback", "")
    );
    return () => {
      unmounted = true;
    };
  }, []);

  if (!loaded) return null;
  const { Filter, since } = loaded;
  return <Filter since={since} />;
}
