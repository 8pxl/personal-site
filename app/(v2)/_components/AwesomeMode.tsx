"use client";

import { useEffect, useSyncExternalStore } from "react";
import { KNOBS, mclSettings } from "./particle-filter/settings";

const useMcl = () => useSyncExternalStore(mclSettings.subscribe, mclSettings.get, mclSettings.get);

// A small on/off switch.
function Switch({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-4 w-7 shrink-0 rounded-full outline-none transition-colors duration-200 ease-[ease] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
        on ? "bg-fg" : "bg-fg/15 hover:bg-fg/25"
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 size-3 rounded-full bg-bg transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] ${
          on ? "translate-x-3" : ""
        }`}
      />
    </button>
  );
}

// "awesome mode on/off", on the line after "where is my cursor?": the words
// open its own popover (like the tooltips: scales from 97% out of its
// top-left corner, strong ease-out). In it, the switch that turns it on and
// off, and knobs on the particle filter (settings.ts), one row each: how
// many rays, how far they reach, the particle count, and the debug view
// (debug.ts). They only apply while it's on (dimmed when off). "reset"
// shows once a knob is off its default.
// Escape, the words again or a click elsewhere close the popover. Turning
// it off puts the filter back to normal; the knobs keep their values for
// next time.
// Over the popover the real cursor shows instead of the estimate's dot
// (v2.css, ParticleFilter): sliders want a pointer that's where it says it
// is. It's a data-cloud-cover, so the cloud fades over it.
export default function AwesomeMode() {
  const { on, open, values } = useMcl();
  const dirty = KNOBS.some((k) => values[k.key] !== k.def);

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
        className={`absolute top-full left-0 z-30 mt-3 block w-64 origin-top-left rounded-2xl border border-fg/10 bg-surface p-4 text-left text-[13px] shadow-[0_12px_32px_rgba(27,25,23,0.16)] transition-[opacity,scale,visibility] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:scale-100 ${
          open ? "visible scale-100 opacity-100" : "pointer-events-none invisible scale-[0.97] opacity-0"
        }`}
      >
        <span className="flex items-center gap-3">
          <span className="flex-1 font-medium">awesome mode</span>
          <button
            type="button"
            onClick={mclSettings.reset}
            tabIndex={dirty ? 0 : -1}
            aria-hidden={!dirty}
            className={`text-fg/40 outline-none transition-[opacity,color] duration-150 hover:text-fg focus-visible:text-fg ${
              dirty ? "" : "pointer-events-none opacity-0"
            }`}
          >
            reset
          </button>
          <Switch on={on} onChange={mclSettings.setOn} label="awesome mode" />
        </span>

        <span
          className={`mt-4 grid grid-cols-[auto_minmax(0,1fr)_2.5rem] items-center gap-x-3 gap-y-2.5 transition-opacity duration-200 ${
            on ? "" : "opacity-40"
          }`}
        >
          {KNOBS.map((k) => {
            const v = values[k.key];
            return (
              <label key={k.key} className="contents">
                <span className="text-fg/60">{k.label}</span>
                <input
                  type="range"
                  min={k.min}
                  max={k.max}
                  step={k.step}
                  value={v}
                  onChange={(e) => mclSettings.set({ [k.key]: Number(e.target.value) })}
                  style={{ "--p": `${((v - k.min) / (k.max - k.min)) * 100}%` } as React.CSSProperties}
                  className="mcl-range"
                />
                <span className="text-right text-fg/40 tabular-nums">{k.format(v)}</span>
              </label>
            );
          })}
          <span className="text-fg/60">debug view</span>
          <span className="col-span-2 flex justify-end">
            <Switch on={values.debug} onChange={(debug) => mclSettings.set({ debug })} label="debug view" />
          </span>
        </span>
      </span>
    </span>
  );
}
