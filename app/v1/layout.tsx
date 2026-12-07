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

// v1 of the site, served under /v1.
export default function V1Layout({ children }: { children: React.ReactNode }) {
  const starsHeight = 1000;
  return (
    <HoverProvider>
      <div className="v1">
        {/* React hoists this into <head>. */}
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Josefin+Slab:wght@300;400;600;700&display=swap"
          precedence="default"
        />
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
