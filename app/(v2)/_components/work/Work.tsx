import VideoTile from "../VideoTile";
import { WORK } from "./data";

// The work list, placard style: title, then the clip, then the description.
// Each clip is a link to the project (or to the full video when there's no
// project link). On hover the tile lifts slightly and a pill names where the
// click goes; touch devices get the text link under the description instead.
export default function Work() {
  return (
    <div className="flex flex-col gap-32">
      {WORK.map((w) => {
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
              className="group relative block rounded-xl transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] hover:scale-[1.015] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fg/40 motion-reduce:transition-none motion-reduce:hover:scale-100"
            >
              <VideoTile src={w.video} label={w.title} controls={false} />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-3 right-3 translate-y-1 rounded-full bg-fg/75 px-2.5 py-1 text-xs text-bg opacity-0 backdrop-blur-sm transition-[opacity,transform] duration-200 ease-out group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100 motion-reduce:translate-y-0"
              >
                {where} ↗
              </span>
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
