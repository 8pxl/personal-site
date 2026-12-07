import { getWords } from "@/content/words";

// The "words" feed: everything in content/words/, newest first. Each entry is
// a quiet date · kind line, an optional title, then the text with its line
// breaks kept (so poems keep their shape and takes read as paragraphs).
// Read from disk at render, so a new file shows up on the next load.
const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });

export default function Words() {
  const words = getWords();
  if (words.length === 0) return null;
  return (
    <div className="flex flex-col gap-20">
      {words.map((w) => (
        <article key={w.slug}>
          <p className="text-sm text-fg/40">
            <time dateTime={w.slug.slice(0, 10)}>{fmt.format(w.date).toLowerCase()}</time>
            {w.kind ? <> · {w.kind}</> : null}
          </p>
          {w.title ? <h3 className="mt-2 font-medium">{w.title}</h3> : null}
          <div
            className={`mt-3 whitespace-pre-wrap text-fg/80 ${
              w.kind === "poem" ? "leading-loose" : "leading-relaxed"
            }`}
          >
            {w.body}
          </div>
        </article>
      ))}
    </div>
  );
}
