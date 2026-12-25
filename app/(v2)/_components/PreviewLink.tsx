"use client";

import { useState } from "react";
import PreviewImage, { useCanHover } from "./PreviewImage";

type Props = {
  href: string;
  // The site's favicon, shown in a small badge before the label.
  icon: string;
  // Badge background behind the favicon; defaults to white.
  iconBg?: string;
  // Share of the badge the favicon image fills. Set per icon so marks of
  // different shapes (a wide "GT", a square bracket) come out the same
  // height: aim for the mark itself at ~56% of the badge.
  iconScale?: number;
  // Hover card: a preview image of the site, its name, domain and a line
  // about it.
  preview: string;
  // The preview's pixel size, for its aspect ratio.
  previewSize?: [number, number];
  name: string;
  domain: string;
  description: string;
  children: React.ReactNode;
};

// The favicon in a small rounded badge, sized in em so it follows the text.
// An inline-block that clips its contents, so its baseline is exactly its
// bottom edge (a flex box would take it from the image instead); it drops
// 0.22em below the text baseline, centring its 1.15em on the line.
export function Badge({ icon, iconBg, iconScale }: { icon: string; iconBg: string; iconScale: number }) {
  // An <img> keeps its natural size unless sized explicitly (insets alone
  // don't stretch it), so position and size are both set.
  const box = {
    left: `${((1 - iconScale) / 2) * 100}%`,
    top: `${((1 - iconScale) / 2) * 100}%`,
    width: `${iconScale * 100}%`,
    height: `${iconScale * 100}%`,
  };
  return (
    <span
      className="relative inline-block size-[1.15em] shrink-0 overflow-hidden rounded-[0.3em] border border-fg/10 align-[-0.22em]"
      style={{ background: iconBg }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- tiny favicon; next/image adds nothing here */}
      <img src={icon} alt="" className="absolute object-contain" style={box} />
    </span>
  );
}

// Inline link with the site's favicon and a hover card: a bordered card with
// the preview inset in it, the site's badge, name and domain, and a line
// about it. The card waits 100ms before appearing (so a cursor passing over
// doesn't flash it), grows from 96% out of the link's corner with a strong
// ease-out, and closes without the delay. Reduced motion: fade only.
// Tailwind's hover variant only applies on devices that can actually hover.
// So on a touch screen the card never opens and its photo isn't loaded at
// all, unless the link is reached some other way after all: a keyboard's
// focus ring, or a pointer on a screen that does hover.
export default function PreviewLink({
  href,
  icon,
  iconBg = "#fff",
  iconScale = 0.7,
  preview,
  previewSize = [800, 420],
  name,
  domain,
  description,
  children,
}: Props) {
  const canHover = useCanHover();
  const [reached, setReached] = useState(false);
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      onFocus={(e) => {
        if (e.currentTarget.matches(":focus-visible")) setReached(true);
      }}
      onPointerEnter={(e) => {
        if (e.pointerType === "mouse" || window.matchMedia("(hover: hover)").matches) setReached(true);
      }}
      className="group relative inline-block text-fg outline-none"
    >
      <Badge icon={icon} iconBg={iconBg} iconScale={iconScale} />{" "}
      <span className="decoration-fg/30 underline-offset-4 group-hover:underline group-focus-visible:underline">
        {children}
      </span>
      {/* Decorative (the link already says where it goes), so aria-hidden.
          `invisible` when closed, not just transparent, so its text never
          ends up in copied selections. A data-cloud-cover: the particle
          cloud fades over it (like behind text) while it's open. */}
      <span
        aria-hidden
        data-cloud-cover=""
        className="pointer-events-none invisible absolute top-full left-0 z-20 mt-2 w-80 origin-top-left scale-[0.96] rounded-2xl border border-fg/10 bg-surface p-2 text-left opacity-0 shadow-[0_12px_32px_rgba(27,25,23,0.18)] transition-[opacity,scale,visibility] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] select-none group-hover:visible group-hover:scale-100 group-hover:opacity-100 group-hover:delay-100 group-focus-visible:visible group-focus-visible:scale-100 group-focus-visible:opacity-100 motion-reduce:scale-100"
      >
        <span className="block overflow-hidden rounded-xl border border-fg/10">
          <PreviewImage show={canHover || reached} src={preview} width={previewSize[0]} height={previewSize[1]} sizes="304px" />
        </span>
        <span className="flex items-center justify-between gap-3 px-2 pt-3 text-[15px]">
          <span className="flex items-center gap-2 font-medium">
            <Badge icon={icon} iconBg={iconBg} iconScale={iconScale} />
            {name}
          </span>
          <span className="text-fg/45">{domain}</span>
        </span>
        <span className="block px-2 pt-1.5 pb-2 text-sm leading-relaxed text-fg/60">{description}</span>
      </span>
    </a>
  );
}
