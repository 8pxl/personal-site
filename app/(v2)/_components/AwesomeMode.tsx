"use client";

import { useEffect, useSyncExternalStore } from "react";
import { KNOBS, mclSettings } from "./particle-filter/settings";

const useMcl = () => useSyncExternalStore(mclSettings.subscribe, mclSettings.get, mclSettings.get);

function Switch({
  on,
  onChange,
  children,
  className = "",
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className={`group/switch flex w-full items-center justify-between gap-2 outline-none ${className}`}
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

// "awesome mode", at the foot of the "where is my cursor?" tooltip: a switch
// that unfolds knobs on the particle filter (settings.ts) right there in the
// tooltip: how many rays, how far they reach, particle count, how noisy the
// sensors and odometry really are, and how much the filter trusts each
// reading. Plus a debug view (debug.ts) and live numbers (written in by
// ParticleFilter).
// While it's on, the tooltip stays open (data-awesome="on", v2.css) so the
// sliders don't vanish when the pointer leaves; turning it off (or Escape)
// lets it close and puts the filter back to normal. The knobs keep their
// values for next time.
// Over it, the real cursor shows instead of the estimate's dot (v2.css,
// ParticleFilter): sliders want a pointer that's where it says it is.
export default function AwesomeMode() {
  const { on, values } = useMcl();

  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && mclSettings.setOn(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on]);

  return (
    <span data-mcl-panel="" data-awesome={on ? "on" : "off"} className="block text-sm">
      <Switch on={on} onChange={mclSettings.setOn}>
        <span className="font-medium">awesome mode</span>
      </Switch>

      {/* Unfolds by animating the row's height from 0fr to 1fr. */}
      <span
        inert={!on}
        className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] ${
          on ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        }`}
      >
        <span className="block min-h-0 overflow-hidden">
          <span className="flex flex-col gap-3 pt-4">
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
