"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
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
      className={`group/switch inline-flex items-center gap-2 align-middle outline-none ${className}`}
    >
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
      {children}
    </button>
  );
}

// "awesome mode": a switch in the "where is my cursor?" tooltip that opens a panel
// of knobs on the particle filter (settings.ts): how many rays, how far they
// reach, particle count, how noisy the sensors and odometry really are, and
// how much the filter trusts each reading. Plus a debug view showing the map,
// the beams and the real cursor (drawn by ParticleFilter), and live numbers.
// Turning it off puts the filter back to normal; the knobs keep their values
// for next time.
// The panel sits in the screen's bottom-left corner, outside the scrolling
// content (ScrollSmoother transforms it, which would break position: fixed),
// above the cursor canvas, so the real cursor shows over it (v2.css).
export default function AwesomeMode({ className }: { className?: string }) {
  const { on, values } = useMcl();
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => setHost(document.querySelector(".v2")), []);

  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && mclSettings.setOn(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on]);

  return (
    <>
      <Switch on={on} onChange={mclSettings.setOn} className={className}>
        awesome mode
      </Switch>
      {host &&
        createPortal(
          <div
            data-mcl-panel=""
            role="group"
            aria-label="awesome mode"
            inert={!on}
            className={`fixed bottom-4 left-4 z-40 w-72 origin-bottom-left rounded-2xl border border-fg/10 bg-surface p-4 text-sm text-fg shadow-[0_12px_32px_rgba(27,25,23,0.16)] transition-[opacity,scale,visibility] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:scale-100 ${
              on ? "visible scale-100 opacity-100" : "invisible scale-[0.97] opacity-0"
            }`}
          >
            <div className="flex items-baseline justify-between">
              <span className="text-[15px] font-medium">awesome mode</span>
              <span className="flex gap-3 text-fg/45">
                <button type="button" onClick={mclSettings.reset} className="outline-none transition-colors hover:text-fg focus-visible:text-fg">
                  reset
                </button>
                <button
                  type="button"
                  onClick={() => mclSettings.setOn(false)}
                  aria-label="close awesome mode"
                  className="outline-none transition-colors hover:text-fg focus-visible:text-fg"
                >
                  ✕
                </button>
              </span>
            </div>

            <div className="mt-4 flex flex-col gap-3">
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
            </div>

            <div className="mt-4 border-t border-fg/10 pt-3">
              <Switch on={values.debug} onChange={(debug) => mclSettings.set({ debug })}>
                <span className="text-fg/70">debug view</span>
              </Switch>
              <p id="mcl-readout" aria-live="off" className="mt-2 font-mono text-[11px] text-fg/45 tabular-nums">
                move the mouse
              </p>
            </div>
          </div>,
          host
        )}
    </>
  );
}
