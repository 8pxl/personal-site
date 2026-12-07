"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { KNOBS, mclSettings } from "./particle-filter/settings";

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

// "awesome mode": a switch on the line beside "where is my cursor?"
// (AwesomeSwitch) and knobs on the particle filter (settings.ts) inside that
// tooltip (AwesomeKnobs): how many rays, how far they reach, and the
// particle count. Plus a debug view (debug.ts) and live numbers (written in
// by ParticleFilter).
// The pill turns awesome mode on and off; the words "awesome mode" open and
// close the knobs (turning it on first if it's off).
// While it's on, the tooltip holds the knobs instead of its explanation
// (data-awesome="on", v2.css). Turning it on also pins the tooltip open
// (data-pinned); Escape, "close" or a click elsewhere unpins it without
// turning awesome mode off. Hovering "where is my cursor?" still shows the
// knobs, and touching one pins it again. Turning it off puts the filter back
// to normal; the knobs keep their values for next time.
// Over the knobs the real cursor shows instead of the estimate's dot (v2.css,
// ParticleFilter): sliders want a pointer that's where it says it is.
export function AwesomeSwitch() {
  const { on, open } = useMcl();

  return (
    <span data-awesome-switch="" className="inline-flex items-center gap-2 align-middle">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="awesome mode"
        onClick={() => mclSettings.setOn(!on)}
        className="group/switch inline-flex outline-none"
      >
        <Pill on={on} />
      </button>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => (on ? mclSettings.setOpen(!open) : mclSettings.setOn(true))}
        className="underline decoration-fg/40 decoration-dotted underline-offset-4 outline-none transition-colors hover:decoration-fg focus-visible:decoration-fg"
      >
        awesome mode
      </button>
    </span>
  );
}

export function AwesomeKnobs() {
  const { on, open, values } = useMcl();
  const ref = useRef<HTMLSpanElement>(null);
  // Closed by hand while the pointer (or focus) is still on the tooltip,
  // which hover would otherwise keep open: hidden until the pointer leaves
  // (v2.css).
  const [dismissed, setDismissed] = useState(false);
  const close = () => {
    mclSettings.setOpen(false);
    setDismissed(true);
    if (ref.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      mclSettings.setOpen(false);
      setDismissed(true);
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (!t?.closest("[data-awesome-card], [data-awesome-switch]")) mclSettings.setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  useEffect(() => {
    if (!dismissed) return;
    const group = ref.current?.closest(".group");
    const onMove = (e: PointerEvent) => {
      if (!group?.contains(e.target as Node)) setDismissed(false);
    };
    window.addEventListener("pointermove", onMove);
    return () => window.removeEventListener("pointermove", onMove);
  }, [dismissed]);

  return (
    <span
      ref={ref}
      data-mcl-panel=""
      data-dismissed={dismissed && !open ? "" : undefined}
      data-awesome={on ? "on" : "off"}
      data-pinned={open ? "" : undefined}
      onPointerDown={() => mclSettings.setOpen(true)}
      inert={!on}
      // Unfolds by animating the row's height from 0fr to 1fr.
      className={`grid text-sm transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] ${
        on ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
      }`}
    >
      <span className="block min-h-0 overflow-hidden">
        <span className="mx-2 mt-2 mb-1.5 block">
          <span className="flex flex-col gap-3">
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
                  // After the pointerdown that pinned it.
                  onClick={close}
                  className="outline-none transition-colors hover:text-fg focus-visible:text-fg"
                >
                  close
                </button>
              </span>
            </span>
          </span>
        </span>
      </span>
    </span>
  );
}
