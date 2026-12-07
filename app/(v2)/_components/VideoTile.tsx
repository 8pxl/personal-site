"use client";

import { useEffect, useRef } from "react";
import { useSmoothCorners } from "@lisse/react";
import { SMOOTHING } from "./Squircle";

// A muted, looping clip.
// - Loading: nothing is fetched until it's within ~400px of the screen
//   (preload="none" until then), so on a slow network the videos don't
//   compete with the text and images people see first.
// - Playing: only while at least a quarter is on screen, so several on a page
//   aren't all decoding at once.
// With reduced motion it doesn't autoplay and shows controls instead (unless
// `controls={false}`, e.g. when the tile is itself a link).
export default function VideoTile({
  src,
  label,
  controls = true,
}: {
  src: string;
  label: string;
  controls?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  // Squircle corners (see Squircle.tsx).
  useSmoothCorners(ref, { radius: 12, smoothing: SMOOTHING }, { autoEffects: false, fallbackBorderRadius: "12px" });

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce && controls) video.controls = true;

    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        video.preload = reduce ? "metadata" : "auto";
        near.disconnect();
      },
      { rootMargin: "400px 0px" }
    );
    near.observe(video);

    const visible = reduce
      ? null
      : new IntersectionObserver(
          ([entry]) => {
            if (entry.isIntersecting) video.play().catch(() => {});
            else video.pause();
          },
          { threshold: 0.25 }
        );
    visible?.observe(video);

    return () => {
      near.disconnect();
      visible?.disconnect();
    };
  }, [controls]);

  return (
    <video
      ref={ref}
      src={src}
      aria-label={label}
      muted
      loop
      playsInline
      preload="none"
      className="aspect-video w-full bg-fg/5 object-cover"
      // rounded until the squircle clip lands
      style={{ borderRadius: "12px" }}
    />
  );
}
