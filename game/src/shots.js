// The screenshot scenes behind ?shot=cover|map|tools|finish|title. Each one builds a real floor
// from the seed and plays the real rules forward with an autopilot (walk to a target by the
// shortest open way, pick up what lies there, use a tool where the scene asks), then freezes one
// frame, so every screenshot is the game's own render of a state the game can reach.
import { FLOORS, ITEM_GATE, ITEM_POOL, ITEM_WAX, TICK } from './config.js';
import { buildFloor } from './floor-builder.js';
import { createFloorState, tickFloor, toggleChalk, useFlare, usePick } from './floor-state.js';
import { mappedShare } from './fog-of-war.js';
import { DIRS, findDeadEnds, tileAt } from './maze-generator.js';
import { BURSTS, createParticles } from './particles.js';
import { distanceField, traceRoute } from './pathfinding.js';
import { drawWorld } from './render-maze.js';
import { drawHud } from './render-hud.js';
import { drawFloorClear, drawFullMap, drawTitle } from './render-screens.js';
import { createRunStats, recordFloor } from './run-stats.js';

const FROZEN_T = 12.4;

/**
 * Walks `route` (tile indices) one tile at a time with the real rules, stopping early when
 * `until()` holds, the route breaks (a pool or a snuff moved the flame) or the floor ends.
 */
function walk(state, route, maxSteps = Infinity, particles = null, until = null) {
  const grid = state.floor.grid;
  let taken = 0;
  for (const i of route) {
    if (state.status !== 'play' || taken >= maxSteps) break;
    if (until && until()) break;
    const p = state.player;
    const tx = i % grid.w;
    const ty = (i / grid.w) | 0;
    if (Math.abs(tx - p.x) + Math.abs(ty - p.y) !== 1) break;
    state.route = [[tx, ty]];
    const before = state.steps;
    let guard = 0;
    do {
      tickFloor(state, TICK, -1);
      if (particles) {
        for (const e of state.events) if (e.type === 'break' || e.type === 'flare') particles.burst(e.x, e.y, 40, BURSTS[e.type === 'break' ? 'stone' : 'flare']);
        particles.update(TICK);
      }
      guard += 1;
    } while ((state.player.t < 1 || state.route.length > 0) && state.status === 'play' && guard < 120);
    if (state.steps === before) break;
    taken += 1;
  }
  state.route = [];
}

/** The shortest way from the flame to tile `target`, through gates it holds keys for. */
function routeTo(state, target) {
  const grid = state.floor.grid;
  const p = state.player;
  const dist = distanceField(grid, p.x, p.y, (j) => {
    const it = state.floor.items.get(j);
    if (it === undefined || j === target) return false;
    if (it.kind === ITEM_POOL) return true;
    return it.kind === ITEM_GATE && !it.open && !state.keys.has(it.rune);
  });
  if (dist[target] < 0) return [];
  return traceRoute(grid, dist, target % grid.w, (target / grid.w) | 0).slice(1).map(([x, y]) => y * grid.w + x);
}

/** The nearest wax the flame can reach within 30 steps, or -1. */
function nearestWax(state) {
  const grid = state.floor.grid;
  const p = state.player;
  const dist = distanceField(grid, p.x, p.y, (j) => {
    const it = state.floor.items.get(j);
    return it !== undefined && it.kind === ITEM_GATE && !it.open && !state.keys.has(it.rune);
  });
  let best = -1;
  let bestD = 31;
  for (const [i, it] of state.floor.items) {
    if (it.kind === ITEM_WAX && dist[i] > 0 && dist[i] < bestD) {
      bestD = dist[i];
      best = i;
    }
  }
  return best;
}

/** Walks toward `target` a few steps at a time, detouring for wax when the flame runs low. */
function goTo(state, target, maxSteps = Infinity, particles = null, until = null) {
  const grid = state.floor.grid;
  let budget = maxSteps;
  for (let guard = 0; guard < 400 && state.status === 'play' && budget > 0; guard += 1) {
    if (until && until()) return;
    if (state.player.y * grid.w + state.player.x === target) return;
    const wax = nearestWax(state);
    if (wax >= 0 && (state.wax < 45 || routeTo(state, wax).length <= 6)) walk(state, routeTo(state, wax), Infinity, particles);
    const route = routeTo(state, target);
    if (route.length === 0) return;
    const before = state.steps;
    walk(state, route, Math.min(8, budget), particles, until);
    budget -= state.steps - before;
  }
}

