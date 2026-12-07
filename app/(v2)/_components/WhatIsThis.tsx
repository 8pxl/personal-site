import { AwesomeKnobs, AwesomeSwitch } from "./AwesomeMode";

// "where is my cursor?" with a card explaining the particle filter, then the
// awesome mode switch beside it; awesome mode's knobs unfold at the card's
// foot (AwesomeMode.tsx).
// The page only shows it where the filter runs (a mouse that can hover). The
// card opens on hover or keyboard focus after 150ms (so passing over doesn't
// flash it), scaling from 97% out of its top-left corner (where the trigger
// is) with a strong ease-out; it closes without the delay. Reduced motion:
// fade only.
// It can hold controls, so it takes the pointer while open (and only then),
// with an invisible bridge over the gap under the trigger so moving down
// into it doesn't close it. While awesome mode is on it stays open (v2.css),
// holding the sliders.
// It's a data-cloud-cover, so the cloud fades over it (like behind text) while it's open.
export default function WhatIsThis() {
  return (
    <>
      <span className="group relative inline-block">
        <button
          type="button"
          aria-describedby="what-is-this"
          className="cursor-help underline decoration-fg/40 decoration-dotted underline-offset-4 outline-none focus-visible:decoration-fg"
        >
          where is my cursor?
        </button>
        <span
          data-cloud-cover=""
          data-awesome-card=""
          className="pointer-events-none invisible absolute top-full left-0 z-30 mt-3 w-80 origin-top-left scale-[0.97] rounded-2xl border border-fg/10 bg-surface p-2 text-left opacity-0 shadow-[0_12px_32px_rgba(27,25,23,0.16)] transition-[opacity,scale,visibility] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] before:absolute before:inset-x-0 before:-top-3 before:h-3 before:content-[''] group-focus-within:pointer-events-auto group-focus-within:visible group-focus-within:scale-100 group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:visible group-hover:scale-100 group-hover:opacity-100 group-hover:delay-150 motion-reduce:scale-100"
        >
          <span id="what-is-this" data-awesome-about="" className="block">
            <span className="block px-2 pt-2 text-[15px] font-medium">
              mysterious cursor effect
            </span>
            <span className="block px-2 pt-1.5 pb-2 text-sm leading-relaxed text-fg/60">
              robots don&apos;t get to know exactly where they are, so neither
              does your cursor! its position is estimated using monte carlo
              localization.
              <span className="mt-2 block">
                each particle represents a guess at the possible location of the
                mouse, watch the guesses converge as you move the mouse around.
              </span>
              <span className="mt-2 block">
                click to re-scatter the particles (helps if the estimate drifts
                away from your cursor)
              </span>
            </span>
          </span>
          <AwesomeKnobs />
        </span>
      </span>
      <span aria-hidden className="mx-3 text-fg/25">
        ·
      </span>
      <AwesomeSwitch />
    </>
  );
}
