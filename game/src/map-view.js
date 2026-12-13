// The map that fills as you go, drawn like a surveyor's sheet: every corridor the flame has seen
// as a pale stroke, the way it has walked as a glowing ember line on top, and icons for what it
// found: runes and their gates, mirror pools, wax, tools, chalk, the flame itself and, once
// spotted, the Dawn Door. The same drawing serves the corner minimap and the full map (M).
import { ITEM_EXIT, ITEM_FLARE, ITEM_GATE, ITEM_KEY, ITEM_PICK, ITEM_POOL, ITEM_WAX, PALETTE, RUNES, T_FLOOR } from './config.js';
import { playerPosition } from './floor-state.js';
import { drawDawnDoor, drawFlame } from './render-maze.js';

/** Where the map of `state` lands inside a box: its scale and top-left corner. */
export function mapLayout(state, x, y, w, h) {
  const grid = state.floor.grid;
  const s = Math.min(w / grid.w, h / grid.h, 16);
  return { s, ox: x + (w - grid.w * s) / 2, oy: y + (h - grid.h * s) / 2 };
}

/** Strokes every link between two neighbouring tiles that `keep(i, j)` accepts. */
function strokeLinks(ctx, grid, s, ox, oy, keep) {
  ctx.beginPath();
  for (let ty = 1; ty < grid.h - 1; ty += 1) {
    for (let tx = 1; tx < grid.w - 1; tx += 1) {
      const i = ty * grid.w + tx;
      if (grid.tiles[i] !== T_FLOOR) continue;
      const cx = ox + (tx + 0.5) * s;
      const cy = oy + (ty + 0.5) * s;
      let linked = false;
      for (const j of [i + 1, i + grid.w]) {
        if (grid.tiles[j] !== T_FLOOR || !keep(i, j)) continue;
        ctx.moveTo(cx, cy);
        ctx.lineTo(ox + ((j % grid.w) + 0.5) * s, oy + (((j / grid.w) | 0) + 0.5) * s);
        linked = true;
      }
      if (!linked && keep(i, i)) {
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + 0.01, cy);
      }
    }
  }
  ctx.stroke();
}

function diamond(ctx, x, y, r, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r * 0.8, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r * 0.8, y);
  ctx.closePath();
  ctx.fill();
}

