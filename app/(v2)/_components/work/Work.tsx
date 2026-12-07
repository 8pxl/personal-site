import VideoTile from "../VideoTile";
import { WORK } from "./data";

// The work list, placard style: title, then the clip, then the description.
// Each clip is a link to the project (or to the full video when there's no
// project link). On hover the tile grows and tilts slightly, alternating
// direction down the list.
export default function Work() {
  return (
    <div className="flex flex-col gap-32">
      {WORK.map((w, i) => {
        const href = w.link?.href ?? w.video;
        const where = w.link?.label ?? "watch";
        return (
          <article key={w.title}>
            <h3 className="mb-5 font-medium">{w.title}</h3>
            <a
              href={href}
              target="_blank"
              rel="noreferrer"
              aria-label={`${w.title}: open ${where}`}
              className={`block rounded-xl transition-transform duration-700 ease-[cubic-bezier(0.23,1,0.32,1)] hover:scale-[1.05] active:scale-[1.03] active:duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fg/40 motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:hover:rotate-0 ${
                i % 2 ? "hover:rotate-[0.8deg]" : "hover:-rotate-[0.8deg]"
              }`}
            >
              <VideoTile src={w.video} label={w.title} controls={false} />
            </a>
            <p className="mt-6 text-sm leading-relaxed text-fg/70">{w.description}</p>
            {w.link ? (
              <a
                href={w.link.href}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-block text-sm underline decoration-fg/30 underline-offset-4 hover:decoration-fg"
              >
                {w.link.label} ↗
              </a>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
