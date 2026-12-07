import Link from "next/link";
import { Peralta } from "next/font/google";
import PreviewLink from "./_components/PreviewLink";

// Display face for the name. Self-hosted by next/font at build time.
const peralta = Peralta({ weight: "400", subsets: ["latin"] });

export default function Home() {
  return (
    <div className="min-h-screen px-6 sm:px-[15vw] lg:px-[27vw]">
      <Link href="/v1" className="absolute top-4 left-6 text-accent underline">v1</Link>
      <header className="pt-32">
        <h1 className={`${peralta.className} text-halo w-fit text-3xl`}>keijay</h1>
        <div className="text-halo mt-8 flex max-w-xl flex-col gap-3 text-base leading-relaxed">
          <p>
            builds reliably unreliable robots, writes (wrote) code, climbs esoteric rocks, eats scrumptious food,
            takes photos
          </p>
          <p className="text-fg/60">
            currently studying cs at{" "}
            <PreviewLink
              href="https://www.gatech.edu"
              icon="/links/gatech-icon.png"
              iconScale={0.92}
              preview="/links/gatech-preview.jpg"
              previewAlt="Georgia Tech"
            >
              georgia tech
            </PreviewLink>
            , previously working at{" "}
            <PreviewLink
              href="https://www.respan.ai"
              icon="/links/respan-icon.svg"
              iconBg="#1A1A1F"
              iconScale={0.62}
              preview="/links/respan-preview.jpg"
              previewAlt="Respan: route, monitor, and evaluate every agent run"
            >
              respan
            </PreviewLink>{" "}
            (yc w24).
          </p>
        </div>
      </header>
    </div>
  );
}
