// The rules of one floor in play: the flame glides tile to tile, every step burns wax and is
// counted, the floor clock runs, keys open their gates, mirror pools carry the flame across, the
// pick breaks a wall and the flare maps a wide circle. Running out of wax snuffs the flame: a
// spark is lost, the clock takes a penalty and the flame rekindles at the last gate it opened.
import {
  ITEM_EXIT, ITEM_FLARE, ITEM_GATE, ITEM_KEY, ITEM_PICK, ITEM_POOL, ITEM_WAX, LIGHT_MIN, RUNES, SNUFF_PENALTY,
  STEP_SECONDS, T_FLOOR, T_WALL, WAX_DROP, WAX_MAX, WAX_RESPAWN,
} from './config.js';
import { createFog, revealCircle, updateSight } from './fog-of-war.js';
import { DIRS, findCulDeSacs, setTile, tileAt } from './maze-generator.js';
import { distanceField, routeThroughKnown } from './pathfinding.js';
import { createRng } from './rng.js';
import { banishShade, createShades, updateShades } from './shades.js';

const IDLE_BURN_PER_SECOND = 0.12;
const SHADE_DRAIN = 15;
const FLARE_RADIUS = 8.5;
const FLARE_SECONDS = 5;

/** A fresh floor in play. `carry` brings sparks, picks and flares down from the floor above. */
export function createFloorState(floor, carry) {
  const [sx, sy] = floor.start;
  const state = {
    floor,
    fog: createFog(floor.grid),
    rng: createRng(floor.index * 7919 + 17),
    clock: 0,
    steps: 0,
    wax: WAX_MAX,
    sparks: carry.sparks,
    picks: carry.picks,
    flares: carry.flares,
    keys: new Set(),
    chalk: new Set(),
    trail: new Uint8Array(floor.grid.w * floor.grid.h),
    seen: new Set(),
    player: { x: sx, y: sy, fromX: sx, fromY: sy, t: 1, facing: 2, bump: 0 },
    buffered: -1,
    route: [],
    shades: [],
    flareLights: [],
    playerDistance: null,
    events: [],
    status: 'play',
    snuffs: 0,
    penalty: 0,
    checkpoint: [floor.start[0], floor.start[1]],
    wallsBroken: 0,
    flaresLit: 0,
    waxFound: 0,
    bites: 0,
    broken: new Set(),
    hurt: 0,
    lightRadius: floor.spec.light,
  };
  state.shades = createShades(floor, state.rng);
  state.trail[floor.startIndex] = 1;
  refreshSight(state);
  state.playerDistance = distanceField(floor.grid, sx, sy);
  return state;
}

function emit(state, type, x, y, text = '') {
  state.events.push({ type, x, y, text });
}

/** Light radius in tiles: the more wax, the farther the flame reaches; a lit flare adds more. */
export function currentLightRadius(state) {
  const spec = state.floor.spec;
  return LIGHT_MIN + (spec.light - LIGHT_MIN) * Math.sqrt(Math.max(0, state.wax) / WAX_MAX);
}

/** The flame's drawn position, gliding between the tile it left and the one it is entering. */
export function playerPosition(state) {
  const p = state.player;
  const k = p.t >= 1 ? 1 : 1 - (1 - p.t) * (1 - p.t);
  return [p.fromX + (p.x - p.fromX) * k, p.fromY + (p.y - p.fromY) * k];
}

function refreshSight(state) {
  const [px, py] = playerPosition(state);
  state.lightRadius = currentLightRadius(state);
  updateSight(state.fog, state.floor.grid, px, py, state.lightRadius);
  for (const i of state.fog.visibleList) {
    if (state.floor.items.has(i) && !state.seen.has(i)) {
      state.seen.add(i);
      const item = state.floor.items.get(i);
      if (item.kind === ITEM_EXIT) emit(state, 'spotExit', i % state.floor.grid.w, (i / state.floor.grid.w) | 0, 'The Dawn Door! It is marked on your map.');
    }
  }
}

/** Can the flame step onto (x, y) right now? Opens a gate when the matching rune is held. */
function tryEnter(state, x, y) {
  const grid = state.floor.grid;
  if (tileAt(grid, x, y) !== T_FLOOR) return false;
  const item = state.floor.items.get(y * grid.w + x);
  if (item && item.kind === ITEM_GATE && !item.open) {
    if (state.keys.has(item.rune)) {
      item.open = true;
      state.keys.delete(item.rune);
      state.checkpoint = [x, y];
      emit(state, 'gate', x, y, `The ${RUNES[item.rune].name} gate grinds open. A rekindling point.`);
      return true;
    }
    if (state.player.bump <= 0) emit(state, 'locked', x, y, `Sealed by the ${RUNES[item.rune].name}. Find its key.`);
    return false;
  }
  return true;
}

