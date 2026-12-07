// Runs `play` when the page is revealed: on a first visit, as the bouncing-
// ball intro starts fading away (so entrance animations land on the reveal);
// otherwise (refresh, client navigation, intro already done) straight away.
// Returns a cleanup for effects.
export function whenRevealed(play: () => void): () => void {
  const intro = document.querySelector(".intro");
  const showing =
    !!intro && !document.documentElement.hasAttribute("data-intro-seen") && getComputedStyle(intro).display !== "none";
  if (!showing) {
    play();
    return () => {};
  }
  // With reduced motion the fade starts at 0.2s, possibly before this runs:
  // if it's already under way, play now.
  const fade = intro!.getAnimations().find((a) => (a as CSSAnimation).animationName === "intro-out");
  if (fade && fade.effect?.getComputedTiming().progress != null) {
    play();
    return () => {};
  }
  const onStart = (e: AnimationEvent) => {
    if (e.animationName === "intro-out") play();
  };
  document.addEventListener("animationstart", onStart);
  return () => document.removeEventListener("animationstart", onStart);
}
