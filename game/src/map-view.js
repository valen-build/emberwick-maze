// The map that fills as you go: every tile the flame has seen, drawn small, with the trail walked,
// chalk marks, the things found and, once spotted, the Dawn Door. The same drawing serves the
// corner minimap and the full map (M).
import { ITEM_EXIT, ITEM_FLARE, ITEM_GATE, ITEM_KEY, ITEM_PICK, ITEM_POOL, ITEM_WAX, PALETTE, RUNES, T_FLOOR } from './config.js';
import { playerPosition } from './floor-state.js';

/** Where the map of `state` lands inside a box: its scale and top-left corner. */
export function mapLayout(state, x, y, w, h) {
  const grid = state.floor.grid;
  const s = Math.min(w / grid.w, h / grid.h, 16);
  return { s, ox: x + (w - grid.w * s) / 2, oy: y + (h - grid.h * s) / 2 };
}

/** Draws the mapped part of the floor into the box (x, y, w, h). Returns the layout used. */
export function drawMap(ctx, state, x, y, w, h, t, detailed = false) {
  const grid = state.floor.grid;
  const fog = state.fog;
  const { s, ox, oy } = mapLayout(state, x, y, w, h);
  ctx.fillStyle = 'rgba(255,255,255,0.025)';
  ctx.fillRect(ox, oy, grid.w * s, grid.h * s);
  for (let ty = 0; ty < grid.h; ty += 1) {
    for (let tx = 0; tx < grid.w; tx += 1) {
      const i = ty * grid.w + tx;
      if (!fog.explored[i]) continue;
      const open = grid.tiles[i] === T_FLOOR;
      if (open) {
        ctx.fillStyle = state.trail[i] ? '#c99a6a' : fog.visible[i] ? '#d9d2e6' : '#8f88a3';
      } else ctx.fillStyle = '#2b2436';
      ctx.fillRect(ox + tx * s, oy + ty * s, Math.ceil(s), Math.ceil(s));
    }
  }
  const dot = (tx, ty, color, size) => {
    ctx.fillStyle = color;
    ctx.fillRect(ox + (tx + 0.5) * s - size / 2, oy + (ty + 0.5) * s - size / 2, size, size);
  };
  const mark = Math.max(3, s * 1.1);
  for (const i of state.chalk) dot(i % grid.w, (i / grid.w) | 0, PALETTE.chalk, mark);
  for (const i of state.seen) {
    const item = state.floor.items.get(i);
    if (!item) continue;
    const tx = i % grid.w;
    const ty = (i / grid.w) | 0;
    if (item.kind === ITEM_KEY) dot(tx, ty, RUNES[item.rune].color, mark * 1.4);
    else if (item.kind === ITEM_GATE && !item.open) dot(tx, ty, RUNES[item.rune].color, mark);
    else if (item.kind === ITEM_POOL) dot(tx, ty, '#b9a6ff', mark * 1.2);
    else if (item.kind === ITEM_WAX && detailed) dot(tx, ty, PALETTE.wax, mark);
    else if ((item.kind === ITEM_PICK || item.kind === ITEM_FLARE) && detailed) dot(tx, ty, '#ff9b6b', mark);
  }
  if (state.seen.has(state.floor.exitIndex)) {
    const [ex, ey] = state.floor.exit;
    const pulse = 1 + Math.sin(t * 5) * 0.25;
    const size = Math.max(7, s * 2.2) * pulse;
    ctx.fillStyle = 'rgba(125,251,224,0.3)';
    ctx.beginPath();
    ctx.arc(ox + (ex + 0.5) * s, oy + (ey + 0.5) * s, size, 0, Math.PI * 2);
    ctx.fill();
    dot(ex, ey, PALETTE.exit, Math.max(5, s * 1.6));
    if (detailed || s >= 3) {
      ctx.font = `bold ${detailed ? 14 : 10}px "Trebuchet MS", "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.exit;
      ctx.fillText('EXIT', ox + (ex + 0.5) * s, oy + ey * s - size * 0.6);
    }
  }
  const [sx, sy] = state.floor.start;
  dot(sx, sy, 'rgba(255,255,255,0.5)', mark);
  const [px, py] = playerPosition(state);
  ctx.fillStyle = 'rgba(255,170,70,0.35)';
  ctx.beginPath();
  ctx.arc(ox + (px + 0.5) * s, oy + (py + 0.5) * s, Math.max(5, s * 2), 0, Math.PI * 2);
  ctx.fill();
  dot(px, py, PALETTE.flame, Math.max(4, s * 1.5));
  return { s, ox, oy };
}

/** Which tile of the floor a point inside a drawn map falls on, or -1. */
export function tileAtMapPoint(state, layout, x, y) {
  const grid = state.floor.grid;
  const tx = Math.floor((x - layout.ox) / layout.s);
  const ty = Math.floor((y - layout.oy) / layout.s);
  if (tx < 0 || ty < 0 || tx >= grid.w || ty >= grid.h) return -1;
  return ty * grid.w + tx;
}