/** Starts a step in direction k (0 up, 1 right, 2 down, 3 left). Returns whether the flame moved. */
export function startStep(state, k) {
  const p = state.player;
  p.facing = k;
  const nx = p.x + DIRS[k].dx;
  const ny = p.y + DIRS[k].dy;
  if (!tryEnter(state, nx, ny)) {
    p.bump = 1;
    return false;
  }
  p.fromX = p.x;
  p.fromY = p.y;
  p.x = nx;
  p.y = ny;
  p.t = 0;
  return true;
}

function snuff(state) {
  state.snuffs += 1;
  state.sparks -= 1;
  state.penalty += SNUFF_PENALTY;
  const [sx, sy] = state.checkpoint;
  const where = sx === state.floor.start[0] && sy === state.floor.start[1] ? 'the entrance' : 'the last gate';
  emit(state, 'snuff', state.player.x, state.player.y, state.sparks > 0 ? `Snuffed! +${SNUFF_PENALTY}s. Rekindled at ${where}.` : 'Snuffed for good.');
  if (state.sparks <= 0) {
    state.status = 'dead';
    state.wax = 0;
    return;
  }
  state.player = { x: sx, y: sy, fromX: sx, fromY: sy, t: 1, facing: 2, bump: 0 };
  state.route = [];
  state.wax = WAX_RESPAWN;
  state.playerDistance = distanceField(state.floor.grid, sx, sy);
}

function burn(state, amount) {
  state.wax -= amount;
  if (state.wax <= 0) snuff(state);
}

/** Everything that happens as the flame settles on a tile. */
function arrive(state) {
  const grid = state.floor.grid;
  const p = state.player;
  let i = p.y * grid.w + p.x;
  state.steps += 1;
  state.trail[i] = Math.min(255, state.trail[i] + 1);
  const item = state.floor.items.get(i);
  if (item) {
    if (item.kind === ITEM_WAX) {
      state.floor.items.delete(i);
      state.wax = Math.min(WAX_MAX, state.wax + WAX_DROP);
      state.waxFound += 1;
      emit(state, 'wax', p.x, p.y, `Wax +${WAX_DROP}`);
    } else if (item.kind === ITEM_PICK) {
      state.floor.items.delete(i);
      state.picks += 1;
      emit(state, 'tool', p.x, p.y, 'A Pick! Face a wall and press E to break through.');
    } else if (item.kind === ITEM_FLARE) {
      state.floor.items.delete(i);
      state.flares += 1;
      emit(state, 'tool', p.x, p.y, 'A Flare! Press F to map the dark around you.');
    } else if (item.kind === ITEM_KEY) {
      state.floor.items.delete(i);
      state.keys.add(item.rune);
      emit(state, 'key', p.x, p.y, `${RUNES[item.rune].name} found. Its gate will open for you.`);
    } else if (item.kind === ITEM_POOL) {
      const twin = item.pair;
      p.x = twin % grid.w;
      p.y = (twin / grid.w) | 0;
      p.fromX = p.x;
      p.fromY = p.y;
      i = twin;
      state.trail[i] = Math.min(255, state.trail[i] + 1);
      state.route = [];
      emit(state, 'pool', p.x, p.y, 'The mirror pool carries you across the warren.');
    } else if (item.kind === ITEM_EXIT) {
      state.status = 'cleared';
      emit(state, 'exit', p.x, p.y, 'Dawn!');
      return;
    }
  }
  burn(state, state.floor.spec.burn);
  if (state.status !== 'play') return;
  state.playerDistance = distanceField(grid, p.x, p.y, (j) => {
    const it = state.floor.items.get(j);
    return it !== undefined && it.kind === ITEM_GATE && !it.open;
  });
}

/** The pick: breaks the wall the flame faces, if it is a wall between two passages. */
export function usePick(state) {
  const p = state.player;
  if (p.t < 1) return false;
  const grid = state.floor.grid;
  const d = DIRS[p.facing];
  const wx = p.x + d.dx;
  const wy = p.y + d.dy;
  if (state.picks <= 0) {
    emit(state, 'denied', wx, wy, 'No pick. Look for one in the dead ends.');
    return false;
  }
  const kind = tileAt(grid, wx, wy);
  const beyond = tileAt(grid, wx + d.dx, wy + d.dy);
  if (kind !== T_WALL || (wx + wy) % 2 === 0 || beyond !== T_FLOOR) {
    emit(state, 'denied', wx, wy, kind === T_FLOOR ? 'Nothing to break: the way is open.' : 'Too thick here. Face a thin wall between two passages.');
    return false;
  }
  setTile(grid, wx, wy, T_FLOOR);
  state.broken.add(wy * grid.w + wx);
  state.picks -= 1;
  state.wallsBroken += 1;
  const keep = new Set([state.floor.startIndex, ...state.floor.items.keys()]);
  state.floor.pockets = findCulDeSacs(grid, keep, 6);
  emit(state, 'break', wx, wy, 'Crack! A new way through.');
  refreshSight(state);
  return true;
}

