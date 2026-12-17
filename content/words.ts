import fs from "node:fs";
import path from "node:path";

// "words": a dump of poems, quick takes, whatever. One plain-text file per
// entry in content/words/, named YYYY-MM-DD-anything.txt (the date sorts
// them, newest first). Optional `key: value` lines at the top, then a blank
// line, then the text. Line breaks in the text are kept as written.
//
//   kind: poem
//   title: on rocks
//
//   the first line
//   the second line
//
// All keys are optional; with none, the file is just the text.
// `hidden: true` keeps the file but leaves the entry off the site.
export type Word = {
  slug: string;
  date: Date;
  kind?: string;
  title?: string;
  hidden?: boolean;
  body: string;
};

const DIR = path.join(process.cwd(), "content/words");

export function getWords(): Word[] {
  if (!fs.existsSync(DIR)) return [];
  return fs
    .readdirSync(DIR)
    .filter((f) => /^\d{4}-\d{2}-\d{2}.*\.txt$/.test(f))
    .map((f) => parse(f, fs.readFileSync(path.join(DIR, f), "utf8")))
    .filter((w) => !w.hidden)
    .sort((a, b) => b.date.getTime() - a.date.getTime() || b.slug.localeCompare(a.slug));
}

function parse(file: string, raw: string): Word {
  const slug = file.replace(/\.txt$/, "");
  const [y, m, d] = file.slice(0, 10).split("-").map(Number);
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const meta: Record<string, string> = {};
  // Header: leading `key: value` lines, ended by a blank line.
  let i = 0;
  while (i < lines.length && /^(kind|title|hidden):/i.test(lines[i])) {
    const [key, ...rest] = lines[i].split(":");
    meta[key.trim().toLowerCase()] = rest.join(":").trim();
    i++;
  }
  if (i > 0 && lines[i]?.trim() === "") i++;
  return {
    slug,
    date: new Date(y, m - 1, d),
    kind: meta.kind || undefined,
    title: meta.title || undefined,
    hidden: meta.hidden === "true" || undefined,
    body: lines.slice(i).join("\n").trim(),
  };
}
