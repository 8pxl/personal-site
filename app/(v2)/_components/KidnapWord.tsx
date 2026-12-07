"use client";

import { useEffect, useRef } from "react";

// A word that "kidnaps" the particle filter: rest the mouse on it for DWELL
// and the filter is thrown back to a uniform spread around the word
// ("v2-kidnap" event, handled in ParticleFilter.tsx). Once per hover; it
// re-arms on leave.
//
// The motion is a little spring simulation, not CSS keyframes, so every
// phase hands off smoothly from wherever the last one left the word:
//   - wind-up (hovering): it grows, and rattles side to side harder and
//     harder (a sine with rising amplitude);
//   - fire: a pop (an upward kick to its scale), and the rattle is let go
//     into a lightly damped spring, so it rings down to rest;
//   - leaving early: the same ring-down, no pop, no scatter.
const DWELL = 200; // ms of hover before it fires
const GROW = 1.12; // scale while winding up
const POP = 3; // scale/s kick when it fires
const SHAKE_HZ = 14;
const SHAKE_DEG = 6; // rattle amplitude reached at DWELL
// Springs: natural frequency (Hz) and damping ratio.
const SCALE_SPRING = { hz: 4, zeta: 0.5 };
const ANGLE_SPRING = { hz: SHAKE_HZ, zeta: 0.12 };

const spring = ({ hz, zeta }: { hz: number; zeta: number }) => {
  const w = 2 * Math.PI * hz;
  return { k: w * w, c: 2 * zeta * w };
};
const SK = spring(SCALE_SPRING);
const AK = spring(ANGLE_SPRING);

export default function KidnapWord({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const enter = useRef<() => void>(() => {});
  const leave = useRef<() => void>(() => {});

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let s = 1, vs = 0; // scale and its velocity (/s)
    let a = 0, va = 0; // angle (deg) and its velocity (deg/s)
    let target = 1;
    let windingSince = 0; // performance.now() the wind-up started; 0: not winding up
    let fired = false;
    let raf = 0, last = 0;

    // Tells the filter where: the word's centre on screen.
    const fire = () => {
      const r = el.getBoundingClientRect();
      window.dispatchEvent(new CustomEvent("v2-kidnap", { detail: { x: r.left + r.width / 2, y: r.top + r.height / 2 } }));
    };

    // Ends the wind-up: the rattle continues as a free spring from its
    // current angle and speed, so it rings down instead of stopping dead.
    const release = (now: number) => {
      const t = (now - windingSince) / 1000;
      const w = 2 * Math.PI * SHAKE_HZ;
      const amp = SHAKE_DEG * Math.min(1, t / (DWELL / 1000));
      a = amp * Math.sin(w * t);
      va = amp * w * Math.cos(w * t);
      windingSince = 0;
      target = 1;
    };

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;

      if (windingSince) {
        const t = (now - windingSince) / 1000;
        if (!fired && now - windingSince >= DWELL) {
          fired = true;
          release(now);
          vs += POP;
          fire();
        } else {
          const w = 2 * Math.PI * SHAKE_HZ;
          a = SHAKE_DEG * Math.min(1, t / (DWELL / 1000)) * Math.sin(w * t);
        }
      }
      if (!windingSince) {
        // Semi-implicit Euler, a few substeps: the angle spring is stiff.
        const steps = 4, h = dt / steps;
        for (let i = 0; i < steps; i++) {
          va += (-AK.k * a - AK.c * va) * h;
          a += va * h;
        }
      }
      for (let i = 0, h = dt / 4; i < 4; i++) {
        vs += (-SK.k * (s - target) - SK.c * vs) * h;
        s += vs * h;
      }

      el.style.scale = String(s);
      el.style.rotate = `${a}deg`;
      const resting =
        !windingSince && Math.abs(a) < 0.02 && Math.abs(va) < 0.5 && Math.abs(s - target) < 0.0005 && Math.abs(vs) < 0.005;
      if (resting) {
        el.style.scale = target === 1 ? "" : String(target);
        el.style.rotate = "";
        a = va = vs = 0;
        s = target;
        raf = 0;
        return;
      }
      raf = requestAnimationFrame(frame);
    };
    const run = () => {
      if (raf) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };

    let timer = 0;
    enter.current = () => {
      fired = false;
      if (reduce) {
        timer = window.setTimeout(fire, DWELL);
        return;
      }
      windingSince = performance.now();
      target = GROW;
      run();
    };
    leave.current = () => {
      window.clearTimeout(timer);
      if (reduce) return;
      if (windingSince) release(performance.now());
      target = 1;
      run();
    };

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, []);

  return (
    <span
      ref={ref}
      onPointerEnter={(e) => e.pointerType === "mouse" && enter.current()}
      onPointerLeave={(e) => e.pointerType === "mouse" && leave.current()}
      // Underlined (hoverable) only with a mouse and not at phone widths,
      // like the cursor controls under the intro.
      className="inline-block decoration-fg/40 decoration-dotted underline-offset-4 sm:[@media(hover:hover)_and_(pointer:fine)]:underline"
    >
      {children}
    </span>
  );
}
