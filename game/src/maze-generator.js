// Carves the warren. A floor is a block grid (2*cols+1 by 2*rows+1 tiles): rooms sit on odd
// tiles, and carving a passage opens the wall tile between two rooms. A growing-tree carve
// (mostly newest-first, for long winding corridors, sometimes random, for side branches) makes a
// perfect maze; braiding then opens some dead ends into loops on the deeper floors.
import { T_BEDROCK, T_FLOOR, T_WALL } from './config.js';

export const DIRS = [
  { dx: 0, dy: -1, name: 'up' },
  { dx: 1, dy: 0, name: 'right' },
  { dx: 0, dy: 1, name: 'down' },
  { dx: -1, dy: 0, name: 'left' },
];

/** A solid grid of walls inside an unbreakable bedrock border. */
export function createGrid(cols, rows) {
  const w = cols * 2 + 1;
  const h = rows * 2 + 1;
  const tiles = new Uint8Array(w * h).fill(T_WALL);
  for (let x = 0; x < w; x += 1) {
    tiles[x] = T_BEDROCK;
    tiles[(h - 1) * w + x] = T_BEDROCK;
  }
  for (let y = 0; y < h; y += 1) {
    tiles[y * w] = T_BEDROCK;
    tiles[y * w + w - 1] = T_BEDROCK;
  }
  return { cols, rows, w, h, tiles };
}

export function tileAt(grid, x, y) {
  if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) return T_BEDROCK;
  return grid.tiles[y * grid.w + x];
}

export function isOpen(grid, x, y) {
  return tileAt(grid, x, y) === T_FLOOR;
}

export function setTile(grid, x, y, kind) {
  grid.tiles[y * grid.w + x] = kind;
}

/** Open neighbours of a floor tile, as [x, y] pairs. */
export function openNeighbours(grid, x, y) {
  const out = [];
  for (const d of DIRS) if (isOpen(grid, x + d.dx, y + d.dy)) out.push([x + d.dx, y + d.dy]);
  return out;
}

/** Growing-tree carve from a start room: newest-first most of the time, a random live room sometimes. */
export function carveMaze(grid, rng, startCol = 0, startRow = 0, newestBias = 0.78) {
  const seen = new Uint8Array(grid.cols * grid.rows);
  const live = [[startCol, startRow]];
  seen[startRow * grid.cols + startCol] = 1;
  setTile(grid, startCol * 2 + 1, startRow * 2 + 1, T_FLOOR);
  while (live.length > 0) {
    const index = rng.chance(newestBias) ? live.length - 1 : rng.int(live.length);
    const [c, r] = live[index];
    const options = [];
    for (const d of DIRS) {
      const nc = c + d.dx;
      const nr = r + d.dy;
      if (nc < 0 || nr < 0 || nc >= grid.cols || nr >= grid.rows) continue;
      if (seen[nr * grid.cols + nc]) continue;
      options.push([nc, nr, d]);
    }
    if (options.length === 0) {
      live.splice(index, 1);
      continue;
    }
    const [nc, nr, d] = rng.pick(options);
    seen[nr * grid.cols + nc] = 1;
    setTile(grid, c * 2 + 1 + d.dx, r * 2 + 1 + d.dy, T_FLOOR);
    setTile(grid, nc * 2 + 1, nr * 2 + 1, T_FLOOR);
    live.push([nc, nr]);
  }
}

/** Rooms with exactly one open side. */
export function findDeadEnds(grid) {
  const ends = [];
  for (let r = 0; r < grid.rows; r += 1) {
    for (let c = 0; c < grid.cols; c += 1) {
      const x = c * 2 + 1;
      const y = r * 2 + 1;
      if (openNeighbours(grid, x, y).length === 1) ends.push([x, y]);
    }
  }
  return ends;
}

/** Opens a share of dead ends into loops, preferring a wall that joins two dead ends. */
export function braidMaze(grid, rng, share) {
  if (share <= 0) return 0;
  const ends = rng.shuffle(findDeadEnds(grid));
  let opened = 0;
  for (const [x, y] of ends) {
    if (openNeighbours(grid, x, y).length !== 1) continue;
    if (!rng.chance(share)) continue;
    const walls = [];
    for (const d of DIRS) {
      const wx = x + d.dx;
      const wy = y + d.dy;
      const rx = x + d.dx * 2;
      const ry = y + d.dy * 2;
      if (tileAt(grid, wx, wy) !== T_WALL || !isOpen(grid, rx, ry)) continue;
      const score = openNeighbours(grid, rx, ry).length === 1 ? 2 : 1;
      walls.push({ wx, wy, score });
    }
    if (walls.length === 0) continue;
    walls.sort((a, b) => b.score - a.score);
    const best = walls[0].score;
    const chosen = rng.pick(walls.filter((w) => w.score === best));
    setTile(grid, chosen.wx, chosen.wy, T_FLOOR);
    opened += 1;
  }
  return opened;
}

/**
 * The cul-de-sac tiles: peel dead-end tiles away one layer at a time (never a tile in `keep`),
 * up to `depth` layers. What peels away is a pocket with nothing in it, which the renderer hangs
 * with cobwebs so a dead end can be felt coming before the flame reaches its back wall.
 */
export function findCulDeSacs(grid, keep, depth = 7) {
  const degree = new Int8Array(grid.w * grid.h);
  for (let y = 1; y < grid.h - 1; y += 1) {
    for (let x = 1; x < grid.w - 1; x += 1) {
      if (isOpen(grid, x, y)) degree[y * grid.w + x] = openNeighbours(grid, x, y).length;
    }
  }
  const pocket = new Uint8Array(grid.w * grid.h);
  let frontier = [];
  for (let y = 1; y < grid.h - 1; y += 1) {
    for (let x = 1; x < grid.w - 1; x += 1) {
      const i = y * grid.w + x;
      if (degree[i] === 1 && !keep.has(i)) frontier.push(i);
    }
  }
  for (let layer = 0; layer < depth && frontier.length > 0; layer += 1) {
    const next = [];
    for (const i of frontier) {
      if (pocket[i]) continue;
      pocket[i] = layer + 1;
      const x = i % grid.w;
      const y = (i / grid.w) | 0;
      for (const d of DIRS) {
        const j = (y + d.dy) * grid.w + (x + d.dx);
        if (!isOpen(grid, x + d.dx, y + d.dy) || pocket[j]) continue;
        degree[j] -= 1;
        if (degree[j] === 1 && !keep.has(j)) next.push(j);
      }
    }
    frontier = next;
  }
  return pocket;
}
