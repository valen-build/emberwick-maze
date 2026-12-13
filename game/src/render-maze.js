// Paints the warren around the flame: the stone of the floor (cached once per floor and redrawn
// when a wall breaks), footprints, chalk, cobwebbed dead ends, the things in the dark, the shades,
// the flame itself, and over it all a soft lightmap: lit tiles bright, mapped tiles dim, unmapped
// tiles black. The Dawn Door, once seen, shines through the dark as a beacon.
import {
  FLOOR_THEMES, ITEM_EXIT, ITEM_FLARE, ITEM_GATE, ITEM_KEY, ITEM_PICK, ITEM_POOL, ITEM_WAX, PALETTE, RUNES, T_BEDROCK,
  T_FLOOR, TILE, VIEW_H, VIEW_W, WAX_MAX,
} from './config.js';
import { tileAt } from './maze-generator.js';
import { playerPosition } from './floor-state.js';
import { shadePosition } from './shades.js';

const FACE = 12;
const POOL_TINTS = [['#b9a6ff', '#6b55d9'], ['#8ff0ff', '#2f8fb0']];

function hash(x, y) {
  let h = Math.imul(x * 374761393 + y * 668265263, 1274126177);
  h = (h ^ (h >>> 13)) >>> 0;
  return (Math.imul(h, 1103515245) >>> 0) / 4294967296;
}

/** Draws one floor's stone, cobwebs included, into an offscreen canvas. */
export function paintFloorLayer(floor) {
  const grid = floor.grid;
  const theme = FLOOR_THEMES[floor.index % FLOOR_THEMES.length];
  const canvas = document.createElement('canvas');
  canvas.width = grid.w * TILE;
  canvas.height = grid.h * TILE;
  const g = canvas.getContext('2d');
  g.fillStyle = PALETTE.void;
  g.fillRect(0, 0, canvas.width, canvas.height);
  for (let y = 0; y < grid.h; y += 1) {
    for (let x = 0; x < grid.w; x += 1) {
      const px = x * TILE;
      const py = y * TILE;
      const kind = tileAt(grid, x, y);
      if (kind === T_FLOOR) paintFloorTile(g, theme, px, py, x, y);
    }
  }
  for (let y = 0; y < grid.h; y += 1) {
    for (let x = 0; x < grid.w; x += 1) {
      const kind = tileAt(grid, x, y);
      if (kind !== T_FLOOR) paintWallTile(g, theme, grid, x, y, kind === T_BEDROCK);
    }
  }
  paintCobwebs(g, floor);
  return canvas;
}

function paintFloorTile(g, theme, px, py, x, y) {
  g.fillStyle = (x + y) % 4 === 0 ? theme.floorAlt : theme.floor;
  g.fillRect(px, py, TILE, TILE);
  const r = hash(x, y);
  // Flagstone seams and pebbles, so long corridors still read as moving.
  g.strokeStyle = 'rgba(0,0,0,0.25)';
  g.lineWidth = 1;
  if (r < 0.5) {
    g.beginPath();
    g.moveTo(px + 2, py + TILE * (0.3 + r * 0.6));
    g.lineTo(px + TILE - 2, py + TILE * (0.25 + r * 0.7));
    g.stroke();
  }
  const pebbles = 1 + Math.floor(hash(y, x) * 3);
  for (let k = 0; k < pebbles; k += 1) {
    const qx = px + 4 + hash(x + k * 11, y) * (TILE - 8);
    const qy = py + 4 + hash(x, y + k * 7) * (TILE - 8);
    g.fillStyle = k % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.22)';
    g.fillRect(qx, qy, 2 + (k % 2), 2);
  }
}

