import { Josefin_Slab } from "next/font/google";
import "./v1.css";
import ScrollWrapper from "@/components/scrollWrapper";
import { HoverProvider } from "./_context/HoverContext";
import HoverOverlay from "./_components/HoverOverlay";
import ScrollAnims from "./_components/scrollAnims";
import Starfield from "./_components/starfield";
import SocialLinks from "./_components/socials";
import ResumeLink from "./_components/resumeLink";
import Email from "./_components/email";
import Tabbar from "./_components/tabbar";

// Downloaded at build time and served from this origin, preloaded: no
// render-blocking stylesheet from fonts.googleapis.com. The weights are
// listed one by one on purpose: with "variable" the face would cover 100-700
// and v1's weight-550 text would stop snapping to the 600 face. No italic
// either: v1's italics are the browser slanting the upright face.
const josefinSlab = Josefin_Slab({
  weight: ["300", "400", "600", "700"],
  subsets: ["latin"],
  display: "swap",
  variable: "--font-josefin-slab",
});

// v1 of the site, served under /v1.
export default function V1Layout({ children }: { children: React.ReactNode }) {
  const starsHeight = 1000;
  return (
    <HoverProvider>
      <div className={`v1 ${josefinSlab.variable}`}>
        <HoverOverlay />
        <ScrollWrapper
          moving={
            <div className="p-0 grainy-background">
              {children}
            </div>
          }
          fixed={
            <div>
              <Starfield height={starsHeight} />
              <SocialLinks />
              <ResumeLink />
              <Email />
            </div>
          }
        />
        {/* After ScrollWrapper: its effects run after the wrapper's scroll reset. */}
        <ScrollAnims />
        <Tabbar />
      </div>
    </HoverProvider>
  );
}