/** Draws the mapped part of the floor into the box (x, y, w, h). Returns the layout used. */
export function drawMap(ctx, state, x, y, w, h, t, detailed = false) {
  const grid = state.floor.grid;
  const fog = state.fog;
  const { s, ox, oy } = mapLayout(state, x, y, w, h);
  const W = grid.w * s;
  const H = grid.h * s;
  ctx.save();
  ctx.fillStyle = 'rgba(30,26,46,0.55)';
  ctx.fillRect(ox, oy, W, H);
  // Faint survey grid, one line per room.
  ctx.strokeStyle = 'rgba(160,150,200,0.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = 1; k < grid.w; k += 2) {
    ctx.moveTo(ox + k * s + s / 2, oy);
    ctx.lineTo(ox + k * s + s / 2, oy + H);
  }
  for (let k = 1; k < grid.h; k += 2) {
    ctx.moveTo(ox, oy + k * s + s / 2);
    ctx.lineTo(ox + W, oy + k * s + s / 2);
  }
  ctx.stroke();

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const seenLink = (i, j) => fog.explored[i] && fog.explored[j];
  ctx.strokeStyle = '#5d5873';
  ctx.lineWidth = Math.max(2, s * 0.95);
  strokeLinks(ctx, grid, s, ox, oy, seenLink);
  ctx.strokeStyle = '#9d97b6';
  ctx.lineWidth = Math.max(1.5, s * 0.62);
  strokeLinks(ctx, grid, s, ox, oy, seenLink);
  const walkedLink = (i, j) => state.trail[i] > 0 && state.trail[j] > 0;
  ctx.shadowColor = 'rgba(255,170,70,0.9)';
  ctx.shadowBlur = detailed ? 8 : 4;
  ctx.strokeStyle = '#ffb347';
  ctx.lineWidth = Math.max(1.2, s * 0.32);
  strokeLinks(ctx, grid, s, ox, oy, walkedLink);
  ctx.shadowBlur = 0;

  const at = (i) => [ox + ((i % grid.w) + 0.5) * s, oy + (((i / grid.w) | 0) + 0.5) * s];
  const mark = Math.max(3, s * 0.75);
  for (const i of state.chalk) {
    const [cx, cy] = at(i);
    ctx.strokeStyle = PALETTE.chalk;
    ctx.lineWidth = Math.max(1.5, s * 0.22);
    ctx.beginPath();
    ctx.moveTo(cx - mark, cy - mark);
    ctx.lineTo(cx + mark, cy + mark);
    ctx.moveTo(cx + mark, cy - mark);
    ctx.lineTo(cx - mark, cy + mark);
    ctx.stroke();
  }
  for (const i of state.seen) {
    const item = state.floor.items.get(i);
    if (!item) continue;
    const [cx, cy] = at(i);
    if (item.kind === ITEM_KEY) diamond(ctx, cx, cy, mark * 1.5, RUNES[item.rune].color);
    else if (item.kind === ITEM_GATE) {
      if (item.open) {
        // An opened gate keeps its rune colour as an empty frame.
        ctx.strokeStyle = RUNES[item.rune].color;
        ctx.lineWidth = Math.max(1.5, s * 0.2);
        ctx.strokeRect(cx - mark * 1.1, cy - mark * 1.1, mark * 2.2, mark * 2.2);
      } else {
        ctx.fillStyle = RUNES[item.rune].color;
        ctx.fillRect(cx - mark * 1.2, cy - mark * 1.2, mark * 2.4, mark * 2.4);
        ctx.fillStyle = '#16121e';
        ctx.fillRect(cx - mark * 0.4, cy - mark * 1.2, mark * 0.8, mark * 2.4);
      }
    } else if (item.kind === ITEM_POOL) {
      ctx.strokeStyle = '#c9b8ff';
      ctx.lineWidth = Math.max(1.5, s * 0.25);
      ctx.beginPath();
      ctx.arc(cx, cy, mark * 1.2, 0, Math.PI * 2);
      ctx.stroke();
    } else if (item.kind === ITEM_WAX) {
      ctx.fillStyle = PALETTE.wax;
      ctx.beginPath();
      ctx.arc(cx, cy, mark * 0.7, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === ITEM_PICK || item.kind === ITEM_FLARE) {
      ctx.fillStyle = '#ff9b6b';
      ctx.fillRect(cx - mark * 0.7, cy - mark * 0.7, mark * 1.4, mark * 1.4);
    }
  }
  const [sx, sy] = at(state.floor.startIndex);
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(sx - mark, sy - mark, mark * 2, mark * 2);
  if (state.seen.has(state.floor.exitIndex)) {
    const [ex, ey] = at(state.floor.exitIndex);
    const glow = ctx.createRadialGradient(ex, ey, 1, ex, ey, Math.max(14, s * 4));
    glow.addColorStop(0, 'rgba(125,251,224,0.7)');
    glow.addColorStop(1, 'rgba(125,251,224,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(ex, ey, Math.max(14, s * 4), 0, Math.PI * 2);
    ctx.fill();
    drawDawnDoor(ctx, ex, ey, t, Math.max(0.35, s / 16));
    // The label sits on a dark tag below the door, or above it on the bottom rows.
    const label = detailed ? 'DAWN DOOR' : 'EXIT';
    ctx.font = `bold ${detailed ? 14 : 10}px "Trebuchet MS", "Segoe UI", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const below = ey < oy + H - s * 4;
    const ly = below ? ey + Math.max(14, s * 1.9) : ey - Math.max(14, s * 1.9);
    const lw = ctx.measureText(label).width + 12;
    const lh = detailed ? 20 : 14;
    ctx.fillStyle = 'rgba(12,10,18,0.85)';
    ctx.fillRect(ex - lw / 2, ly - lh / 2, lw, lh);
    ctx.strokeStyle = 'rgba(125,251,224,0.6)';
    ctx.lineWidth = 1;
    ctx.strokeRect(ex - lw / 2 + 0.5, ly - lh / 2 + 0.5, lw - 1, lh - 1);
    ctx.fillStyle = PALETTE.exit;
    ctx.fillText(label, ex, ly + 1);
    ctx.textBaseline = 'alphabetic';
  }
  const [px, py] = playerPosition(state);
  const fx = ox + (px + 0.5) * s;
  const fy = oy + (py + 0.5) * s;
  if (detailed) drawFlame(ctx, fx, fy - 4, t, 0.8, 2, false, 0, Math.max(0.45, s / 22));
  else {
    ctx.fillStyle = 'rgba(255,170,70,0.4)';
    ctx.beginPath();
    ctx.arc(fx, fy, Math.max(5, s * 1.6), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.flameCore;
    ctx.beginPath();
    ctx.arc(fx, fy, Math.max(2.5, s * 0.7), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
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
