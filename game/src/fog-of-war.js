// What the flame can see and what the player has mapped. Sight is cast tile by tile from the
// flame within its light radius and stops at walls; every tile seen once stays mapped (the map
// fills as you go), and a flare maps a wide circle through the stone at once.
import { T_FLOOR } from './config.js';
import { tileAt } from './maze-generator.js';

export function createFog(grid) {
  return {
    explored: new Uint8Array(grid.w * grid.h),
    visible: new Uint8Array(grid.w * grid.h),
    light: new Float32Array(grid.w * grid.h),
    visibleList: [],
    mappedRooms: 0,
  };
}

/** True when the straight line from (ax, ay) to (bx, by) crosses no wall between them. */
function lineOfSight(grid, ax, ay, bx, by) {
  let x = ax;
  let y = ay;
  const dx = Math.abs(bx - ax);
  const dy = Math.abs(by - ay);
  const sx = ax < bx ? 1 : -1;
  const sy = ay < by ? 1 : -1;
  let err = dx - dy;
  while (x !== bx || y !== by) {
    const e2 = err * 2;
    let nx = x;
    let ny = y;
    if (e2 > -dy) {
      err -= dy;
      nx += sx;
    }
    if (e2 < dx) {
      err += dx;
      ny += sy;
    }
    // A diagonal step squeezing between two walls is blocked.
    if (nx !== x && ny !== y && tileAt(grid, nx, y) !== T_FLOOR && tileAt(grid, x, ny) !== T_FLOOR) return false;
    x = nx;
    y = ny;
    if (x === bx && y === by) return true;
    if (tileAt(grid, x, y) !== T_FLOOR) return false;
  }
  return true;
}

function markExplored(fog, grid, i) {
  if (fog.explored[i]) return;
  fog.explored[i] = 1;
  const x = i % grid.w;
  const y = (i / grid.w) | 0;
  if (x % 2 === 1 && y % 2 === 1 && tileAt(grid, x, y) === T_FLOOR) fog.mappedRooms += 1;
}

/**
 * Recomputes the tiles in sight of the flame at (px, py) with `radius` tiles of light, maps them,
 * and stores each one's brightness (1 at the flame, fading to 0 at the radius) in fog.light.
 */
export function updateSight(fog, grid, px, py, radius) {
  for (const i of fog.visibleList) {
    fog.visible[i] = 0;
    fog.light[i] = 0;
  }
  fog.visibleList.length = 0;
  const r = Math.ceil(radius);
  const cx = Math.round(px);
  const cy = Math.round(py);
  for (let y = cy - r; y <= cy + r; y += 1) {
    for (let x = cx - r; x <= cx + r; x += 1) {
      if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) continue;
      const d = Math.hypot(x - px, y - py);
      if (d > radius + 0.5) continue;
      const solid = tileAt(grid, x, y) !== T_FLOOR;
      // A wall is seen when the floor beside it, on the flame's side, is in sight.
      let seen = false;
      if (!solid) seen = lineOfSight(grid, cx, cy, x, y);
      else {
        const stepX = Math.sign(cx - x);
        const stepY = Math.sign(cy - y);
        const candidates = [[x + stepX, y], [x, y + stepY], [x + stepX, y + stepY]];
        for (const [fx, fy] of candidates) {
          if ((fx === x && fy === y) || tileAt(grid, fx, fy) !== T_FLOOR) continue;
          if (lineOfSight(grid, cx, cy, fx, fy)) {
            seen = true;
            break;
          }
        }
        if (x === cx || y === cy) {
          if (!seen && Math.abs(x - cx) + Math.abs(y - cy) === 1) seen = true;
        }
      }
      if (!seen) continue;
      const i = y * grid.w + x;
      fog.visible[i] = 1;
      fog.light[i] = Math.max(0, 1 - Math.pow(d / (radius + 0.5), 1.7));
      fog.visibleList.push(i);
      markExplored(fog, grid, i);
    }
  }
}

/** A flare: maps every tile within `radius` of (cx, cy), walls or not. Returns how many were new. */
export function revealCircle(fog, grid, cx, cy, radius) {
  let fresh = 0;
  for (let y = Math.floor(cy - radius); y <= Math.ceil(cy + radius); y += 1) {
    for (let x = Math.floor(cx - radius); x <= Math.ceil(cx + radius); x += 1) {
      if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) continue;
      if (Math.hypot(x - cx, y - cy) > radius) continue;
      const i = y * grid.w + x;
      if (!fog.explored[i]) fresh += 1;
      markExplored(fog, grid, i);
    }
  }
  return fresh;
}

/** Share of the floor's rooms mapped so far, 0 to 1. */
export function mappedShare(fog, floor) {
  return fog.mappedRooms / floor.totalRooms;
}
