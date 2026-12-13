// The heads-up display: which floor, the floor clock and the run clock, steps against par, the
// minimap with how much of the floor is mapped, the wax gauge, sparks left, the tools and runes in
// hand, and the toast line that says what just happened.
import { FLOORS, ITEM_FLARE, ITEM_PICK, PALETTE, RUNES, VIEW_H, VIEW_W, WAX_MAX } from './config.js';
import { floorTime } from './floor-state.js';
import { mappedShare } from './fog-of-war.js';
import { drawMap } from './map-view.js';
import { drawFlame, drawItem } from './render-maze.js';
import { formatTime } from './run-stats.js';

export const FONT = '"Trebuchet MS", "Segoe UI", "DejaVu Sans", sans-serif';
export const MONO = '"Consolas", "DejaVu Sans Mono", "Menlo", monospace';

/** Minimap box on screen, also used by the mouse to click-to-walk. */
export const MINIMAP = { x: VIEW_W - 16 - 300, y: 14, w: 300, h: 196, pad: 10, head: 24 };

export function panel(ctx, x, y, w, h, radius = 12) {
  ctx.fillStyle = PALETTE.hudPanel;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = PALETTE.hudLine;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function label(ctx, text, x, y, align = 'left', color = PALETTE.hudDim, size = 12) {
  ctx.font = `bold ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(text.split('').join(' '), x, y);
}

function drawFloorBadge(ctx, state) {
  panel(ctx, 16, 14, 300, 72);
  label(ctx, `FLOOR ${state.floor.index + 1} OF ${FLOORS.length}`, 32, 38);
  ctx.font = `bold 27px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.hudInk;
  ctx.fillText(state.floor.spec.name, 32, 70);
  // Depth pips: floors done, this one, those below.
  for (let k = 0; k < FLOORS.length; k += 1) {
    ctx.fillStyle = k < state.floor.index ? PALETTE.flame : k === state.floor.index ? PALETTE.flameCore : 'rgba(255,255,255,0.15)';
    ctx.beginPath();
    ctx.arc(232 + k * 13, 33, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawClocks(ctx, state, runTime) {
  const x = 332;
  panel(ctx, x, 14, 470, 72);
  label(ctx, 'FLOOR TIME', x + 18, 38);
  ctx.font = `bold 34px ${MONO}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.hudInk;
  ctx.fillText(formatTime(floorTime(state)), x + 16, 75);
  label(ctx, 'RUN', x + 186, 38);
  ctx.font = `bold 18px ${MONO}`;
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText(formatTime(runTime + floorTime(state)), x + 186, 64);
  label(ctx, 'STEPS', x + 300, 38);
  ctx.font = `bold 34px ${MONO}`;
  const over = state.steps > state.floor.par;
  ctx.fillStyle = over ? '#ffb38a' : PALETTE.hudInk;
  ctx.fillText(String(state.steps), x + 298, 75);
  const w = ctx.measureText(String(state.steps)).width;
  ctx.font = `bold 15px ${MONO}`;
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText(`/ par ${state.floor.par}`, x + 304 + w, 74);
}

function drawMinimap(ctx, state, t) {
  const m = MINIMAP;
  panel(ctx, m.x, m.y, m.w, m.h);
  const share = mappedShare(state.fog, state.floor);
  label(ctx, 'MAP', m.x + 14, m.y + 22);
  ctx.font = `bold 14px ${MONO}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.hudInk;
  ctx.fillText(`${Math.round(share * 100)}% mapped`, m.x + m.w - 14, m.y + 22);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(m.x + 52, m.y + 15, 110, 6);
  ctx.fillStyle = PALETTE.flame;
  ctx.fillRect(m.x + 52, m.y + 15, 110 * share, 6);
  drawMap(ctx, state, m.x + m.pad, m.y + m.head + 6, m.w - m.pad * 2, m.h - m.head - m.pad - 6, t);
  label(ctx, 'M  FULL MAP', m.x + m.w - 12, m.y + m.h + 16, 'right', 'rgba(245,233,215,0.55)', 11);
}

function drawWaxGauge(ctx, state, t) {
  const x = 16;
  const y = VIEW_H - 86;
  panel(ctx, x, y, 384, 72);
  drawFlame(ctx, x + 32, y + 40, t, state.wax / WAX_MAX, 2, false, state.hurt, 0.8);
  label(ctx, 'WAX', x + 62, y + 26);
  const share = Math.max(0, state.wax) / WAX_MAX;
  const bx = x + 62;
  const by = y + 36;
  const bw = 166;
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, 16, 8);
  ctx.fill();
  const low = share < 0.25;
  const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
  grad.addColorStop(0, low ? '#ff5d5d' : '#ff8a3d');
  grad.addColorStop(1, low ? '#ff9b6b' : '#ffe39a');
  ctx.fillStyle = grad;
  ctx.globalAlpha = low ? 0.65 + Math.sin(t * 10) * 0.35 : 1;
  ctx.beginPath();
  ctx.roundRect(bx, by, Math.max(8, bw * share), 16, 8);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.font = `bold 20px ${MONO}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = low ? '#ff9b8a' : PALETTE.hudInk;
  ctx.fillText(String(Math.max(0, Math.round(state.wax))), bx + bw + 12, by + 15);
  label(ctx, `−${state.floor.spec.burn.toFixed(2)} / STEP`, bx, y + 66, 'left', 'rgba(245,233,215,0.5)', 10);
  ctx.fillStyle = PALETTE.hudLine;
  ctx.fillRect(x + 286, y + 12, 1.5, 48);
  label(ctx, 'SPARKS', x + 300, y + 26, 'left');
  for (let k = 0; k < 3; k += 1) {
    ctx.globalAlpha = k < state.sparks ? 1 : 0.18;
    drawFlame(ctx, x + 312 + k * 24, y + 54, t + k, 0.3, 2, false, 0, 0.5);
  }
  ctx.globalAlpha = 1;
}

const SLOT_W = 132;

function toolSlot(ctx, x, y, key, name, count, draw, active) {
  ctx.fillStyle = active ? 'rgba(255,190,110,0.12)' : 'rgba(255,255,255,0.03)';
  ctx.beginPath();
  ctx.roundRect(x, y, SLOT_W, 52, 9);
  ctx.fill();
  ctx.strokeStyle = active ? 'rgba(255,190,110,0.5)' : 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.globalAlpha = active ? 1 : 0.4;
  draw(x + 24, y + 28);
  ctx.globalAlpha = 1;
  ctx.font = `bold 13px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.hudInk;
  ctx.fillText(name, x + 46, y + 22);
  ctx.font = `bold 15px ${MONO}`;
  ctx.fillStyle = active ? PALETTE.flame : PALETTE.hudDim;
  ctx.fillText(count, x + 46, y + 42);
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.beginPath();
  ctx.roundRect(x + SLOT_W - 26, y + 6, 20, 18, 4);
  ctx.fill();
  ctx.font = `bold 12px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.fillText(key, x + SLOT_W - 16, y + 19);
}

function drawToolbelt(ctx, state, t) {
  const runes = state.floor.runes.length;
  const w = 3 * (SLOT_W + 8) + (runes > 0 ? 24 + runes * 40 : 0) + 12;
  const x = Math.round(Math.max(416, VIEW_W / 2 - w / 2 + 80));
  const y = VIEW_H - 86;
  panel(ctx, x, y, w, 72);
  const grid = state.floor.grid;
  const rx = x + 10 + 3 * (SLOT_W + 8);
  toolSlot(ctx, x + 10, y + 10, 'E', 'PICK', `×${state.picks}`, (cx, cy) => drawItem(ctx, grid, { kind: ITEM_PICK }, 0, 0, cx, cy, t), state.picks > 0);
  toolSlot(ctx, x + 10 + SLOT_W + 8, y + 10, 'F', 'FLARE', `×${state.flares}`, (cx, cy) => drawItem(ctx, grid, { kind: ITEM_FLARE }, 0, 0, cx, cy, t), state.flares > 0);
  toolSlot(ctx, x + 10 + 2 * (SLOT_W + 8), y + 10, 'C', 'CHALK', `${state.chalk.size} mark${state.chalk.size === 1 ? '' : 's'}`, (cx, cy) => {
    ctx.strokeStyle = PALETTE.chalk;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy - 7);
    ctx.lineTo(cx + 7, cy + 7);
    ctx.moveTo(cx + 7, cy - 7);
    ctx.lineTo(cx - 7, cy + 7);
    ctx.stroke();
  }, true);
  if (runes > 0) {
    label(ctx, 'RUNES', rx + 4, y + 22);
    for (let k = 0; k < runes; k += 1) {
      const gate = state.floor.items.get(state.floor.gateTiles[k]);
      const held = state.keys.has(k);
      const used = gate && gate.open;
      const cx = rx + 20 + k * 40;
      const cy = y + 46;
      ctx.globalAlpha = held ? 1 : used ? 0.85 : 0.22;
      ctx.fillStyle = RUNES[k].color;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 12);
      ctx.lineTo(cx + 10, cy);
      ctx.lineTo(cx, cy + 12);
      ctx.lineTo(cx - 10, cy);
      ctx.closePath();
      ctx.fill();
      if (used) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(cx - 5, cy);
        ctx.lineTo(cx - 1, cy + 4);
        ctx.lineTo(cx + 6, cy - 5);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }
}

function drawToast(ctx, toast, t) {
  if (!toast || toast.life <= 0) return;
  const alpha = Math.min(1, toast.life / 0.4) * Math.min(1, (toast.max - toast.life) / 0.15 + 0.2);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `bold 19px ${FONT}`;
  const w = ctx.measureText(toast.text).width + 44;
  const x = 332 + 235 - w / 2;
  panel(ctx, x, 98, w, 40, 20);
  ctx.textAlign = 'center';
  ctx.fillStyle = toast.color ?? PALETTE.hudInk;
  ctx.fillText(toast.text, x + w / 2, 124);
  ctx.restore();
}

/** Draws the whole HUD for a floor in play. */
export function drawHud(ctx, state, runTime, toast, t) {
  drawFloorBadge(ctx, state);
  drawClocks(ctx, state, runTime);
  drawMinimap(ctx, state, t);
  drawWaxGauge(ctx, state, t);
  drawToolbelt(ctx, state, t);
  drawToast(ctx, toast, t);
  if (state.hurt > 0) {
    ctx.fillStyle = `rgba(143,107,255,${state.hurt * 0.25})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}