/** Visits the k dead ends nearest the flame that it has not mapped yet: a curious explorer. */
function exploreNearby(state, k) {
  const grid = state.floor.grid;
  for (let n = 0; n < k; n += 1) {
    const p = state.player;
    const dist = distanceField(grid, p.x, p.y);
    let best = -1;
    let bestD = Infinity;
    for (const [x, y] of findDeadEnds(grid)) {
      const i = y * grid.w + x;
      if (state.fog.explored[i] && state.trail[i]) continue;
      if (dist[i] > 0 && dist[i] < bestD && !state.trail[i]) {
        bestD = dist[i];
        best = i;
      }
    }
    if (best < 0) return;
    goTo(state, best);
  }
}

/** Collects every rune in order and opens its gate, stopping after `upTo` runes. */
function fetchRunes(state, upTo) {
  const f = state.floor;
  for (let k = 0; k < Math.min(upTo, f.keyTiles.length); k += 1) {
    goTo(state, f.keyTiles[k]);
    goTo(state, f.gateTiles[k]);
  }
}

function freshRun(seed, floorIndex) {
  const floor = buildFloor(seed, floorIndex);
  const state = createFloorState(floor, { sparks: 3, picks: 1, flares: 1 });
  const run = createRunStats(seed);
  return { floor, state, run };
}

/** Faces the flame toward a breakable wall beside it, if one is there; returns whether it found one. */
function faceBreakableWall(state) {
  const grid = state.floor.grid;
  const p = state.player;
  for (let k = 0; k < 4; k += 1) {
    const d = DIRS[k];
    const wx = p.x + d.dx;
    const wy = p.y + d.dy;
    if (tileAt(grid, wx, wy) === 0 && (wx + wy) % 2 === 1 && tileAt(grid, wx + d.dx, wy + d.dy) === 1 && !state.fog.explored[(wy + d.dy) * grid.w + wx + d.dx]) {
      p.facing = k;
      return true;
    }
  }
  for (let k = 0; k < 4; k += 1) {
    const d = DIRS[k];
    const wx = p.x + d.dx;
    const wy = p.y + d.dy;
    if (tileAt(grid, wx, wy) === 0 && (wx + wy) % 2 === 1 && tileAt(grid, wx + d.dx, wy + d.dy) === 1) {
      p.facing = k;
      return true;
    }
  }
  return false;
}

/** Puts the first shade on a lit tile a few steps from the flame, hunting it, as one drifts in during play. */
function bringShadeClose(state) {
  const shade = state.shades[0];
  if (!shade) return;
  const grid = state.floor.grid;
  const p = state.player;
  const dist = distanceField(grid, p.x, p.y);
  let best = -1;
  for (const i of state.fog.visibleList) {
    if (grid.tiles[i] !== 1 || state.floor.items.has(i) || i === p.y * grid.w + p.x) continue;
    if (dist[i] >= 3 && dist[i] <= 5) {
      best = i;
      break;
    }
  }
  if (best < 0) return;
  shade.x = best % grid.w;
  shade.y = (best / grid.w) | 0;
  shade.fromX = shade.x;
  shade.fromY = shade.y;
  shade.t = 0.5;
  shade.hunting = true;
}

function sceneCover(seed, floorIndex = 4) {
  const { state, run } = freshRun(seed, floorIndex);
  run.totalTime = 412.6;
  const f = state.floor;
  exploreNearby(state, 1);
  fetchRunes(state, f.keyTiles.length);
  goTo(state, f.exitIndex, Infinity, null, () => state.seen.has(f.exitIndex) && routeTo(state, f.exitIndex).length <= 5);
  toggleChalk(state, state.player.y * f.grid.w + state.player.x);
  bringShadeClose(state);
  for (let k = 0; k < 2; k += 1) tickFloor(state, TICK, -1);
  state.events.length = 0;
  const toast = { text: 'The Dawn Door! It is marked on your map.', color: '#7dfbe0', life: 2, max: 2.6 };
  return {
    state,
    draw(ctx, r) {
      drawWorld(ctx, r, state, FROZEN_T, null);
      drawHud(ctx, state, run.totalTime, toast, FROZEN_T);
    },
  };
}

