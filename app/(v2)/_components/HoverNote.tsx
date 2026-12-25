// A word with a short note that pops on hover or keyboard focus. Same
// behaviour as WhatIsThis's tooltip (150ms open delay so passing over doesn't
// flash it, scales from 97% out of its top-left corner with a strong ease-out,
// closes without the delay; fade only with reduced motion), sized for a line.
// It's a data-cloud-cover, so the particle cloud is erased over it while open.
// With `image`, it's a card like PreviewLink's: the photo inset, the note as
// its caption underneath (a narrower card for a tall image, so it isn't
// a screen tall). With `href`, the word is a link: in-app ones open without
// the page wipe (used for /photos, which opens over the page); external ones
// (http...) open in a new tab, with `icon` as a favicon badge like
// PreviewLink's.
// On touch screens a plain note (no href) opens on tap instead: there's no
// hover, and Safari doesn't focus a tapped button. A tap elsewhere or a
// scroll closes it, and it's nudged sideways to stay on screen.
// There the photo isn't loaded with the page but once it has settled (see
// PreviewImage), so it's normally in place by the time a note is tapped; a
// note opened sooner than that fetches its photo then.
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Badge } from "./PreviewLink";
import PreviewImage, { useCanHover, usePageSettled } from "./PreviewImage";

const EDGE = 16; // px: closest a tapped-open note comes to the screen edge

export default function HoverNote({
  id,
  note,
  image,
  href,
  icon,
  iconScale = 0.7,
  children,
}: {
  id: string;
  note: React.ReactNode;
  image?: { src: string; width: number; height: number };
  href?: string;
  icon?: string;
  iconScale?: number;
  children: React.ReactNode;
}) {
  const portrait = !!image && image.height > image.width * 1.25;
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const canHover = useCanHover();
  const settled = usePageSettled();
  const [early, setEarly] = useState(false); // opened before the page settled
  const touch = useRef(false);
  const root = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const close = () => setOpen(false);
    document.addEventListener("pointerdown", outside);
    window.addEventListener("scroll", close, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", outside);
      window.removeEventListener("scroll", close);
    };
  }, [open]);

  const onTap = () => {
    if (!touch.current) return; // mouse and keyboard: hover and focus handle it
    if (!open && tip.current) {
      // Laid out while hidden, so it can be measured before it shows.
      const r = tip.current.getBoundingClientRect();
      const left = r.left - shift;
      const right = left + r.width;
      setShift(Math.max(EDGE - left, Math.min(0, window.innerWidth - EDGE - right)));
    }
    setOpen(!open);
    setEarly(true);
  };
  const linkClass =
    "underline decoration-fg/30 underline-offset-4 outline-none transition-colors hover:decoration-fg focus-visible:decoration-fg";
  return (
    <span
      ref={root}
      data-open={open || undefined}
      onFocus={() => setEarly(true)}
      className="group relative inline-block"
    >
      {href && /^https?:/.test(href) ? (
        // With a favicon badge, like PreviewLink: the badge marks it as a
        // link, so it's only underlined on hover or focus.
        <a href={href} target="_blank" rel="noreferrer" aria-describedby={id} className="group/link outline-none">
          {icon && (
            <>
              <Badge icon={icon} iconBg="#fff" iconScale={iconScale} />{" "}
            </>
          )}
          <span
            className={
              icon
                ? "decoration-fg/30 underline-offset-4 group-hover/link:underline group-focus-visible/link:underline"
                : linkClass
            }
          >
            {children}
          </span>
        </a>
      ) : href ? (
        <Link
          href={href}
          scroll={false}
          data-transition-ignore
          aria-describedby={id}
          className={linkClass}
        >
          {children}
        </Link>
      ) : (
        <button
          type="button"
          aria-describedby={id}
          onPointerDown={(e) => {
            touch.current = e.pointerType !== "mouse";
          }}
          onClick={onTap}
          className="cursor-help underline decoration-fg/40 decoration-dotted underline-offset-4 outline-none focus-visible:decoration-fg"
        >
          {children}
        </button>
      )}
      <span
        ref={tip}
        id={id}
        role="tooltip"
        data-cloud-cover=""
        style={shift ? { translate: `${shift}px 0` } : undefined}
        className={`pointer-events-none invisible absolute top-full left-0 z-30 mt-3 origin-top-left scale-[0.97] border border-fg/10 bg-surface text-sm text-fg/70 opacity-0 ${
          image ? `${portrait ? "w-56" : "w-80"} rounded-2xl p-2` : "rounded-xl px-3 py-2 whitespace-nowrap"
        } shadow-[0_12px_32px_rgba(27,25,23,0.16)] transition-[opacity,scale,visibility] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-focus-within:visible group-focus-within:scale-100 group-focus-within:opacity-100 group-hover:visible group-hover:scale-100 group-hover:opacity-100 group-hover:delay-150 group-data-[open]:visible group-data-[open]:scale-100 group-data-[open]:opacity-100 motion-reduce:scale-100`}
      >
        {image ? (
          <>
            <span className="block overflow-hidden rounded-xl border border-fg/10">
              <PreviewImage
                show={canHover || settled || early}
                src={image.src}
                width={image.width}
                height={image.height}
                sizes={portrait ? "208px" : "304px"}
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
