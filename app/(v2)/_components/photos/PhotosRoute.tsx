"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTransitionRouter } from "next-transition-router";
import PhotoGrid from "./PhotoGrid";
import { photoIndex, startFor } from "./store";

// The grid as a route (/photos?p=<photo>). The photo is read here, in the
// browser, so the route itself is static and the carousel can prefetch it:
// a click opens the grid without waiting on the server.
// - modal: opened from the home page's carousel (an intercepted route, the
//   page stays underneath). Closing goes back, to the page as it was.
// - page: /photos loaded directly. Closing goes home with the page wipe.
// The grid measures the window, so it only renders in the browser (after
// mount); the server sends an empty page that the grid then covers.
export default function PhotosRoute({ modal }: { modal: boolean }) {
  const name = useSearchParams().get("p") ?? undefined;
  const router = useRouter();
  const transition = useTransitionRouter();
  const [start] = useState(() => startFor(photoIndex(name)));
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return <PhotoGrid start={start} onClose={() => (modal ? router.back() : transition.push("/"))} />;
}
