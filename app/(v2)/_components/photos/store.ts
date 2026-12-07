import type { GridStart } from "./PhotoGrid";
import { photos } from "./shared";

// Hand-off from the carousel to the /photos route: the clicked frame's rect
// can't go in the URL, so the carousel leaves it here right before it
// navigates. It's only used if it's for the photo the URL asks for and
// fresh, so a later visit (back/forward, a reload) opens without it.
let pending: (GridStart & { at: number }) | null = null;

export function setPendingStart(start: GridStart) {
  pending = { ...start, at: performance.now() };
}

export function startFor(index: number): GridStart {
  if (pending && pending.index === index && performance.now() - pending.at < 2000) return pending;
  return { index, rect: null, shift: 0, keyboard: false };
}

// URL ?p=<name> <-> photo index.
export const photoName = (i: number) => photos[i].alt;
export const photoIndex = (name: string | undefined) => Math.max(0, photos.findIndex((p) => p.alt === name));
