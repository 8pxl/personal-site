import Link from "next/link";
import { Peralta } from "next/font/google";
import PreviewLink from "./_components/PreviewLink";
import VideoTile from "./_components/VideoTile";
import Socials from "./_components/Socials";
import PhotoStack from "./_components/PhotoStack";
import WhatIsThis from "./_components/WhatIsThis";

const VIDEOS = [
  { src: "/assets/r1.mp4", label: "VEX robot" },
  { src: "/assets/mars.mp4", label: "mars" },
  { src: "/assets/keejlib.mp4", label: "keejLib" },
  { src: "/assets/artofbouldering.mp4", label: "Bouldering" },
];

// Display face for the name. Self-hosted by next/font at build time.
const peralta = Peralta({ weight: "400", subsets: ["latin"] });

// Order for the CSS page-load reveal (see [data-reveal] in v2.css).
const reveal = (i: number) => ({ "--i": i }) as React.CSSProperties;

export default function Home() {
  return (
    <div className="min-h-screen px-6 sm:px-[15vw] lg:px-[27vw]">
      <Link href="/v1" className="absolute top-4 left-6 text-accent underline">v1</Link>
      <header className="pt-32">
        <div data-reveal style={reveal(0)} className="flex items-center justify-between gap-6">
          <h1 className={`${peralta.className} w-fit text-3xl`}>keijay</h1>
          <Socials />
        </div>
        <div className="mt-8 flex max-w-xl flex-col gap-3 text-base leading-relaxed">
          <p data-reveal style={reveal(1)}>
            builds reliably unreliable robots, writes (wrote) code, climbs esoteric rocks, eats scrumptious food,
            takes photos
          </p>
          <p data-reveal style={reveal(2)}>
            currently studying cs at{" "}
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
            (yc w24).
          </p>
          {/* Only where the filter runs: a mouse that can hover. */}
          <p data-reveal style={reveal(3)} className="hidden [@media(hover:hover)_and_(pointer:fine)]:block">
            <WhatIsThis />
          </p>
        </div>
      </header>
      <PhotoStack />
      <section aria-labelledby="work" className="mt-32 pb-32">
        <h2 id="work" className="text-lg font-medium">work</h2>
        <hr className="mt-3 mb-8 border-fg/15" />
        <div className="flex flex-col gap-6">
        {/* Not part of the load reveal: fading a layer with a video that's
            starting to decode made the entrance stutter. */}
        {VIDEOS.map((v) => (
          <VideoTile key={v.src} src={v.src} label={v.label} />
        ))}
        </div>
      </section>
    </div>
  );
}
