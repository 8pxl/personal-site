import { TbBrandGithub, TbBrandInstagram, TbBrandYoutube } from "react-icons/tb";

// Hover colours carried over from v1. GitHub darkens instead of v1's light
// grey, which would vanish on v2's light background. Plain colour change, so
// a short `ease` transition; Tailwind's hover only fires on devices that can
// hover.
const SOCIALS = [
  { href: "https://instagram.com/not.keijay", label: "Instagram", Icon: TbBrandInstagram, hover: "hover:text-pink-400 focus-visible:text-pink-400" },
  { href: "https://github.com/8pxl", label: "GitHub", Icon: TbBrandGithub, hover: "hover:text-gray-500 focus-visible:text-gray-500" },
  { href: "https://youtube.com/@8pxl_", label: "YouTube", Icon: TbBrandYoutube, hover: "hover:text-red-400 focus-visible:text-red-400" },
];

export default function Socials() {
  return (
    <nav aria-label="Social links" className="flex items-center gap-4">
      {SOCIALS.map(({ href, label, Icon, hover }) => (
        <a
          key={label}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={label}
          className={`text-xl text-fg transition-colors duration-200 ease-[ease] outline-none ${hover}`}
        >
          <Icon aria-hidden />
        </a>
      ))}
    </nav>
  );
}
