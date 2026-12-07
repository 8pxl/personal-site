import { SiGithub, SiInstagram, SiLinkedin, SiX, SiYoutube } from "react-icons/si";
import PopIn from "./PopIn";

// The official brand marks (Simple Icons). Hover colours carried over from
// v1; GitHub darkens instead of v1's light grey, which would vanish on v2's
// light background, and X (whose own colour is black, the text colour) gets
// the classic Twitter blue. Plain colour change, so a short `ease`
// transition; Tailwind's hover only fires on devices that can hover.
const SOCIALS = [
  { href: "https://instagram.com/not.keijay", label: "Instagram", Icon: SiInstagram, hover: "hover:text-pink-400 focus-visible:text-pink-400" },
  { href: "https://github.com/8pxl", label: "GitHub", Icon: SiGithub, hover: "hover:text-gray-500 focus-visible:text-gray-500" },
  { href: "https://www.linkedin.com/in/keijay/", label: "LinkedIn", Icon: SiLinkedin, hover: "hover:text-[#0A66C2] focus-visible:text-[#0A66C2]" },
  { href: "https://x.com/keijayh", label: "X (Twitter)", Icon: SiX, hover: "hover:text-sky-500 focus-visible:text-sky-500" },
  { href: "https://youtube.com/@8pxl_", label: "YouTube", Icon: SiYoutube, hover: "hover:text-red-400 focus-visible:text-red-400" },
];

export default function Socials() {
  return (
    <nav aria-label="Social links" className="v2-socials">
      <PopIn className="flex items-center gap-4">
      {SOCIALS.map(({ href, label, Icon, hover }) => (
        <a
          key={label}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={label}
          className={`text-lg text-fg transition-colors duration-200 ease-[ease] outline-none ${hover}`}
        >
          <Icon aria-hidden />
        </a>
      ))}
      </PopIn>
    </nav>
  );
}
