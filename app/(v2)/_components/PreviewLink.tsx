import Image from "next/image";

type Props = {
  href: string;
  // The site's favicon, shown in a small badge before the label.
  icon: string;
  // A preview of the site, shown in a card on hover / keyboard focus.
  preview: string;
  previewAlt: string;
  children: React.ReactNode;
};

// Inline link with the site's favicon and a hover preview card. The card
// waits 100ms before appearing (so a cursor passing over doesn't flash it)
// and leaves instantly; it grows from 96% out of the link's corner with a
// strong ease-out. Reduced motion: fade only. Tailwind's hover variant only
// applies on devices that can actually hover.
export default function PreviewLink({ href, icon, preview, previewAlt, children }: Props) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="group relative inline-block text-fg decoration-fg/30 underline-offset-4 outline-none hover:underline focus-visible:underline"
    >
      {/* Inline (not a flex row) so the label keeps the paragraph's baseline;
          the badge drops 0.22em below it, centring its 1.15em on the line. */}
      <span className="mr-[0.35em] inline-flex size-[1.15em] items-center justify-center overflow-hidden rounded-[0.3em] border border-fg/10 bg-white align-[-0.22em]">
        {/* eslint-disable-next-line @next/next/no-img-element -- 64px favicon; next/image adds nothing here */}
        <img src={icon} alt="" className="size-[75%]" />
      </span>
      {children}
      <span
        aria-hidden
        className="pointer-events-none absolute top-full left-0 z-20 mt-2 w-72 origin-top-left scale-[0.96] overflow-hidden rounded-xl border border-fg/10 bg-bg opacity-0 shadow-[0_12px_32px_rgba(27,25,23,0.18)] transition-[opacity,scale] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-100 group-hover:opacity-100 group-hover:delay-100 group-focus-visible:scale-100 group-focus-visible:opacity-100 motion-reduce:scale-100"
      >
        <Image src={preview} alt={previewAlt} width={800} height={420} sizes="288px" loading="eager" className="block h-auto w-full" />
      </span>
    </a>
  );
}
