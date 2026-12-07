// "awesome mode": live knobs on the particle filter, set from the panel
// (AwesomeMode.tsx) and read by the filter every frame (ParticleFilter.tsx).
// A tiny external store: the two sit in different trees (the panel is in the
// page, the filter in the layout), and the filter reads it in a rAF loop, not
// in render. Not persisted: a reload is back to normal.

export type Knob = "rays" | "range" | "particles" | "sensorNoise" | "drift" | "trust";

export type Values = Record<Knob, number> & { debug: boolean };

// The range slider's top stop means "unlimited" (as far as any screen goes).
export const RANGE_MAX = 1400;
const TRUST = 0.03;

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
    def: RANGE_MAX,
    format: (v) => (v >= RANGE_MAX ? "∞" : `${v}px`),
  },
  { key: "particles", label: "particles", min: 50, max: 3000, step: 50, def: 1500, format: (v) => `${v}` },
  { key: "sensorNoise", label: "sensor noise", min: 0, max: 5, step: 0.1, def: 1, format: (v) => `${v.toFixed(1)}×` },
  { key: "drift", label: "odometry drift", min: 0, max: 5, step: 0.1, def: 1, format: (v) => `${v.toFixed(1)}×` },
  {
    key: "trust",
    label: "sensor trust",
    min: 0.005,
    max: 0.3,
    step: 0.005,
    def: TRUST,
    format: (v) => `${(v / TRUST).toFixed(1)}×`,
  },
];

export const DEFAULTS = Object.fromEntries([...KNOBS.map((k) => [k.key, k.def]), ["debug", false]]) as Values;

// `open`: the tooltip holding the knobs is pinned open. Turning awesome mode
// on opens it; it can be closed (and reopened) without turning it off.
type State = { on: boolean; open: boolean; values: Values };
let state: State = { on: false, open: false, values: { ...DEFAULTS } };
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
