import Link from "next/link";
import { Peralta } from "next/font/google";

// Display face for the name. Self-hosted by next/font at build time.
const peralta = Peralta({ weight: "400", subsets: ["latin"] });

export default function Home() {
  return (
    <div className="min-h-screen px-6 sm:px-[15vw] lg:px-[27vw]">
      <Link href="/v1" className="absolute top-4 left-6 text-accent underline">v1</Link>
      <header className="pt-32">
        <h1 className={`${peralta.className} text-3xl`}>keijay</h1>
        <div className="mt-8 flex max-w-xl flex-col gap-3 text-base leading-relaxed">
          <p>
            builds reliably unreliable robots, writes (wrote) code, climbs esoteric rocks, eats scrumptious food,
            takes photos
          </p>
          <p className="text-fg/60">
            currently studying cs at georgia tech, previously working at respan (yc w24).
          </p>
        </div>
      </header>
    </div>
  );
}
