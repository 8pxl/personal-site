// "where is my cursor?" with a tooltip explaining the particle filter.
// The page only shows it where the filter runs (a mouse that can hover). The
// tooltip opens
// on hover or keyboard focus after 150ms (so passing over doesn't flash it),
// scaling from 97% out of its top-left corner (where the trigger is) with a
// strong ease-out; it closes without the delay. Reduced motion: fade only.
// It's a data-cloud-cover, so the cloud is erased over it while it's open.
export default function WhatIsThis() {
  return (
    <span className="group relative inline-block">
      <button
        type="button"
        aria-describedby="what-is-this"
        className="cursor-help underline decoration-fg/40 decoration-dotted underline-offset-4 outline-none focus-visible:decoration-fg"
      >
        where is my cursor?
      </button>
      <span
        id="what-is-this"
        role="tooltip"
        data-cloud-cover=""
        className="pointer-events-none invisible absolute top-full left-0 z-30 mt-3 w-80 origin-top-left scale-[0.97] rounded-2xl border border-fg/10 bg-surface p-2 text-left opacity-0 shadow-[0_12px_32px_rgba(27,25,23,0.16)] transition-[opacity,scale,visibility] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-focus-within:visible group-focus-within:scale-100 group-focus-within:opacity-100 group-hover:visible group-hover:scale-100 group-hover:opacity-100 group-hover:delay-150 motion-reduce:scale-100"
      >
        <span className="block px-2 pt-2 text-[15px] font-medium">mysterious cursor effect</span>
        <span className="block px-2 pt-1.5 pb-2 text-sm leading-relaxed text-fg/60">
          robots don&apos;t get to know exactly where they are, so neither does your cursor! its position is
          estimated using monte carlo localization.
          <span className="mt-2 block">(your mouse position is never directly read)</span>
          <span className="mt-2 block">
            each particle represents a guess at the possible location of the mouse (starting with a uniform
            distribution), watch the guesses converge as you move the mouse around.
          </span>
          <span className="mt-2 block">click to re-scatter the particles</span>
          <span className="mt-2 block">
            (if the estimate drifts away from where your cursor actually is, re-scattering helps it re-localize)
          </span>
        </span>
      </span>
    </span>
  );
}
