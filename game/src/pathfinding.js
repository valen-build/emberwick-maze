// Breadth-first searches over the block grid: distance fields for placing things and scoring par,
// a bridge test for where a gate truly bars the way, and the click-to-walk route the mouse asks for
// through tiles the player has already mapped.
import { DIRS, isOpen } from './maze-generator.js';

/**
 * Steps from (sx, sy) to every reachable floor tile; -1 where unreachable. `blocked(i)` may close
 * extra tiles (shut gates).
 */
export function distanceField(grid, sx, sy, blocked = null, jumps = null) {
  const dist = new Int32Array(grid.w * grid.h).fill(-1);
  const start = sy * grid.w + sx;
  if (!isOpen(grid, sx, sy)) return dist;
  const queue = new Int32Array(grid.w * grid.h * 2);
  let head = 0;
  let tail = 0;
  queue[tail++] = start;
  dist[start] = 0;
  while (head < tail) {
    const i = queue[head++];
    const x = i % grid.w;
    const y = (i / grid.w) | 0;
    for (const d of DIRS) {
      const nx = x + d.dx;
      const ny = y + d.dy;
      const j = ny * grid.w + nx;
      if (!isOpen(grid, nx, ny) || dist[j] !== -1) continue;
      if (blocked && blocked(j)) continue;
      dist[j] = dist[i] + 1;
      queue[tail++] = j;
      // A mirror pool carries the walker to its twin on the same step.
      const twin = jumps ? jumps.get(j) : undefined;
      if (twin !== undefined && dist[twin] === -1) {
        dist[twin] = dist[j];
        queue[tail++] = twin;
      }
    }
  }
  return dist;
}

/** Walks a distance field downhill from (tx, ty) back to its source: the shortest route, source first. */
export function traceRoute(grid, dist, tx, ty) {
  let i = ty * grid.w + tx;
  if (dist[i] < 0) return [];
  const route = [[tx, ty]];
  while (dist[i] > 0) {
    const x = i % grid.w;
    const y = (i / grid.w) | 0;
    let stepped = false;
    for (const d of DIRS) {
      const j = (y + d.dy) * grid.w + (x + d.dx);
      if (dist[j] === dist[i] - 1) {
        i = j;
        route.push([x + d.dx, y + d.dy]);
        stepped = true;
        break;
      }
    }
    if (!stepped) break;
  }
  return route.reverse();
}

/** True when shutting tile `cut` leaves no way from a to b: a tile a gate can truly guard. */
export function isChokepoint(grid, ax, ay, bx, by, cut, alsoBlocked = null) {
  const dist = distanceField(grid, ax, ay, (j) => j === cut || (alsoBlocked !== null && alsoBlocked(j)));
  return dist[by * grid.w + bx] < 0;
}

/**
 * The mouse's walk: the shortest route to (tx, ty) through mapped, passable tiles only, or null.
 * `passable(i)` says whether the player may step on tile i now (mapped, and not a shut gate).
 */
export function routeThroughKnown(grid, sx, sy, tx, ty, passable) {
  const target = ty * grid.w + tx;
  if (!passable(target)) return null;
  const dist = distanceField(grid, sx, sy, (j) => !passable(j));
  if (dist[target] < 0) return null;
  return traceRoute(grid, dist, tx, ty).slice(1);
}
