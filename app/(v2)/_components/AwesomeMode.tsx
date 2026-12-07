"use client";

import { useEffect, useSyncExternalStore } from "react";
import { KNOBS, mclSettings } from "./particle-filter/settings";

const useMcl = () => useSyncExternalStore(mclSettings.subscribe, mclSettings.get, mclSettings.get);

// A toggle and its label. `inline`: toggle first, sitting in a line of text;
// otherwise a full-width row, label left, toggle right.
function Switch({
  on,
  onChange,
  children,
  inline = false,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  children: React.ReactNode;
  inline?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={`group/switch items-center gap-2 outline-none ${
        inline ? "inline-flex flex-row-reverse align-middle" : "flex w-full justify-between"
      }`}
    >
      {children}
      <span
        className={`relative h-4 w-7 shrink-0 rounded-full transition-colors duration-200 ease-[ease] group-focus-visible/switch:outline-2 group-focus-visible/switch:outline-offset-2 group-focus-visible/switch:outline-fg ${
          on ? "bg-fg" : "bg-fg/20 group-hover/switch:bg-fg/30"
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 size-3 rounded-full bg-bg transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
            on ? "translate-x-3" : ""
          }`}
        />
      </span>
    </button>
  );
}

// "awesome mode": a switch on the line beside "where is my cursor?"
// (AwesomeSwitch) and knobs on the particle filter (settings.ts) inside that
// tooltip (AwesomeKnobs): how many rays, how far they reach, particle count,
// how noisy the sensors and odometry really are, and how much the filter
// trusts each reading. Plus a debug view (debug.ts) and live numbers
// (written in by ParticleFilter).
// While it's on, the tooltip stays open with the knobs unfolded at its foot
// (data-awesome="on", v2.css); turning it off (or Escape) lets it close and
// puts the filter back to normal. The knobs keep their values for next time.
// Over the knobs the real cursor shows instead of the estimate's dot (v2.css,
// ParticleFilter): sliders want a pointer that's where it says it is.
export function AwesomeSwitch() {
  const { on } = useMcl();

  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && mclSettings.setOn(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on]);

  return (
    <Switch on={on} onChange={mclSettings.setOn} inline>
      awesome mode
    </Switch>
  );
}

export function AwesomeKnobs() {
  const { on, values } = useMcl();

  return (
    <span
      data-mcl-panel=""
      data-awesome={on ? "on" : "off"}
      inert={!on}
      // Unfolds by animating the row's height from 0fr to 1fr.
      className={`grid text-sm transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] ${
        on ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
      }`}
    >
      <span className="block min-h-0 overflow-hidden">
        <span className="mx-2 mb-1.5 block border-t border-fg/10 pt-3">
          <span className="block text-[15px] font-medium">awesome mode</span>
          <span className="flex flex-col gap-3 pt-3">
            {KNOBS.map((k) => {
              const v = values[k.key];
              return (
                <label key={k.key} className="block">
                  <span className="flex justify-between text-fg/60">
                    <span>{k.label}</span>
                    <span className="text-fg tabular-nums">{k.format(v)}</span>
                  </span>
                  <input
                    type="range"
                    min={k.min}
                    max={k.max}
                    step={k.step}
                    value={v}
                    onChange={(e) => mclSettings.set({ [k.key]: Number(e.target.value) })}
                    style={{ "--p": `${((v - k.min) / (k.max - k.min)) * 100}%` } as React.CSSProperties}
                    className="mcl-range mt-1"
                  />
                </label>
              );
            })}
          </span>

          <span className="mt-4 block border-t border-fg/10 pt-3">
            <Switch on={values.debug} onChange={(debug) => mclSettings.set({ debug })}>
              <span className="text-fg/70">debug view</span>
            </Switch>
            <span className="mt-2 flex items-center justify-between gap-3">
              <span id="mcl-readout" className="font-mono text-[11px] text-fg/45 tabular-nums">
                move the mouse
              </span>
              <button
                type="button"
                onClick={mclSettings.reset}
                className="shrink-0 text-fg/45 outline-none transition-colors hover:text-fg focus-visible:text-fg"
              >
                reset
              </button>
            </span>
          </span>
        </span>
      </span>
    </span>
  );
}
