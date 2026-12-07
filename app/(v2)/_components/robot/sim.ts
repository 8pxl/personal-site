// The robot's true physics: a two-wheeled (differential drive) robot with
// speed and acceleration limits and a little wheel slip. It can't drive into
// the planner's `solid` space; a blocked move is a bump (it stops).

import { gauss } from "../particle-filter/mcl";
import type { Planner } from "./planner";

export const RADIUS = 11; // px
export const MAX_SPEED = 240; // px/s
const ACCEL = 900; // px/s^2
export const MAX_TURN = 6; // rad/s
const TURN_ACCEL = 30; // rad/s^2
const SLIP = 0.04; // relative noise on what the wheels actually do

export class RobotSim {
  v = 0;
  w = 0;

  constructor(
    public x: number,
    public y: number,
    public th: number
  ) {}

  // Drives toward the commanded speeds for dt seconds. Returns how far it
  // actually moved and turned (what ideal wheel encoders would report).
  step(vCmd: number, wCmd: number, dt: number, planner: Planner) {
    const approach = (cur: number, target: number, rate: number) =>
      cur + Math.max(-rate * dt, Math.min(rate * dt, target - cur));
    this.v = approach(this.v, vCmd, ACCEL);
    this.w = approach(this.w, wCmd, TURN_ACCEL);

    const ds = this.v * dt * (1 + gauss() * SLIP);
    const dth = this.w * dt * (1 + gauss() * SLIP);
    const th = this.th + dth / 2;
    const nx = this.x + ds * Math.cos(th);
    const ny = this.y + ds * Math.sin(th);
    this.th += dth;
    if (planner.isSolid(nx, ny)) {
      // Bumped into something: no translation, and it loses its speed.
      this.v = 0;
      return { ds: 0, dth };
    }
    this.x = nx;
    this.y = ny;
    return { ds, dth };
  }
}
