// Pure pursuit: steer toward a point a fixed distance ahead on the path, like
// a driver looking down the road. Runs on the robot's *estimated* pose, so
// when its belief is off it drives a little wrong and corrects as the
// particle filter catches up.

import { MAX_SPEED, MAX_TURN } from "./sim";

const LOOKAHEAD = 44; // px
const ARRIVE = 24; // px: close enough to stop
const SLOW_WITHIN = 90; // px: ease off approaching the goal
const PASSED = 14; // px: a waypoint this close counts as reached

export type Pose = { x: number; y: number; th: number };

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// Speeds to command, and whether it has arrived. `path` is a flat
// [x0, y0, x1, y1, ...] waypoint list; reached waypoints are removed from it.
export function purePursuit(pose: Pose, path: number[]) {
  while (path.length > 2 && Math.hypot(path[0] - pose.x, path[1] - pose.y) < PASSED) path.splice(0, 2);
  if (path.length < 2) return { v: 0, w: 0, arrived: true };
  const gx = path[path.length - 2], gy = path[path.length - 1];
  const toGoal = Math.hypot(gx - pose.x, gy - pose.y);
  if (toGoal < ARRIVE) return { v: 0, w: 0, arrived: true };

  // The look-ahead point: walk the path to the first point LOOKAHEAD away.
  let tx = gx, ty = gy;
  let ax = pose.x, ay = pose.y;
  let left = LOOKAHEAD;
  for (let i = 0; i < path.length; i += 2) {
    const seg = Math.hypot(path[i] - ax, path[i + 1] - ay);
    if (seg >= left) {
      const t = left / seg;
      tx = ax + (path[i] - ax) * t;
      ty = ay + (path[i + 1] - ay) * t;
      break;
    }
    left -= seg;
    ax = path[i];
    ay = path[i + 1];
  }

  const alpha = wrap(Math.atan2(ty - pose.y, tx - pose.x) - pose.th);
  // Facing well away: turn on the spot first.
  if (Math.abs(alpha) > 1.1) return { v: 0, w: Math.sign(alpha) * MAX_TURN, arrived: false };
  const v = MAX_SPEED * Math.min(1, toGoal / SLOW_WITHIN) * Math.cos(alpha);
  // Pure pursuit curvature, k = 2 sin(alpha) / L.
  const w = Math.max(-MAX_TURN, Math.min(MAX_TURN, v * ((2 * Math.sin(alpha)) / LOOKAHEAD) + 2 * alpha));
  return { v, w, arrived: false };
}
