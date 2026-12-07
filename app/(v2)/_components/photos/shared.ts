export { photos, type Photo } from "@/content/photos";

// One `sizes` for the carousel and the grid, so both pick the same srcset
// candidate and the grid opens on images the carousel already loaded.
export const PHOTO_SIZES = "(min-width: 640px) 520px, 360px";

// The carousel's frames are this much narrower than their photos (0.25 =
// the photo is 25% wider than the frame). Each photo shows its full height
// and slides sideways across that slack as the frame crosses the screen.
export const PARALLAX = 0.25;

export const mod = (a: number, n: number) => ((a % n) + n) % n;

// Release velocity (px/s) from the pointer samples of the last ~100ms.
export function releaseVelocity(samples: { t: number; x: number; y: number }[]) {
  if (samples.length < 2) return { x: 0, y: 0 };
  const a = samples[0];
  const b = samples[samples.length - 1];
  const dt = (b.t - a.t) / 1000;
  if (dt <= 0) return { x: 0, y: 0 };
  return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
}

export function pushSample(samples: { t: number; x: number; y: number }[], e: PointerEvent) {
  samples.push({ t: e.timeStamp, x: e.clientX, y: e.clientY });
  while (samples.length > 2 && e.timeStamp - samples[0].t > 100) samples.shift();
}
