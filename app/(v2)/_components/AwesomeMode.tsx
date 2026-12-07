"use client";

import { useEffect, useSyncExternalStore } from "react";
import { KNOBS, mclSettings } from "./particle-filter/settings";
import Squircle from "./Squircle";

const useMcl = () => useSyncExternalStore(mclSettings.subscribe, mclSettings.get, mclSettings.get);

// The pill of a switch (the button around it draws focus and hover).
function Pill({ on }: { on: boolean }) {
  return (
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
  );
}

// A full-width switch row: label left, pill right.
function Switch({ on, onChange, children }: { on: boolean; onChange: (on: boolean) => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="group/switch flex w-full items-center justify-between gap-2 outline-none"
    >
      {children}
      <Pill on={on} />
    </button>
  );
}

// "awesome mode on/off", on the line after "where is my cursor?": the words
// open its own popover (like the tooltips: scales from 97% out of its
// top-left corner, strong ease-out) with the switch that turns it on and
// off, and knobs on the particle filter (settings.ts): how many rays, how
// far they reach, and the particle count. Plus a debug view (debug.ts) and
// live numbers (written in by ParticleFilter). The knobs only apply while
// it's on (dimmed when off).
// Escape, "close", the words again or a click elsewhere close the popover.
// Turning it off puts the filter back to normal; the knobs keep their values
// for next time.
// Over the popover the real cursor shows instead of the estimate's dot
// (v2.css, ParticleFilter): sliders want a pointer that's where it says it
// is. It's a data-cloud-cover, so the cloud fades over it. Squircle card
// (Squircle.tsx), its shadow a drop-shadow that follows it.
export default function AwesomeMode() {
  const { on, open, values } = useMcl();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && mclSettings.setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest("[data-awesome]")) mclSettings.setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <span data-awesome="" className="relative inline-block">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="awesome-knobs"
        onClick={() => mclSettings.setOpen(!open)}
        className="underline decoration-fg/40 decoration-dotted underline-offset-4 outline-none transition-colors hover:decoration-fg focus-visible:decoration-fg"
      >
        awesome mode {on ? "on" : "off"}
      </button>

      <span
        id="awesome-knobs"
        role="group"
        aria-label="awesome mode settings"
        data-mcl-panel=""
        data-cloud-cover=""
        inert={!open}
        className={`absolute top-full left-0 z-30 mt-3 block w-72 origin-top-left text-left text-sm [filter:drop-shadow(0_12px_16px_rgba(27,25,23,0.16))] transition-[opacity,scale,visibility] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:scale-100 ${
          open ? "visible scale-100 opacity-100" : "pointer-events-none invisible scale-[0.97] opacity-0"
        }`}
      >
        <Squircle radius={16} border className="block bg-surface px-4 py-3.5">
          <Switch on={on} onChange={mclSettings.setOn}>
            <span className="font-medium">awesome mode</span>
          </Switch>

          <span
            className={`mt-4 flex flex-col gap-3 border-t border-fg/10 pt-3 transition-opacity duration-200 ${on ? "" : "opacity-40"}`}
          >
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
            <span className={`block transition-opacity duration-200 ${on ? "" : "opacity-40"}`}>
              <Switch on={values.debug} onChange={(debug) => mclSettings.set({ debug })}>
                <span className="text-fg/70">debug view</span>
              </Switch>
            </span>
            <span className="mt-2 flex items-center justify-between gap-3">
              <span id="mcl-readout" className="font-mono text-[11px] text-fg/45 tabular-nums">
                move the mouse
              </span>
              <span className="flex shrink-0 gap-3 text-fg/45">
                <button
                  type="button"
                  onClick={mclSettings.reset}
                  className="outline-none transition-colors hover:text-fg focus-visible:text-fg"
                >
                  reset
                </button>
                <button
                  type="button"
                  onClick={() => mclSettings.setOpen(false)}
                  className="outline-none transition-colors hover:text-fg focus-visible:text-fg"
                >
                  close
                </button>
              </span>
            </span>
          </span>
        </Squircle>
      </span>
    </span>
  );
}
