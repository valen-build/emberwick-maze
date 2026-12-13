// Builds one floor of a run from its seed and its row in FLOORS: carves the maze, puts the
// entrance and the Dawn Door far apart, guards the true route with rune gates whose keys wait in
// the stretch before each gate, scatters wax in dead ends (exploring one costs wax to win wax),
// links far corners with mirror pools and works out par, the fewest steps that clear the floor.
import {
  FLOORS, ITEM_EXIT, ITEM_FLARE, ITEM_GATE, ITEM_KEY, ITEM_PICK, ITEM_POOL, ITEM_WAX, RUNES, WAX_DROP, WAX_MAX,
} from './config.js';
import { braidMaze, carveMaze, createGrid, findCulDeSacs, findDeadEnds, isOpen, openNeighbours } from './maze-generator.js';
import { distanceField, isChokepoint, traceRoute } from './pathfinding.js';
import { createRng, floorSeed } from './rng.js';

/** Gate positions along the true route, as fractions of its length, by how many gates the floor has. */
const GATE_SPOTS = [[], [0.5], [0.38, 0.7], [0.3, 0.55, 0.78]];

function roomTiles(grid) {
  const rooms = [];
  for (let r = 0; r < grid.rows; r += 1) for (let c = 0; c < grid.cols; c += 1) rooms.push([c * 2 + 1, r * 2 + 1]);
  return rooms;
}

/** Picks the entrance in a corner room and the exit at the room farthest from it. */
function placeEntranceAndExit(grid, rng) {
  const corners = [
    [1, 1], [grid.w - 2, 1], [1, grid.h - 2], [grid.w - 2, grid.h - 2],
  ];
  const [sx, sy] = rng.pick(corners);
  const dist = distanceField(grid, sx, sy);
  let best = -1;
  let exit = [sx, sy];
  for (const [x, y] of roomTiles(grid)) {
    const d = dist[y * grid.w + x];
    const bonus = openNeighbours(grid, x, y).length === 1 ? 4 : 0;
    if (d + bonus > best) {
      best = d + bonus;
      exit = [x, y];
    }
  }
  return { start: [sx, sy], exit };
}

/**
 * Passage tiles (between two rooms) on the route that, shut, cut the entrance off from the exit,
 * at least MIN_GATE_GAP tiles apart, in the order the route meets them.
 */
const MIN_GATE_GAP = 8;

function chooseGateTiles(grid, route, count, start, exit) {
  const picked = [];
  for (const frac of GATE_SPOTS[count] ?? []) {
    const target = Math.floor(route.length * frac);
    let chosen = -1;
    for (let spread = 0; spread < route.length && chosen < 0; spread += 1) {
      for (const k of [target + spread, target - spread]) {
        if (k <= 2 || k >= route.length - 2) continue;
        if (picked.some((p) => Math.abs(p - k) < MIN_GATE_GAP)) continue;
        const [x, y] = route[k];
        if ((x + y) % 2 === 0) continue;
        if (!isChokepoint(grid, start[0], start[1], exit[0], exit[1], y * grid.w + x)) continue;
        chosen = k;
        break;
      }
    }
    if (chosen >= 0) picked.push(chosen);
  }
  return picked.sort((a, b) => a - b).map((k) => route[k][1] * grid.w + route[k][0]);
}

/**
 * The floor: grid, items by tile index, entrance, exit, shade spawns, cobweb pockets and par.
 * `floorIndex` is 0-based into FLOORS.
 */
