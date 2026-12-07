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
      </header>
    </div>
  );
}