function sceneMap(seed, floorIndex = 5) {
  const { state, run } = freshRun(seed, floorIndex);
  run.totalTime = 655.2;
  const f = state.floor;
  exploreNearby(state, 2);
  const firstKey = f.keyTiles[0];
  if (firstKey !== undefined) goTo(state, firstKey, 20);
  useFlare(state);
  fetchRunes(state, f.keyTiles.length);
  goTo(state, f.exitIndex, Infinity, null, () => state.seen.has(f.exitIndex) && routeTo(state, f.exitIndex).length <= 6);
  const marks = [...state.fog.visibleList].filter((j) => f.grid.tiles[j] === 1 && (j % f.grid.w) % 2 === 1 && ((j / f.grid.w) | 0) % 2 === 1);
  if (marks.length > 0) toggleChalk(state, marks[0]);
  for (let k = 0; k < 30; k += 1) tickFloor(state, TICK, -1);
  state.events.length = 0;
  return {
    state,
    draw(ctx, r) {
      drawWorld(ctx, r, state, FROZEN_T, null);
      drawHud(ctx, state, run.totalTime, null, FROZEN_T);
      drawFullMap(ctx, state, FROZEN_T);
    },
  };
}

function sceneTools(seed, floorIndex = 3) {
  const { state, run } = freshRun(seed, floorIndex);
  run.totalTime = 301.9;
  const particles = createParticles(3);
  const f = state.floor;
  exploreNearby(state, 1);
  goTo(state, f.keyTiles[0] ?? f.exitIndex, 24);
  useFlare(state);
  goTo(state, f.keyTiles[0] ?? f.exitIndex, 3);
  for (let tries = 0; tries < 12 && !faceBreakableWall(state); tries += 1) goTo(state, f.keyTiles[0] ?? f.exitIndex, 1);
  usePick(state);
  for (const e of state.events) if (e.type === 'break') particles.burst(e.x, e.y, 46, BURSTS.stone);
  for (let k = 0; k < 10; k += 1) {
    particles.update(TICK);
    tickFloor(state, TICK, -1);
  }
  state.events.length = 0;
  const toast = { text: 'Crack! A new way through.', color: '#e9dccb', life: 2, max: 2.6 };
  return {
    state,
    draw(ctx, r) {
      drawWorld(ctx, r, state, FROZEN_T, particles);
      drawHud(ctx, state, run.totalTime, toast, FROZEN_T);
    },
  };
}

function sceneFinish(seed, floorIndex = 2) {
  const { state, run } = freshRun(seed, floorIndex);
  run.totalTime = 188.4;
  const f = state.floor;
  exploreNearby(state, 1);
  fetchRunes(state, 1);
  goTo(state, f.exitIndex);
  const row = recordFloor(run, state, mappedShare(state.fog, f));
  const particles = createParticles(5);
  particles.burst(f.exit[0], f.exit[1], 70, BURSTS.dawn);
  for (let k = 0; k < 20; k += 1) particles.update(TICK);
  return {
    draw(ctx, r) {
      drawWorld(ctx, r, state, FROZEN_T, particles);
      drawHud(ctx, state, run.totalTime - row.time, null, FROZEN_T);
      drawFloorClear(ctx, row, run, FROZEN_T, 2.6, [], false);
    },
  };
}

function sceneTitle(seed) {
  const floor = buildFloor(seed, 2);
  const state = createFloorState(floor, { sparks: 3, picks: 0, flares: 0 });
  state.fog.explored.fill(1);
  for (const i of floor.items.keys()) state.seen.add(i);
  state.shades = [];
  exploreNearby(state, 2);
  return {
    draw(ctx, r) {
      drawWorld(ctx, r, state, FROZEN_T, null);
      drawTitle(ctx, FROZEN_T, seed, { bestRunTime: 1534.2, bestStars: 14, runs: 3 });
    },
  };
}

const SCENES = { cover: sceneCover, map: sceneMap, tools: sceneTools, finish: sceneFinish, title: sceneTitle };

/** The named scene for `seed`, ready to draw; `floor` (1 to 6) stages it on another floor. */
export function stageShot(name, seed, floor = null) {
  const make = SCENES[name] ?? SCENES.cover;
  if (floor !== null && floor >= 1 && floor <= FLOORS.length) return make(seed, floor - 1);
  return make(seed);
}
