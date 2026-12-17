import Link from "next/link";
import type { Metadata } from "next";
import Words from "../_components/words/Words";

export const metadata: Metadata = { title: "words · keijay.me" };

// /words: every entry in content/words/, newest first, in full. Same column
// as the home page.
export default function WordsPage() {
  return (
    <div className="min-h-screen px-6 pt-32 pb-56 sm:px-[15vw] lg:px-[27vw]">
      <Link
        href="/"
        prefetch
        className="text-sm text-fg/50 underline decoration-fg/30 underline-offset-4 transition-colors hover:text-fg hover:decoration-fg"
      >
        ← home
      </Link>
      <h1 className="mt-8 mb-16 text-2xl font-medium tracking-tight md:text-3xl">words</h1>
      <Words />
    </div>
  );
}