/** The flare: maps a wide circle through the stone and scatters the shades in it. */
export function useFlare(state) {
  const p = state.player;
  if (state.flares <= 0) {
    emit(state, 'denied', p.x, p.y, 'No flares left.');
    return false;
  }
  state.flares -= 1;
  state.flaresLit += 1;
  revealCircle(state.fog, state.floor.grid, p.x, p.y, FLARE_RADIUS);
  state.flareLights.push({ x: p.x, y: p.y, life: FLARE_SECONDS, max: FLARE_SECONDS });
  for (const shade of state.shades) {
    if (Math.hypot(shade.x - p.x, shade.y - p.y) <= FLARE_RADIUS) banishShade(shade, state.floor.grid, 4);
  }
  for (const i of state.floor.items.keys()) {
    const x = i % state.floor.grid.w;
    const y = (i / state.floor.grid.w) | 0;
    if (Math.hypot(x - p.x, y - p.y) <= FLARE_RADIUS) state.seen.add(i);
  }
  emit(state, 'flare', p.x, p.y, 'The flare blazes: the dark around you is mapped.');
  return true;
}

/** Chalk: marks or clears a mapped floor tile, free, to remember a choice. */
export function toggleChalk(state, i) {
  if (!state.fog.explored[i] || state.floor.grid.tiles[i] !== T_FLOOR) return false;
  if (state.chalk.has(i)) state.chalk.delete(i);
  else state.chalk.add(i);
  emit(state, 'chalk', i % state.floor.grid.w, (i / state.floor.grid.w) | 0);
  return true;
}

/** The mouse's walk: plan a route through mapped tiles to tile i. */
export function planRoute(state, i) {
  const grid = state.floor.grid;
  const p = state.player;
  const passable = (j) => {
    if (!state.fog.explored[j] || grid.tiles[j] !== T_FLOOR) return false;
    const it = state.floor.items.get(j);
    if (it && it.kind === ITEM_GATE && !it.open && !state.keys.has(it.rune)) return false;
    if (it && it.kind === ITEM_POOL && j !== i) return false;
    return true;
  };
  const route = routeThroughKnown(grid, p.x, p.y, i % grid.w, (i / grid.w) | 0, passable);
  state.route = route ?? [];
  return route !== null;
}

/**
 * Advances the floor by dt seconds. `heldDir` is the direction key held (-1 for none).
 */
export function tickFloor(state, dt, heldDir) {
  if (state.status !== 'play') return;
  state.clock += dt;
  const p = state.player;
  p.bump = Math.max(0, p.bump - dt * 6);
  state.hurt = Math.max(0, state.hurt - dt * 2);
  if (p.t < 1) {
    p.t = Math.min(1, p.t + dt / STEP_SECONDS);
    if (p.t >= 1) arrive(state);
  }
  if (state.status !== 'play') return;
  if (p.t >= 1) {
    let k = -1;
    if (state.buffered >= 0) {
      k = state.buffered;
      state.buffered = -1;
      state.route = [];
    } else if (heldDir >= 0) {
      k = heldDir;
      state.route = [];
    } else if (state.route.length > 0) {
      const [nx, ny] = state.route.shift();
      k = DIRS.findIndex((d) => d.dx === nx - p.x && d.dy === ny - p.y);
      if (k < 0) state.route = [];
    }
    if (k >= 0 && !startStep(state, k)) state.route = [];
  }
  burn(state, IDLE_BURN_PER_SECOND * dt);
  if (state.status !== 'play') return;
  updateShades(state, dt, state.rng);
  for (const shade of state.shades) {
    if (shade.stun > 0) continue;
    if (shade.x === p.x && shade.y === p.y) {
      banishShade(shade, state.floor.grid, 4);
      state.hurt = 1;
      state.bites += 1;
      emit(state, 'drain', p.x, p.y, `A shade drinks your wax! -${SHADE_DRAIN}`);
      burn(state, SHADE_DRAIN);
      if (state.status !== 'play') return;
    }
  }
  for (const f of state.flareLights) f.life -= dt;
  state.flareLights = state.flareLights.filter((f) => f.life > 0);
  refreshSight(state);
}

/** Queues a direction pressed mid-step so a quick tap is never lost. */
export function bufferStep(state, k) {
  if (state.player.t >= 1) {
    state.route = [];
    startStep(state, k);
  } else state.buffered = k;
}

/** Floor time with penalties, in seconds. */
export function floorTime(state) {
  return state.clock + state.penalty;
}
