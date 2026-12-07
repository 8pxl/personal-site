// A word with a short note that pops on hover or keyboard focus. Same
// behaviour as WhatIsThis's tooltip (150ms open delay so passing over doesn't
// flash it, scales from 97% out of its top-left corner with a strong ease-out,
// closes without the delay; fade only with reduced motion), sized for a line.
// It's a data-cloud-cover, so the particle cloud is erased over it while open.
export default function HoverNote({
  id,
  note,
  children,
}: {
  id: string;
  note: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <span className="group relative inline-block">
      <button
        type="button"
        aria-describedby={id}
        className="cursor-help underline decoration-fg/40 decoration-dotted underline-offset-4 outline-none focus-visible:decoration-fg"
      >
        {children}
      </button>
      <span
        id={id}
        role="tooltip"
        data-cloud-cover=""
        className="v2-card pointer-events-none invisible absolute top-full left-0 z-30 mt-3 origin-top-left scale-[0.97] rounded-xl border border-fg/10 bg-surface px-3 py-2 text-sm whitespace-nowrap text-fg/70 opacity-0 shadow-[0_12px_32px_rgba(27,25,23,0.16)] transition-[opacity,scale,visibility] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-focus-within:visible group-focus-within:scale-100 group-focus-within:opacity-100 group-hover:visible group-hover:scale-100 group-hover:opacity-100 group-hover:delay-150 motion-reduce:scale-100"
      >
        {note}
      </span>
    </span>
  );
}
