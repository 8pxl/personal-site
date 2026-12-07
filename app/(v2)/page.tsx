import { Peralta } from "next/font/google";
import PreviewLink from "./_components/PreviewLink";
import Work from "./_components/work/Work";
import WorkHeader from "./_components/work/WorkHeader";
import Words from "./_components/words/Words";
import Socials from "./_components/Socials";
import ThemeToggle from "./_components/theme/ThemeToggle";
import PhotoStack from "./_components/PhotoStack";
import PhotoCarousel from "./_components/photos/PhotoCarousel";
import WhatIsThis from "./_components/WhatIsThis";
import AwesomeMode from "./_components/AwesomeMode";
import HoverNote from "./_components/HoverNote";


// Display face for the name. Self-hosted by next/font at build time.
const peralta = Peralta({ weight: "400", subsets: ["latin"] });

// Order for the CSS page-load reveal (see [data-reveal] in v2.css).
const reveal = (i: number) => ({ "--i": i }) as React.CSSProperties;

export default function Home() {
  // overflow-x-clip: hidden hover cards still take up room (320px out to the
  // right of their links); on a phone that made the page wider than the
  // screen, so it sat on the left with blank space to zoom out into. clip,
  // not hidden: no scroll container, so nothing else changes.
  return (
    <div className="relative min-h-screen overflow-x-clip px-6 sm:px-[15vw] lg:px-[27vw]">
      {/* Theme toggle in the page's top-right corner, away from the socials. */}
      <div className="absolute top-4 right-4 sm:top-6 sm:right-6">
        <ThemeToggle />
      </div>
      <header className="pt-32">
        <div data-reveal style={reveal(0)} className="flex items-center justify-between gap-6">
          <h1 className={`${peralta.className} w-fit text-3xl`}>keijay</h1>
          <Socials />
        </div>
        <div className="mt-8 flex max-w-xl flex-col gap-3 text-base leading-relaxed">
          <p data-reveal style={reveal(1)}>
            {/* Hovering "unreliable" kidnaps the cursor estimate (see
                KIDNAP_HOLD in ParticleFilter.tsx). Dotted underline like the
                notes, so it reads as hoverable; it grows while hovered. */}
            builds reliably{" "}
            <span
              data-kidnap=""
              className="inline-block underline decoration-fg/40 decoration-dotted underline-offset-4 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] hover:scale-110 motion-reduce:transition-none"
            >
              unreliable
            </span>{" "}
            <HoverNote
              id="robot-note"
              note="a robot i'm particularly proud of"
              image={{ src: "/links/robot.jpg", width: 800, height: 533 }}
            >
              robots
            </HoverNote>
            , <s className="text-fg/50">writes</s> wrote code, climbs esoteric rocks, eats scrumptious{" "}
            <HoverNote
              id="food-note"
              href="https://beliapp.co/profile/keej"
              icon="/links/beli-icon.png"
              iconScale={0.85}
              note="check out my beli"
              image={{ src: "/links/beli-plated-2026.jpg", width: 800, height: 923 }}
            >
              food
            </HoverNote>
            , takes pretty{" "}
            {/* Opens the photo grid over the page (the intercepted /photos
                route), like clicking the carousel: no page wipe. */}
            <HoverNote
              id="photos-note"
              href="/photos"
              note="check them out!"
              image={{ src: "/photos/DSC00831.jpg", width: 2048, height: 1365 }}
            >
              photos
            </HoverNote>
            , etc etc.
          </p>
          <p data-reveal style={reveal(2)}>
            currently studying{" "}
            <HoverNote id="cs-note" note="ai + embedded devices">
              computer science
            </HoverNote>{" "}
            at{" "}
            <PreviewLink
              href="https://www.gatech.edu"
              icon="/links/gatech-icon.png"
              iconScale={0.92}
              preview="/links/gatech-campus.jpg"
              previewSize={[640, 376]}
              name="Georgia Tech"
              domain="gatech.edu"
              description="the best university, obviously"
            >
              georgia tech
            </PreviewLink>
            , previously working at{" "}
            <PreviewLink
              href="https://www.respan.ai"
              icon="/links/respan-icon.svg"
              iconBg="#1A1A1F"
              iconScale={0.62}
              preview="/links/respan-gateway.jpg"
              previewSize={[800, 548]}
              name="Respan"
              domain="respan.ai"
              description="The OSS AI gateway with evals and observability built in :)"
            >
              respan
            </PreviewLink>{" "}
            (yc w24). spending next summer with{" "}
            <PreviewLink
              href="https://www.anduril.com"
              icon="/links/anduril-icon.png"
              iconScale={0.95}
              preview="/links/anduril-logo.png"
              previewSize={[743, 413]}
              name="Anduril"
              domain="anduril.com"
              description="defense technology, headquartered in costa mesa"
            >
              anduril
            </PreviewLink>
            .
          </p>
          <p data-reveal style={reveal(3)}>
            and even more previously competing in{" "}
            <PreviewLink
              href="https://www.vexrobotics.com"
              icon="/links/vex-icon.png"
              iconScale={1}
              preview="/links/vex-logo.png"
              previewSize={[800, 432]}
              name="VEX Robotics"
              domain="vexrobotics.com"
              description="the world's largest robotics competition"
            >
              vex robotics
            </PreviewLink>
            , breaking the world record in back-to-back
            seasons, ranking #1 globally.
          </p>
          {/* Only where the filter runs: a mouse that can hover. */}
          <p data-reveal style={reveal(4)} className="hidden [@media(hover:hover)_and_(pointer:fine)]:block">
            <WhatIsThis />
            <span className="ml-5">
              <AwesomeMode />
            </span>
          </p>
        </div>
      </header>
      <PhotoStack />
      <section aria-labelledby="work" className="mt-36 pb-40">
        <WorkHeader />
        {/* Videos stay out of the load reveal (fading a layer with a
            decoding video stutters). */}
        <Work />
      </section>
      <section aria-labelledby="photos" className="pb-40">
        <WorkHeader id="photos" title="photos" />
        <PhotoCarousel />
        <p className="mt-6 max-w-xl text-sm leading-relaxed text-fg/70">
          mostly taken with sony a6700 and some with my phone. i find the experience of taking a picture more
          rewarding than looking at the pictures i&apos;ve taken.
        </p>
      </section>
      <section aria-labelledby="words" className="pb-56">
        <WorkHeader id="words" title="words" />
        <Words limit={5} />
      </section>
    </div>
  );
}
