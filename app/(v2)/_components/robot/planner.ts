// Path planning on a grid over the whole page (page coordinates: x across,
// y down from the top of the content).
//
// Obstacles (text, photos, videos) are grown by the robot's size so the
// robot can be treated as a point:
// - `solid`: grown by the robot's radius; the robot physically can't enter.
// - `blocked`: grown a little more; the planner keeps clear of it, so paths
//   don't scrape corners.
// A* runs 8-connected (no cutting between two blocked cells), then the path
// is shortened to the few waypoints the robot can see between ("string
// pulling"). No allocation per search: every buffer is reused.

import type { Rect } from "../particle-filter/mcl";

export const CELL = 8; // px

export class Planner {
  cols = 0;
  rows = 0;
  width = 0;
  height = 0;
  solid = new Uint8Array(0);
  blocked = new Uint8Array(0);
  private g = new Float32Array(0);
  private came = new Int32Array(0);
  private closed = new Uint8Array(0);
  private heap = new Int32Array(0);
  private heapF = new Float32Array(0);
  private heapSize = 0;
  private inHeap = new Uint8Array(0);

  build(width: number, height: number, rects: Rect[], radius: number, margin: number) {
    this.width = width;
    this.height = height;
    const cols = (this.cols = Math.ceil(width / CELL));
    const rows = (this.rows = Math.ceil(height / CELL));
    const n = cols * rows;
    if (this.solid.length !== n) {
      this.solid = new Uint8Array(n);
      this.blocked = new Uint8Array(n);
      this.g = new Float32Array(n);
      this.came = new Int32Array(n);
      this.closed = new Uint8Array(n);
      this.heap = new Int32Array(n);
      this.heapF = new Float32Array(n);
      this.inHeap = new Uint8Array(n);
    } else {
      this.solid.fill(0);
      this.blocked.fill(0);
    }
    const mark = (grid: Uint8Array, grow: number) => {
      for (const r of rects) {
        const x0 = Math.max(0, Math.floor((r.left - grow) / CELL));
        const x1 = Math.min(cols - 1, Math.floor((r.right + grow) / CELL));
        const y0 = Math.max(0, Math.floor((r.top - grow) / CELL));
        const y1 = Math.min(rows - 1, Math.floor((r.bottom + grow) / CELL));
        for (let y = y0; y <= y1; y++) grid.fill(1, y * cols + x0, y * cols + x1 + 1);
      }
      // The page edges are walls too.
      const edge = Math.ceil(grow / CELL);
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          if (x < edge || x >= cols - edge || y < edge || y >= rows - edge) grid[y * cols + x] = 1;
        }
      }
    };
    mark(this.solid, radius);
    mark(this.blocked, radius + margin);
  }

  private cellOf(x: number, y: number) {
    const cx = Math.min(this.cols - 1, Math.max(0, (x / CELL) | 0));
    const cy = Math.min(this.rows - 1, Math.max(0, (y / CELL) | 0));
    return cy * this.cols + cx;
  }

  isSolid(x: number, y: number) {
    return this.solid[this.cellOf(x, y)] === 1;
  }

  // Nearest cell the planner considers free, searching outward in rings: a
  // cursor over the middle of a big video is ~330px from open space. Only
  // runs when the goal (or start) is inside an obstacle.
  private nearestFree(c: number) {
    if (!this.blocked[c]) return c;
    const cx = c % this.cols, cy = (c / this.cols) | 0;
    const maxR = Math.max(this.cols, this.rows);
    // Square rings outward; once one has a free cell, a closer one (by real
    // distance) can still sit on rings out to r * sqrt(2), so finish those.
    let best = -1, bestD = Infinity, stopAt = maxR;
    for (let r = 1; r < stopAt; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const x = cx + dx, y = cy + dy;
          if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) continue;
          const i = y * this.cols + x;
          const d = dx * dx + dy * dy;
          if (!this.blocked[i] && d < bestD) {
            bestD = d;
            best = i;
          }
        }
      }
      if (best >= 0 && stopAt === maxR) stopAt = Math.min(maxR, Math.ceil(r * Math.SQRT2) + 1);
    }
    return best;
  }

  // Whether a straight drive from a to b stays clear (samples every half cell).
  lineFree(ax: number, ay: number, bx: number, by: number) {
    const len = Math.hypot(bx - ax, by - ay);
    const steps = Math.ceil(len / (CELL / 2));
    for (let s = 0; s <= steps; s++) {
      const t = steps ? s / steps : 0;
      if (this.blocked[this.cellOf(ax + (bx - ax) * t, ay + (by - ay) * t)]) return false;
    }
    return true;
  }

  // ---- binary heap on f, keyed by cell ----
  private push(i: number, f: number) {
    let k = this.heapSize++;
    const { heap, heapF } = this;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heapF[p] <= f) break;
      heap[k] = heap[p];
      heapF[k] = heapF[p];
      k = p;
    }
    heap[k] = i;
    heapF[k] = f;
    this.inHeap[i] = 1;
  }
  private pop() {
    const { heap, heapF } = this;
    const top = heap[0];
    const lastI = heap[--this.heapSize], lastF = heapF[this.heapSize];
    let k = 0;
    for (;;) {
      let c = 2 * k + 1;
      if (c >= this.heapSize) break;
      if (c + 1 < this.heapSize && heapF[c + 1] < heapF[c]) c++;
      if (heapF[c] >= lastF) break;
      heap[k] = heap[c];
      heapF[k] = heapF[c];
      k = c;
    }
    heap[k] = lastI;
    heapF[k] = lastF;
    this.inHeap[top] = 0;
    return top;
  }

  // A path from (sx, sy) to (gx, gy) as a flat [x0, y0, x1, y1, ...] list of
  // waypoints (start excluded), or null if there's no way through.
  plan(sx: number, sy: number, gx: number, gy: number): number[] | null {
    const { cols, rows, blocked, g, came, closed } = this;
    if (!cols) return null;
    const start = this.nearestFree(this.cellOf(sx, sy));
    const goal = this.nearestFree(this.cellOf(gx, gy));
    if (start < 0 || goal < 0) return null;
    const gxC = goal % cols, gyC = (goal / cols) | 0;
    const h = (i: number) => {
      const dx = Math.abs((i % cols) - gxC), dy = Math.abs(((i / cols) | 0) - gyC);
      return (dx + dy + (Math.SQRT2 - 2) * Math.min(dx, dy)) * CELL; // octile
    };
    g.fill(Infinity);
    closed.fill(0);
    this.inHeap.fill(0);
    this.heapSize = 0;
    g[start] = 0;
    came[start] = -1;
    this.push(start, h(start));
    let found = false;
    while (this.heapSize) {
      const cur = this.pop();
      if (cur === goal) {
        found = true;
        break;
      }
      if (closed[cur]) continue;
      closed[cur] = 1;
      const cx = cur % cols, cy = (cur / cols) | 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const x = cx + dx, y = cy + dy;
          if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
          const nb = y * cols + x;
          if (blocked[nb] || closed[nb]) continue;
          // No cutting a corner between two blocked cells.
          if (dx && dy && (blocked[cy * cols + x] || blocked[y * cols + cx])) continue;
          const cost = g[cur] + (dx && dy ? Math.SQRT2 : 1) * CELL;
          if (cost < g[nb]) {
            g[nb] = cost;
            came[nb] = cur;
            this.push(nb, cost + h(nb));
          }
        }
      }
    }
    if (!found) return null;

    // Cells back from the goal, as cell centres.
    const cells: number[] = [];
    for (let c = goal; c !== -1; c = came[c]) cells.push(c);
    cells.reverse();
    const px = (c: number) => (c % cols) * CELL + CELL / 2;
    const py = (c: number) => ((c / cols) | 0) * CELL + CELL / 2;

    // String pulling: from where we are, jump to the farthest waypoint still
    // in a clear straight line.
    const out: number[] = [];
    let ax = sx, ay = sy, i = 0;
    while (i < cells.length - 1) {
      let j = cells.length - 1;
      while (j > i + 1 && !this.lineFree(ax, ay, px(cells[j]), py(cells[j]))) j--;
      ax = px(cells[j]);
      ay = py(cells[j]);
      out.push(ax, ay);
      i = j;
    }
    // End at the actual goal if it's reachable in a straight line.
    if (this.lineFree(ax, ay, gx, gy)) out.push(gx, gy);
    return out;
  }
}
