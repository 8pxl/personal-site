// A word with a short note that pops on hover or keyboard focus. Same
// behaviour as WhatIsThis's tooltip (150ms open delay so passing over doesn't
// flash it, scales from 97% out of its top-left corner with a strong ease-out,
// closes without the delay; fade only with reduced motion), sized for a line.
// It's a data-cloud-cover, so the particle cloud is erased over it while open.
// With `image`, it's a card like PreviewLink's: the photo inset, the note as
// its caption underneath. With `href`, the word is a link (opened in-app,
// without the page wipe: used for /photos, which opens over the page).
import Image from "next/image";
import Link from "next/link";

export default function HoverNote({
  id,
  note,
  image,
  href,
  children,
}: {
  id: string;
  note: React.ReactNode;
  image?: { src: string; width: number; height: number };
  href?: string;
  children: React.ReactNode;
}) {
  return (
    <span className="group relative inline-block">
      {href ? (
        <Link
          href={href}
          scroll={false}
          data-transition-ignore
          aria-describedby={id}
          className="underline decoration-fg/30 underline-offset-4 outline-none transition-colors hover:decoration-fg focus-visible:decoration-fg"
        >
          {children}
        </Link>
      ) : (
        <button
          type="button"
          aria-describedby={id}
          className="cursor-help underline decoration-fg/40 decoration-dotted underline-offset-4 outline-none focus-visible:decoration-fg"
        >
          {children}
        </button>
      )}
      <span
        id={id}
        role="tooltip"
        data-cloud-cover=""
        className={`pointer-events-none invisible absolute top-full left-0 z-30 mt-3 origin-top-left scale-[0.97] border border-fg/10 bg-surface text-sm text-fg/70 opacity-0 ${
          image ? "w-80 rounded-2xl p-2 whitespace-normal" : "rounded-xl px-3 py-2 whitespace-nowrap"
        } shadow-[0_12px_32px_rgba(27,25,23,0.16)] transition-[opacity,scale,visibility] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-focus-within:visible group-focus-within:scale-100 group-focus-within:opacity-100 group-hover:visible group-hover:scale-100 group-hover:opacity-100 group-hover:delay-150 motion-reduce:scale-100`}
      >
        {image ? (
          <>
            <span className="block overflow-hidden rounded-xl border border-fg/10">
              <Image
                src={image.src}
                alt=""
                width={image.width}
                height={image.height}
                sizes="304px"
                loading="lazy"
                fetchPriority="low"
                className="block h-auto w-full"
              />
            </span>
            <span className="block px-2 pt-2.5 pb-1.5 leading-relaxed">{note}</span>
          </>
        ) : (
          note
        )}
      </span>
    </span>
  );
}
