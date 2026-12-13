// Shades: drifting knots of darkness on the deeper floors. They wander the loops, turn to hunt the
// flame once it lights them up nearby, and drink wax on contact. A flare scatters them.
import { ITEM_EXIT, ITEM_GATE } from './config.js';
import { DIRS, isOpen } from './maze-generator.js';

const HUNT_RANGE = 9;

export function createShades(floor, rng) {
  const speed = Math.max(0.3, 0.5 - floor.index * 0.03);
  return floor.shadeSpawns.map((i, n) => {
    const x = i % floor.grid.w;
    const y = (i / floor.grid.w) | 0;
    return { x, y, fromX: x, fromY: y, t: rng.next(), speed: speed + n * 0.02, stun: 0, home: i, dir: rng.int(4), hunting: false };
  });
}

/** May a shade step onto tile (x, y)? Not through a shut gate, not into the Dawn Door. */
function shadeCanEnter(state, x, y) {
  if (!isOpen(state.floor.grid, x, y)) return false;
  const item = state.floor.items.get(y * state.floor.grid.w + x);
  if (item && item.kind === ITEM_GATE && !item.open) return false;
  if (item && item.kind === ITEM_EXIT) return false;
  return true;
}

function chooseStep(state, shade, rng) {
  const grid = state.floor.grid;
  const here = shade.y * grid.w + shade.x;
  const toPlayer = state.playerDistance;
  shade.hunting = toPlayer !== null && toPlayer[here] >= 0 && toPlayer[here] <= HUNT_RANGE && state.fog.visible[here] === 1;
  if (shade.hunting) {
    for (const d of DIRS) {
      const nx = shade.x + d.dx;
      const ny = shade.y + d.dy;
      const j = ny * grid.w + nx;
      if (shadeCanEnter(state, nx, ny) && toPlayer[j] >= 0 && toPlayer[j] < toPlayer[here]) return [nx, ny];
    }
  }
  // Wander: keep going unless blocked, sometimes turn at a junction, never reverse unless stuck.
  const options = [];
  for (let k = 0; k < 4; k += 1) {
    const d = DIRS[k];
    if (k === (shade.dir + 2) % 4) continue;
    if (shadeCanEnter(state, shade.x + d.dx, shade.y + d.dy)) options.push(k);
  }
  let k;
  if (options.length === 0) k = (shade.dir + 2) % 4;
  else if (options.includes(shade.dir) && !rng.chance(0.3)) k = shade.dir;
  else k = rng.pick(options);
  const d = DIRS[k];
  if (!shadeCanEnter(state, shade.x + d.dx, shade.y + d.dy)) return [shade.x, shade.y];
  shade.dir = k;
  return [shade.x + d.dx, shade.y + d.dy];
}

/** Advances every shade by dt seconds. */
export function updateShades(state, dt, rng) {
  for (const shade of state.shades) {
    if (shade.stun > 0) {
      shade.stun = Math.max(0, shade.stun - dt);
      continue;
    }
    shade.t += dt / (shade.hunting ? shade.speed * 0.85 : shade.speed);
    if (shade.t < 1) continue;
    shade.t = 0;
    shade.fromX = shade.x;
    shade.fromY = shade.y;
    const [nx, ny] = chooseStep(state, shade, rng);
    shade.x = nx;
    shade.y = ny;
  }
}

/** Sends a shade back to its lair, dazed for `seconds`. */
export function banishShade(shade, grid, seconds) {
  shade.x = shade.home % grid.w;
  shade.y = (shade.home / grid.w) | 0;
  shade.fromX = shade.x;
  shade.fromY = shade.y;
  shade.t = 0;
  shade.stun = seconds;
  shade.hunting = false;
}

/** Where a shade is drawn: between the tile it left and the tile it is on. */
export function shadePosition(shade) {
  const k = Math.min(1, shade.t * 1.6);
  return [shade.fromX + (shade.x - shade.fromX) * k, shade.fromY + (shade.y - shade.fromY) * k];
}