function paintWallTile(g, theme, grid, x, y, bedrock) {
  const px = x * TILE;
  const py = y * TILE;
  const below = tileAt(grid, x, y + 1) === T_FLOOR;
  const top = bedrock ? '#1c1622' : theme.wallTop;
  const face = bedrock ? '#110d16' : theme.wallFace;
  g.fillStyle = top;
  g.fillRect(px, py, TILE, below ? TILE - FACE : TILE);
  if (below) {
    const grad = g.createLinearGradient(0, py + TILE - FACE, 0, py + TILE);
    grad.addColorStop(0, face);
    grad.addColorStop(1, '#0a080e');
    g.fillStyle = grad;
    g.fillRect(px, py + TILE - FACE, TILE, FACE);
  }
  // Bricks on the top face.
  if (!bedrock) {
    g.strokeStyle = 'rgba(0,0,0,0.28)';
    g.lineWidth = 1;
    const h = below ? TILE - FACE : TILE;
    const off = (y % 2) * (TILE / 2);
    g.beginPath();
    g.moveTo(px, py + h / 2 + 0.5);
    g.lineTo(px + TILE, py + h / 2 + 0.5);
    for (let bx = off; bx < TILE; bx += TILE / 2) {
      g.moveTo(px + bx + 0.5, py);
      g.lineTo(px + bx + 0.5, py + h / 2);
    }
    g.stroke();
    if (theme.moss && hash(x * 3, y * 5) < 0.18) {
      g.fillStyle = theme.moss;
      for (let k = 0; k < 4; k += 1) g.fillRect(px + hash(x, k) * (TILE - 6), py + hash(k, y) * 6, 5, 3);
    }
  }
  // A lit rim where stone meets corridor, so walls read instantly.
  g.fillStyle = bedrock ? 'rgba(120,100,140,0.25)' : theme.edge;
  const open = (dx, dy) => tileAt(grid, x + dx, y + dy) === T_FLOOR;
  if (open(0, -1)) g.fillRect(px, py, TILE, 2);
  if (open(-1, 0)) g.fillRect(px, py, 2, below ? TILE - FACE : TILE);
  if (open(1, 0)) g.fillRect(px + TILE - 2, py, 2, below ? TILE - FACE : TILE);
  if (below) g.fillRect(px, py + TILE - FACE - 2, TILE, 2);
}

/** Cobwebs hang in the pockets that lead nowhere, thickest at the back wall. */
function paintCobwebs(g, floor) {
  const grid = floor.grid;
  g.lineWidth = 1;
  for (let y = 1; y < grid.h - 1; y += 1) {
    for (let x = 1; x < grid.w - 1; x += 1) {
      const depth = floor.pockets[y * grid.w + x];
      if (!depth) continue;
      const px = x * TILE;
      const py = y * TILE;
      const alpha = depth === 1 ? 0.5 : 0.3;
      g.strokeStyle = `rgba(214,214,232,${alpha})`;
      const corners = [[0, 0, 1, 1], [TILE, 0, -1, 1], [0, TILE, 1, -1], [TILE, TILE, -1, -1]];
      for (const [cx, cy, sx, sy] of corners) {
        const wallX = tileAt(grid, x + (sx < 0 ? 1 : -1), y) !== T_FLOOR;
        const wallY = tileAt(grid, x, y + (sy < 0 ? 1 : -1)) !== T_FLOOR;
        if (!wallX || !wallY) continue;
        const size = depth === 1 ? 20 : 13;
        g.beginPath();
        for (let k = 0; k <= 3; k += 1) {
          const a = (k / 3) * (Math.PI / 2);
          g.moveTo(px + cx, py + cy);
          g.lineTo(px + cx + sx * Math.cos(a) * size, py + cy + sy * Math.sin(a) * size);
        }
        for (const rr of [size * 0.45, size * 0.8]) {
          g.moveTo(px + cx + sx * rr, py + cy);
          for (let k = 1; k <= 3; k += 1) {
            const a = (k / 3) * (Math.PI / 2);
            g.lineTo(px + cx + sx * Math.cos(a) * rr, py + cy + sy * Math.sin(a) * rr);
          }
        }
        g.stroke();
      }
      if (depth === 1) {
        g.fillStyle = 'rgba(0,0,0,0.25)';
        g.fillRect(px, py, TILE, TILE);
      }
    }
  }
}

/** The camera's top-left in world pixels: the flame always sits mid-screen, clear of the HUD. */
export function cameraFor(state) {
  const [px, py] = playerPosition(state);
  const cx = px * TILE + TILE / 2 - VIEW_W / 2;
  const cy = py * TILE + TILE / 2 - VIEW_H / 2 - 6;
  return [Math.round(cx), Math.round(cy)];
}

