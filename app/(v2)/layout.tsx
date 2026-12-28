import "./v2.css";
import ScrollWrapper from "@/components/scrollWrapper";
import ParticleFilterLazy from "./_components/particle-filter/ParticleFilterLazy";
import localFont from "next/font/local";
import type { Viewport } from "next";
import { THEME_BG } from "./_components/theme/colors";

// Phones tint the status bar / browser chrome with this: the page colour, so
// the top of the screen reads as part of the page.
export const viewport: Viewport = { themeColor: THEME_BG.light };

// Main text face: Ortica Linear (Collletttivo, OFL; see _fonts/OFL.txt),
// self-hosted by next/font. Only Regular (400) ships: v2 sets text at 400 and
// font-medium, which falls back to 400, and next/font preloads every file
// listed here on every page. Light and Bold stay in _fonts/, unlisted; a
// font-bold in v2 would be synthesised by the browser until Bold is listed
// again. Sized to Inter's x-height, which the page was set in, with
// font-size-adjust (v2.css).
const ortica = localFont({
  src: [{ path: "./_fonts/OrticaLinear-Regular.woff2", weight: "400", style: "normal" }],
  display: "swap",
  fallback: ["ui-serif", "Georgia", "serif"],
  adjustFontFallback: "Times New Roman",
});

// v2: a blank slate on the shared plumbing (page transitions from the root
// layout, smooth scrolling and scroll restoration from ScrollWrapper).
// `modal`: the @modal slot, where /photos opens over the current page when
// it's navigated to from inside the site (see @modal/(.)photos).
// Runs while the HTML is still parsing, before the page is first drawn: a
// reload (Cmd+Shift+R especially) always starts at the top. Left on, the
// browser restores a scroll position for the first frames and then
// ScrollSmoother settles on its own, so the whole page visibly jumped ~20px.
// In-app back/forward keeps its own saved positions (ScrollWrapper).
// Also applies a saved dark theme here, before first paint (no light flash).
const BOOT = `history.scrollRestoration="manual";scrollTo(0,0);try{if(localStorage.getItem("theme")==="dark"){document.documentElement.dataset.theme="dark";var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content","${THEME_BG.dark}")}}catch(e){}`;

// The photo grid opens over the page (the @modal slot).
const OVERLAYS = ["/photos"];

export default function V2Layout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  return (
    <div className={`v2 ${ortica.className}`}>
      <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      <ScrollWrapper moving={<>{children}</>} overlays={OVERLAYS} />
      <ParticleFilterLazy />
      {modal}
    </div>
  );
}
