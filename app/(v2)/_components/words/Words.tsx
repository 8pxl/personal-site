import Link from "next/link";
import { getWords } from "@/content/words";
import Clamp from "./Clamp";
import WordsReveal from "./WordsReveal";

// The "words" feed: entries from content/words/, newest first. Each is an
// optional title with a quiet date · kind beside it, then the text with its line
// breaks and indentation kept (so poems keep their shape).
// - On the home page (`limit`): the newest few, long ones cut off at 10 lines
//   with a "more", and a link to the full stream at /words.
// - On /words (no limit): everything, in full.
// On the home page the entries scroll in like the other sections (WordsReveal).
// Read from disk at render, so a new file shows up on the next load.
const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

export default function Words({ limit }: { limit?: number }) {
  const all = getWords();
  const words = limit ? all.slice(0, limit) : all;
  if (words.length === 0) return null;
  const feed = (
    <>
      <div className="flex flex-col gap-20">
        {words.map((w) => {
          // The leading also goes on the Clamp, whose 10-line cap is in `lh`.
          const leading = "leading-relaxed";
          // Blank lines split it into stanzas / paragraphs, spaced a little
          // under a full line apart; line breaks inside one are kept.
          const body = (
            <div className={`flex flex-col gap-[0.8em] text-fg/80 ${leading}`}>
              {w.body.split(/\n\s*\n/).map((block, i) => (
                <p key={i} className="whitespace-pre-wrap">
                  {block}
                </p>
              ))}
            </div>
          );
          return (
            <article key={w.slug} data-word>
              {/* Title on the left, date · kind on the right of the same
                  line (wrapping under it when there isn't room). Untitled:
                  just the date line. */}
              <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                {w.title ? <h3 className="font-medium">{w.title}</h3> : null}
                <p className="text-sm whitespace-nowrap text-fg/40">
                  <time dateTime={w.slug.slice(0, 10)}>{fmt.format(w.date).toLowerCase()}</time>
                  {w.kind ? <> · {w.kind}</> : null}
                </p>
              </header>
              <div className="mt-3">{limit ? <Clamp className={leading}>{body}</Clamp> : body}</div>
            </article>
          );
        })}
      </div>
      {limit ? (
        <Link
          href="/words"
          // Fetched ahead (the whole page), so it opens at once.
          prefetch
          data-word
          className="mt-20 inline-block text-sm underline decoration-fg/30 underline-offset-4 transition-colors hover:decoration-fg"
        >
          all words →
        </Link>
      ) : null}
    </>
  );
  // Scroll-in on the home page only; /words is the page itself.
  return limit ? <WordsReveal>{feed}</WordsReveal> : feed;
}
