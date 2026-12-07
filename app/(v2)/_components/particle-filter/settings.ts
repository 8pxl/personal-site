// "awesome mode": live knobs on the particle filter, set from the panel
// (AwesomeMode.tsx) and read by the filter every frame (ParticleFilter.tsx).
// A tiny external store: the two sit in different trees (the panel is in the
// page, the filter in the layout), and the filter reads it in a rAF loop, not
// in render. Not persisted: a reload is back to normal.

export type Knob = "rays" | "range" | "particles";

export type Values = Record<Knob, number> & { debug: boolean };

// The range slider's top stop means "unlimited" (as far as any screen goes).
export const RANGE_MAX = 1400;

export const KNOBS: {
  key: Knob;
  label: string;
  min: number;
  max: number;
  step: number;
  def: number;
  format: (v: number) => string;
}[] = [
  { key: "rays", label: "rays", min: 1, max: 12, step: 1, def: 3, format: (v) => `${v}` },
  {
    key: "range",
    label: "ray range",
    min: 40,
    max: RANGE_MAX,
    step: 20,
    def: 400,
    format: (v) => (v >= RANGE_MAX ? "∞" : `${v}px`),
  },
  { key: "particles", label: "particles", min: 50, max: 3000, step: 50, def: 1500, format: (v) => `${v}` },
];

export const DEFAULTS = Object.fromEntries([...KNOBS.map((k) => [k.key, k.def]), ["debug", false]]) as Values;

// `open`: the tooltip holding the knobs is pinned open. Turning awesome mode
// on opens it; it can be closed (and reopened) without turning it off.
type State = { on: boolean; open: boolean; values: Values };
// The debug view starts on in awesome mode (DEFAULTS, with it off, is what
// the filter runs when awesome mode is off); switched off, it stays off.
let state: State = { on: false, open: false, values: { ...DEFAULTS, debug: true } };
const listeners = new Set<() => void>();

export const mclSettings = {
  get: () => state,
  // What the filter runs with: the panel's values while awesome mode is on.
  effective: (): Values => (state.on ? state.values : DEFAULTS),
  setOn(on: boolean) {
    state = { ...state, on, open: on };
    listeners.forEach((l) => l());
  },
  setOpen(open: boolean) {
    if (open === state.open) return;
    state = { ...state, open };
    listeners.forEach((l) => l());
  },
  set(patch: Partial<Values>) {
    state = { ...state, values: { ...state.values, ...patch } };
    listeners.forEach((l) => l());
  },
  reset() {
    state = { ...state, values: { ...DEFAULTS, debug: state.values.debug } };
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};
