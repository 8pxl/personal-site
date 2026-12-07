"use client";

import { useEffect, useRef } from "react";

// A muted, looping clip that only plays while on screen, so several on a page
// aren't all decoding at once. With reduced motion it doesn't autoplay and
// shows controls instead.
export default function VideoTile({ src, label }: { src: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      video.controls = true;
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) video.play().catch(() => {});
        else video.pause();
      },
      { threshold: 0.25 }
    );
    io.observe(video);
    return () => io.disconnect();
  }, []);

  return (
    <video
      ref={ref}
      src={src}
      aria-label={label}
      muted
      loop
      playsInline
      preload="metadata"
      className="aspect-video w-full rounded-xl bg-fg/5 object-cover"
    />
  );
}
