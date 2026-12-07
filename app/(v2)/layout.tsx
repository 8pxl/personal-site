import "./v2.css";
import ScrollWrapper from "@/components/scrollWrapper";
import ParticleFilter from "./_components/particle-filter/ParticleFilter";
import { Inter } from "next/font/google";
import type { Viewport } from "next";
import { THEME_BG } from "./_components/theme/colors";

// Phones tint the status bar / browser chrome with this: the page colour, so
// the top of the screen reads as part of the page.
export const viewport: Viewport = { themeColor: THEME_BG.light };

// Main text face: Inter as a variable font (weight and optical size axes),
// self-hosted by next/font at build time.
const inter = Inter({ subsets: ["latin"], axes: ["opsz"] });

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

export default function V2Layout({ children, modal }: { children: React.ReactNode; modal: React.ReactNode }) {
  return (
    <div className={`v2 ${inter.className}`}>
      <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      <ScrollWrapper moving={<>{children}</>} />
      <ParticleFilter />
      {modal}
    </div>
  );
}