export function buildFloor(runSeed, floorIndex) {
  const spec = FLOORS[floorIndex];
  const rng = createRng(floorSeed(runSeed, floorIndex));
  const grid = createGrid(spec.cols, spec.rows);
  carveMaze(grid, rng, rng.int(spec.cols), rng.int(spec.rows));
  braidMaze(grid, rng, spec.braid);

  const { start, exit } = placeEntranceAndExit(grid, rng);
  const startIndex = start[1] * grid.w + start[0];
  const exitIndex = exit[1] * grid.w + exit[0];
  const items = new Map();
  items.set(exitIndex, { kind: ITEM_EXIT });

  // Gates on the true route. Each key waits in the stretch the gates before it open up, never
  // behind its own gate: a dead end there if one is free, else any room there; a gate whose stretch
  // has no free room is left out, so every floor can be cleared.
  const route = traceRoute(grid, distanceField(grid, start[0], start[1]), exit[0], exit[1]);
  const gateTiles = chooseGateTiles(grid, route, spec.keys, start, exit);
  const occupied = (i) => items.has(i) || i === startIndex || gateTiles.includes(i);
  const regionFor = (k) => {
    const shut = new Set(gateTiles.slice(k));
    return distanceField(grid, start[0], start[1], (j) => shut.has(j));
  };
  const deadEnds = findDeadEnds(grid);
  const allRooms = roomTiles(grid);
  const keyTiles = [];
  for (let k = 0; k < gateTiles.length;) {
    const here = regionFor(k);
    const before = k > 0 ? regionFor(k - 1) : null;
    const pickFrom = (tiles, onlyNew) => {
      const options = [];
      for (const [x, y] of tiles) {
        const i = y * grid.w + x;
        if (here[i] < 0 || occupied(i)) continue;
        if (onlyNew && before && before[i] >= 0) continue;
        options.push({ i, d: here[i] });
      }
      options.sort((a, b) => b.d - a.d);
      return options.slice(0, Math.max(1, Math.ceil(options.length / 3)));
    };
    let options = pickFrom(deadEnds, true);
    if (options.length === 0) options = pickFrom(deadEnds, false);
    if (options.length === 0) options = pickFrom(allRooms, false);
    if (options.length === 0) {
      gateTiles.splice(k, 1);
      continue;
    }
    const { i } = rng.pick(options);
    items.set(i, { kind: ITEM_KEY, rune: k });
    keyTiles.push(i);
    k += 1;
  }
  gateTiles.forEach((i, k) => items.set(i, { kind: ITEM_GATE, rune: k, open: false }));

  // Mirror pools: pairs of dead ends far apart by foot, so a dead end can be a secret shortcut and
  // a pool never blocks a corridor.
  const jumps = new Map();
  const rooms = rng.shuffle(deadEnds.filter(([x, y]) => !occupied(y * grid.w + x)));
  for (let p = 0; p < spec.pools && rooms.length > 2; p += 1) {
    const a = rooms.pop();
    const ai = a[1] * grid.w + a[0];
    const fromA = distanceField(grid, a[0], a[1]);
    let bestB = null;
    let bestD = -1;
    for (const b of rooms) {
      const bi = b[1] * grid.w + b[0];
      if (occupied(bi) || Math.abs(b[0] - start[0]) + Math.abs(b[1] - start[1]) < 6) continue;
      const d = fromA[bi] + rng.int(8);
      if (d > bestD) {
        bestD = d;
        bestB = b;
      }
    }
    if (!bestB) break;
    const bi = bestB[1] * grid.w + bestB[0];
    rooms.splice(rooms.indexOf(bestB), 1);
    items.set(ai, { kind: ITEM_POOL, pair: bi, hue: p });
    items.set(bi, { kind: ITEM_POOL, pair: ai, hue: p });
    jumps.set(ai, bi);
    jumps.set(bi, ai);
  }

  // Par: entrance to each key in turn (its gate and the later ones shut), then on to the Dawn Door.
  let par = 0;
  let at = startIndex;
  for (let k = 0; k < keyTiles.length; k += 1) {
    const shut = new Set(gateTiles.slice(k));
    const d = distanceField(grid, at % grid.w, (at / grid.w) | 0, (j) => shut.has(j), jumps)[keyTiles[k]];
    if (d > 0) par += d;
    at = keyTiles[k];
  }
  par += Math.max(0, distanceField(grid, at % grid.w, (at / grid.w) | 0, null, jumps)[exitIndex]);

  // Wax: enough for a careful walker to wander about two and a half times par, set in dead ends so it costs a detour.
  const waxNeeded = Math.ceil((2.6 * par * spec.burn - WAX_MAX) / WAX_DROP);
  const waxCount = Math.max(spec.wax, waxNeeded);
  const fromStart = distanceField(grid, start[0], start[1]);
  const spare = rng.shuffle(deadEnds.map(([x, y]) => y * grid.w + x).filter((i) => !occupied(i) && fromStart[i] > 4));
  const extras = rng.shuffle(roomTiles(grid).map(([x, y]) => y * grid.w + x).filter((i) => !occupied(i) && fromStart[i] > 3));
  const placeOn = (kind) => {
    const i = spare.length > 0 ? spare.pop() : extras.pop();
    if (i === undefined) return;
    if (items.has(i)) return placeOn(kind);
    items.set(i, { kind });
  };
  for (let n = 0; n < spec.picks; n += 1) placeOn(ITEM_PICK);
  for (let n = 0; n < spec.flares; n += 1) placeOn(ITEM_FLARE);
  for (let n = 0; n < waxCount; n += 1) placeOn(ITEM_WAX);

  // Shades start far from the entrance, on corridor tiles.
  const shadeSpawns = [];
  const far = rng.shuffle(roomTiles(grid).map(([x, y]) => y * grid.w + x).filter((i) => fromStart[i] > 18 && !items.has(i)));
  for (let n = 0; n < spec.shades && far.length > 0; n += 1) shadeSpawns.push(far.pop());

  const keep = new Set([startIndex, ...items.keys()]);
  const pockets = findCulDeSacs(grid, keep, 6);

  return {
    index: floorIndex,
    spec,
    grid,
    items,
    start,
    exit,
    startIndex,
    exitIndex,
    gateTiles,
    keyTiles,
    jumps,
    shadeSpawns,
    pockets,
    par,
    runes: RUNES.slice(0, gateTiles.length),
    totalRooms: grid.cols * grid.rows,
    isOpen: (x, y) => isOpen(grid, x, y),
  };
}