export function createMazeRenderer() {
  const light = document.createElement('canvas');
  const lg = light.getContext('2d');
  let image = null;
  return { light, lg, image, layer: null, layerFloor: null, layerVersion: -1 };
}

function drawWax(ctx, x, y, t) {
  const f = Math.sin(t * 9 + x) * 1.5;
  ctx.fillStyle = 'rgba(255,220,140,0.18)';
  ctx.beginPath();
  ctx.arc(x, y, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f3e2bd';
  ctx.fillRect(x - 5, y - 3, 10, 11);
  ctx.fillStyle = '#d8c296';
  ctx.fillRect(x - 5, y + 5, 10, 3);
  ctx.fillStyle = PALETTE.flame;
  ctx.beginPath();
  ctx.ellipse(x, y - 8 + f * 0.3, 3, 5 + f * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.flameCore;
  ctx.beginPath();
  ctx.ellipse(x, y - 7, 1.4, 2.4, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawPick(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.6);
  ctx.strokeStyle = '#a0723f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 10);
  ctx.lineTo(0, -8);
  ctx.stroke();
  ctx.strokeStyle = '#d9dde6';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(-10, -4);
  ctx.quadraticCurveTo(0, -12, 10, -4);
  ctx.stroke();
  ctx.restore();
}

function drawFlareItem(ctx, x, y, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(0.5);
  ctx.fillStyle = '#d6423a';
  ctx.fillRect(-3, -9, 6, 16);
  ctx.fillStyle = '#f7d36b';
  ctx.fillRect(-3, -11, 6, 3);
  ctx.restore();
  const s = 3 + Math.sin(t * 8) * 1.2;
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.moveTo(x + 6, y - 12 - s);
  ctx.lineTo(x + 7.5, y - 12);
  ctx.lineTo(x + 6, y - 12 + s);
  ctx.lineTo(x + 4.5, y - 12);
  ctx.fill();
}

function drawRune(ctx, x, y, rune, t, scale = 1) {
  const r = RUNES[rune];
  const bob = Math.sin(t * 3 + rune) * 2;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(scale, scale);
  ctx.fillStyle = `${r.glow}0.25)`;
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = r.color;
  ctx.beginPath();
  ctx.moveTo(0, -11);
  ctx.lineTo(9, 0);
  ctx.lineTo(0, 11);
  ctx.lineTo(-9, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  if (rune === 0) {
    ctx.moveTo(0, -5); ctx.lineTo(0, 5); ctx.moveTo(-4, -1); ctx.lineTo(4, -1);
  } else if (rune === 1) {
    ctx.moveTo(-4, -4); ctx.lineTo(0, 4); ctx.lineTo(4, -4);
  } else {
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
  }
  ctx.stroke();
  ctx.restore();
}

function drawGate(ctx, grid, item, tx, ty, x, y) {
  const r = RUNES[item.rune];
  const vertical = tileAt(grid, tx, ty - 1) === T_FLOOR || tileAt(grid, tx, ty + 1) === T_FLOOR;
  ctx.save();
  ctx.translate(x, y);
  if (vertical) ctx.rotate(Math.PI / 2);
  if (item.open) {
    ctx.fillStyle = 'rgba(160,150,170,0.5)';
    ctx.fillRect(-TILE / 2, -TILE / 2 + 2, 5, TILE - 4);
    ctx.fillRect(TILE / 2 - 5, -TILE / 2 + 2, 5, TILE - 4);
    ctx.restore();
    return;
  }
  ctx.fillStyle = `${r.glow}0.22)`;
  ctx.fillRect(-TILE / 2, -TILE / 2, TILE, TILE);
  ctx.fillStyle = '#2a2430';
  ctx.fillRect(-TILE / 2, -3, TILE, 6);
  ctx.strokeStyle = r.color;
  ctx.lineWidth = 3;
  for (let k = -1; k <= 1; k += 1) {
    ctx.beginPath();
    ctx.moveTo(k * 9, -TILE / 2 + 2);
    ctx.lineTo(k * 9, TILE / 2 - 2);
    ctx.stroke();
  }
  ctx.restore();
  drawRune(ctx, x, y, item.rune, 0, 0.62);
}

function drawPool(ctx, item, x, y, t) {
  const [light, deep] = POOL_TINTS[item.hue % POOL_TINTS.length];
  ctx.fillStyle = deep;
  ctx.beginPath();
  ctx.ellipse(x, y, 13, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = light;
  ctx.lineWidth = 1.5;
  for (let k = 0; k < 3; k += 1) {
    const p = ((t * 0.7 + k / 3) % 1);
    ctx.globalAlpha = 1 - p;
    ctx.beginPath();
    ctx.ellipse(x, y, 4 + p * 10, 3 + p * 7, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** The Dawn Door: an arch of morning light, the one cool colour in a warm warren. */
export function drawDawnDoor(ctx, x, y, t, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  const pulse = 0.75 + Math.sin(t * 3) * 0.25;
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
  glow.addColorStop(0, `rgba(125,251,224,${0.55 * pulse})`);
  glow.addColorStop(1, 'rgba(125,251,224,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(200,255,240,${0.35 * pulse})`;
  ctx.lineWidth = 2;
  for (let k = 0; k < 8; k += 1) {
    const a = (k / 8) * Math.PI * 2 + t * 0.4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 15, Math.sin(a) * 15);
    ctx.lineTo(Math.cos(a) * 26, Math.sin(a) * 26);
    ctx.stroke();
  }
  ctx.fillStyle = PALETTE.exitDeep;
  ctx.beginPath();
  ctx.moveTo(-11, 13);
  ctx.lineTo(-11, -3);
  ctx.arc(0, -3, 11, Math.PI, 0);
  ctx.lineTo(11, 13);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.exit;
  ctx.beginPath();
  ctx.moveTo(-7, 13);
  ctx.lineTo(-7, -2);
  ctx.arc(0, -2, 7, Math.PI, 0);
  ctx.lineTo(7, 13);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fffbe0';
  ctx.beginPath();
  ctx.arc(0, -1, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Wick, the living flame: a teardrop of fire with two coal eyes, leaning as it moves. */
export function drawFlame(ctx, x, y, t, waxShare, facing, moving, hurt = 0, scale = 1) {
  const size = (0.75 + 0.35 * Math.sqrt(Math.max(0.05, waxShare))) * scale;
  const flick = Math.sin(t * 13) * 0.06 + Math.sin(t * 21.7) * 0.04;
  const lean = moving ? [0, 0.35, 0, -0.35][facing] : Math.sin(t * 2.3) * 0.08;
  ctx.save();
  ctx.translate(x, y + 4);
  ctx.scale(size * (1 - flick * 0.5), size * (1 + flick));
  const glow = ctx.createRadialGradient(0, -6, 2, 0, -6, 30);
  glow.addColorStop(0, 'rgba(255,190,90,0.55)');
  glow.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, -6, 30, 0, Math.PI * 2);
  ctx.fill();
  const tip = -27;
  const body = ctx.createLinearGradient(0, tip, 0, 10);
  body.addColorStop(0, hurt > 0 ? '#c86bff' : '#ff6a2b');
  body.addColorStop(0.55, '#ffa033');
  body.addColorStop(1, '#ffd36b');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(lean * 22, tip);
  ctx.bezierCurveTo(9 + lean * 10, -14, 14, -4, 12, 3);
  ctx.bezierCurveTo(10, 11, -10, 11, -12, 3);
  ctx.bezierCurveTo(-14, -4, -9 + lean * 10, -14, lean * 22, tip);
  ctx.fill();
  ctx.fillStyle = PALETTE.flameCore;
  ctx.beginPath();
  ctx.moveTo(lean * 12, -12);
  ctx.bezierCurveTo(5, -6, 7, 0, 6, 3);
  ctx.bezierCurveTo(4, 8, -4, 8, -6, 3);
  ctx.bezierCurveTo(-7, 0, -5, -6, lean * 12, -12);
  ctx.fill();
  const ex = [0, 2.5, 0, -2.5][facing];
  const ey = [-2, 0, 1.5, 0][facing];
  ctx.fillStyle = '#3a1606';
  const blink = Math.sin(t * 0.9) > 0.985 ? 0.3 : 1;
  ctx.beginPath();
  ctx.ellipse(-3.6 + ex, -1 + ey, 1.7, 2.6 * blink, 0, 0, Math.PI * 2);
  ctx.ellipse(3.6 + ex, -1 + ey, 1.7, 2.6 * blink, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawShade(ctx, x, y, t, hunting, stunned) {
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = stunned ? 0.35 : 0.92;
  for (let k = 0; k < 4; k += 1) {
    const a = t * 2 + k * 1.7;
    ctx.fillStyle = k % 2 ? 'rgba(52,30,92,0.85)' : 'rgba(24,12,44,0.9)';
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 4, Math.sin(a * 1.3) * 3 + 2, 11 - k, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(143,107,255,0.35)';
  ctx.beginPath();
  ctx.moveTo(-9, 6);
  ctx.quadraticCurveTo(0, 22 + Math.sin(t * 5) * 4, 9, 6);
  ctx.fill();
  ctx.fillStyle = hunting ? '#ff6b8b' : '#e9e4ff';
  ctx.beginPath();
  ctx.ellipse(-4, -1, 2.2, 3, 0, 0, Math.PI * 2);
  ctx.ellipse(4, -1, 2.2, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Rubble where the pick broke a wall: split stones and a crack, so the new way reads as made. */
function drawRubble(ctx, x, y, tx, ty) {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(x - TILE / 2, y - TILE / 2, TILE, TILE);
  for (let k = 0; k < 7; k += 1) {
    const rx = x + (hash(tx * 7 + k, ty) - 0.5) * (TILE - 8);
    const ry = y + (hash(tx, ty * 5 + k) - 0.5) * (TILE - 8);
    const r = 2.5 + hash(k, tx + ty) * 4;
    ctx.fillStyle = k % 3 === 0 ? '#9a8a96' : k % 3 === 1 ? '#6d5f6e' : '#4d424f';
    ctx.beginPath();
    ctx.moveTo(rx - r, ry);
    ctx.lineTo(rx - r * 0.3, ry - r);
    ctx.lineTo(rx + r, ry - r * 0.4);
    ctx.lineTo(rx + r * 0.6, ry + r * 0.8);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = 'rgba(255,220,180,0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x - TILE / 2, y - 6);
  ctx.lineTo(x - 6, y + 2);
  ctx.lineTo(x + 4, y - 5);
  ctx.lineTo(x + TILE / 2, y + 4);
  ctx.stroke();
}

/** A lit flare on the floor: a red stick spitting sparks while its light lasts. */
function drawBurningFlare(ctx, x, y, t, share) {
  const glow = ctx.createRadialGradient(x, y, 2, x, y, 60);
  glow.addColorStop(0, `rgba(255,236,170,${0.75 * share})`);
  glow.addColorStop(1, 'rgba(255,160,80,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, 60, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(x + 6, y + 8);
  ctx.rotate(0.7);
  ctx.fillStyle = '#c9362f';
  ctx.fillRect(-3, -2, 6, 16);
  ctx.restore();
  ctx.fillStyle = '#fff6d0';
  for (let k = 0; k < 9; k += 1) {
    const a = t * 7 + k * 0.7;
    const d = 4 + ((t * 30 + k * 13) % 14);
    ctx.globalAlpha = share * (1 - d / 18);
    ctx.fillRect(x + Math.cos(a) * d, y - 4 + Math.sin(a) * d - d * 0.4, 2.5, 2.5);
  }
  ctx.globalAlpha = 1;
}

function drawChalk(ctx, x, y) {
  ctx.strokeStyle = PALETTE.chalk;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x - 7, y - 7);
  ctx.lineTo(x + 7, y + 7);
  ctx.moveTo(x + 7, y - 7);
  ctx.lineTo(x - 7, y + 7);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/** Draws one thing on its tile, at screen point (x, y). */
export function drawItem(ctx, grid, item, tx, ty, x, y, t) {
  if (item.kind === ITEM_WAX) drawWax(ctx, x, y, t);
  else if (item.kind === ITEM_PICK) drawPick(ctx, x, y);
  else if (item.kind === ITEM_FLARE) drawFlareItem(ctx, x, y, t);
  else if (item.kind === ITEM_KEY) drawRune(ctx, x, y, item.rune, t);
  else if (item.kind === ITEM_GATE) drawGate(ctx, grid, item, tx, ty, x, y);
  else if (item.kind === ITEM_POOL) drawPool(ctx, item, x, y, t);
  else if (item.kind === ITEM_EXIT) drawDawnDoor(ctx, x, y, t);
}

/** Brightness of each tile in view, written into a tiny image the size of the view in tiles. */
function paintLightmap(r, state, tx0, ty0, cols, rows, t) {
  if (r.light.width !== cols || r.light.height !== rows) {
    r.light.width = cols;
    r.light.height = rows;
    r.image = r.lg.createImageData(cols, rows);
  }
  const grid = state.floor.grid;
  const fog = state.fog;
  const data = r.image.data;
  const lamps = [];
  for (const f of state.flareLights) lamps.push([f.x, f.y, 9.5 * Math.min(1, f.life / 1.5), 1.05]);
  if (state.seen.has(state.floor.exitIndex)) lamps.push([state.floor.exit[0], state.floor.exit[1], 3.2 + Math.sin(t * 3) * 0.3, 0.8]);
  for (const i of state.seen) {
    const it = state.floor.items.get(i);
    if (it && (it.kind === ITEM_POOL || it.kind === ITEM_KEY)) lamps.push([i % grid.w, (i / grid.w) | 0, 1.6, 0.45]);
  }
  for (let v = 0; v < rows; v += 1) {
    for (let u = 0; u < cols; u += 1) {
      const x = tx0 + u;
      const y = ty0 + v;
      let b = 0;
      if (x >= 0 && y >= 0 && x < grid.w && y < grid.h) {
        const i = y * grid.w + x;
        if (fog.visible[i]) b = 0.42 + fog.light[i] * 0.75;
        else if (fog.explored[i]) b = 0.3;
        if (fog.explored[i]) {
          for (const [lx, ly, lr, li] of lamps) {
            const d = Math.hypot(x - lx, y - ly);
            if (d < lr) b = Math.max(b, (1 - d / lr) * li + 0.2);
          }
        }
      }
      const a = Math.round(255 * Math.max(0, Math.min(1, 1 - b)));
      const o = (v * cols + u) * 4;
      data[o] = 6;
      data[o + 1] = 4;
      data[o + 2] = 14;
      data[o + 3] = a;
    }
  }
  r.lg.putImageData(r.image, 0, 0);
}

/**
 * Paints the whole world view for `state` at time t (seconds). `layerVersion` changes whenever the
 * stone changes (a wall broken), so the cached floor layer is redrawn.
 */
export function drawWorld(ctx, r, state, t, particles) {
  const floor = state.floor;
  const grid = floor.grid;
  if (r.layerFloor !== floor || r.layerVersion !== state.wallsBroken) {
    r.layer = paintFloorLayer(floor);
    r.layerFloor = floor;
    r.layerVersion = state.wallsBroken;
  }
  const [camX, camY] = cameraFor(state);
  ctx.fillStyle = PALETTE.void;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.drawImage(r.layer, -camX, -camY);

  const tx0 = Math.floor(camX / TILE) - 1;
  const ty0 = Math.floor(camY / TILE) - 1;
  const cols = Math.ceil(VIEW_W / TILE) + 3;
  const rows = Math.ceil(VIEW_H / TILE) + 3;
  const sx = (x) => x * TILE + TILE / 2 - camX;
  const sy = (y) => y * TILE + TILE / 2 - camY;

  // Footprints of where the flame has been: wax drips on the stone.
  for (let v = 0; v < rows; v += 1) {
    for (let u = 0; u < cols; u += 1) {
      const x = tx0 + u;
      const y = ty0 + v;
      if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) continue;
      const i = y * grid.w + x;
      if (state.trail[i]) {
        ctx.fillStyle = state.trail[i] > 1 ? 'rgba(255,170,90,0.26)' : 'rgba(255,200,120,0.16)';
        ctx.beginPath();
        ctx.arc(sx(x) + (hash(x, y) - 0.5) * 8, sy(y) + (hash(y, x) - 0.5) * 8, state.trail[i] > 1 ? 4 : 3, 0, Math.PI * 2);
        ctx.fill();
      }
      if (state.chalk.has(i)) drawChalk(ctx, sx(x), sy(y));
    }
  }

  for (const i of state.broken) {
    const x = i % grid.w;
    const y = (i / grid.w) | 0;
    if (state.fog.explored[i]) drawRubble(ctx, sx(x), sy(y), x, y);
  }
  for (const f of state.flareLights) drawBurningFlare(ctx, sx(f.x), sy(f.y), t, Math.min(1, f.life / 1.5));

  for (const i of state.seen) {
    const item = floor.items.get(i);
    if (!item || item.kind === ITEM_EXIT) continue;
    const x = i % grid.w;
    const y = (i / grid.w) | 0;
    if (x < tx0 || y < ty0 || x >= tx0 + cols || y >= ty0 + rows) continue;
    drawItem(ctx, grid, item, x, y, sx(x), sy(y), t);
  }

  for (const shade of state.shades) {
    const i = shade.y * grid.w + shade.x;
    if (!state.fog.visible[i]) continue;
    const [x, y] = shadePosition(shade);
    drawShade(ctx, sx(x), sy(y), t, shade.hunting, shade.stun > 0);
  }

  const [px, py] = playerPosition(state);
  const moving = state.player.t < 1;
  if (state.status !== 'dead') {
    const bx = state.player.bump > 0 ? [0, 1, 0, -1][state.player.facing] * state.player.bump * 3 : 0;
    const by = state.player.bump > 0 ? [-1, 0, 1, 0][state.player.facing] * state.player.bump * 3 : 0;
    drawFlame(ctx, sx(px) + bx, sy(py) + by, t, state.wax / WAX_MAX, state.player.facing, moving, state.hurt);
  }
  if (particles) particles.draw(ctx, camX, camY);

  paintLightmap(r, state, tx0, ty0, cols, rows, t);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(r.light, tx0 * TILE - camX, ty0 * TILE - camY, cols * TILE, rows * TILE);
  ctx.restore();

  // Warm breath of the flame over the lit stone.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const warm = ctx.createRadialGradient(sx(px), sy(py), 4, sx(px), sy(py), state.lightRadius * TILE);
  warm.addColorStop(0, 'rgba(255,150,60,0.22)');
  warm.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.restore();

  // The Dawn Door shines through the dark once seen, and an arrow points to it when off screen.
  if (state.seen.has(floor.exitIndex)) {
    const ex = sx(floor.exit[0]);
    const ey = sy(floor.exit[1]);
    if (ex > -20 && ey > -20 && ex < VIEW_W + 20 && ey < VIEW_H + 20) {
      drawDawnDoor(ctx, ex, ey, t);
      ctx.font = 'bold 13px "Trebuchet MS", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.exit;
      ctx.fillText('DAWN DOOR', ex, ey - 26);
    } else drawEdgeArrow(ctx, ex, ey, t);
  }
  return [camX, camY];
}

function drawEdgeArrow(ctx, ex, ey, t) {
  const cx = VIEW_W / 2;
  const cy = VIEW_H / 2;
  const a = Math.atan2(ey - cy, ex - cx);
  const margin = 60;
  const k = Math.min(Math.abs((VIEW_W / 2 - margin) / Math.cos(a)), Math.abs((VIEW_H / 2 - margin - 40) / Math.sin(a)));
  const x = cx + Math.cos(a) * k;
  const y = cy + Math.sin(a) * k;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.globalAlpha = 0.7 + Math.sin(t * 4) * 0.25;
  ctx.fillStyle = PALETTE.exit;
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.lineTo(-8, -11);
  ctx.lineTo(-3, 0);
  ctx.lineTo(-8, 11);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Maps a screen point to the tile under it, for the mouse. */
export function tileAtScreen(state, camX, camY, x, y) {
  const tx = Math.floor((x + camX) / TILE);
  const ty = Math.floor((y + camY) / TILE);
  const grid = state.floor.grid;
  if (tx < 0 || ty < 0 || tx >= grid.w || ty >= grid.h) return -1;
  return ty * grid.w + tx;
}
