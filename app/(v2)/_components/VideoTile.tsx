"use client";

import { useEffect, useRef } from "react";

// A muted, looping clip.
// - Loading: nothing is fetched until it's within ~400px of the screen
//   (preload="none" until then), so on a slow network the videos don't
//   compete with the text and images people see first. Even then it's only
//   the metadata and a first frame (preload="metadata", not "auto"): on a
//   phone the work clips are inside that margin at load, and "auto" pulled
//   all four in full (~6 MB) before any scroll. play() fetches the rest.
//   The margin is given twice. rootMargin grows the viewport, which is all
//   a phone needs (native scroll). On desktop the page sits inside
//   ScrollSmoother's #smooth-wrapper (position: fixed; overflow: hidden),
//   which clips the tile before the viewport is ever consulted, so
//   rootMargin alone only fired once the tile was on screen; scrollMargin
//   grows that clip too. Browsers without scrollMargin (before Chrome 120,
//   Firefox 141, Safari 26) ignore it and behave as before.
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

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce && controls) video.controls = true;

    // scrollMargin isn't in TypeScript's DOM types yet.
    const nearOptions: IntersectionObserverInit & { scrollMargin?: string } = {
      rootMargin: "400px 0px",
      scrollMargin: "400px 0px",
    };
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        video.preload = "metadata";
        near.disconnect();
      },
      nearOptions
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
      className="aspect-video w-full rounded-xl bg-fg/5 object-cover"
    />
  );
}
