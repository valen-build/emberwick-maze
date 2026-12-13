// The screens around play: the title with its drifting warren, each floor's intro card naming
// what is new, the pause card, the full map, the floor-cleared tally with its stars, and the end of
// the run, won or snuffed.
import { FLOORS, GAME_SUBTITLE, GAME_TITLE, PALETTE, VIEW_H, VIEW_W } from './config.js';
import { floorTime } from './floor-state.js';
import { mappedShare } from './fog-of-war.js';
import { drawMap } from './map-view.js';
import { drawDawnDoor, drawFlame } from './render-maze.js';
import { FONT, MONO, panel } from './render-hud.js';
import { formatTime, rankTitle } from './run-stats.js';

function veil(ctx, alpha) {
  ctx.fillStyle = `rgba(5,4,10,${alpha})`;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

function text(ctx, s, x, y, size, color = PALETTE.hudInk, align = 'center', font = FONT, weight = 'bold') {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(s, x, y);
}

function star(ctx, x, y, r, filled, t) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.sin(t * 2 + x) * 0.06);
  ctx.beginPath();
  for (let k = 0; k < 10; k += 1) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const rr = k % 2 === 0 ? r : r * 0.45;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = filled ? '#ffd36b' : 'rgba(255,255,255,0.1)';
  ctx.fill();
  ctx.strokeStyle = filled ? '#fff1c1' : 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function logo(ctx, x, y, t, size = 92) {
  ctx.save();
  ctx.font = `bold ${size}px Georgia, "DejaVu Serif", serif`;
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(255,150,60,0.75)';
  ctx.shadowBlur = 34;
  const grad = ctx.createLinearGradient(0, y - size, 0, y);
  grad.addColorStop(0, '#fff1c1');
  grad.addColorStop(0.6, '#ffb347');
  grad.addColorStop(1, '#e0662b');
  ctx.fillStyle = grad;
  ctx.fillText(GAME_TITLE.split('').join(' '), x, y);
  ctx.restore();
  drawFlame(ctx, x, y - size - 26, t, 1, 2, false, 0, 1.5);
}

/** Title: the logo over a warren a lone flame wanders, the menu and the best record. */
export function drawTitle(ctx, t, seed, records) {
  veil(ctx, 0.55);
  logo(ctx, VIEW_W / 2, 250, t);
  text(ctx, GAME_SUBTITLE, VIEW_W / 2, 296, 22, PALETTE.hudDim, 'center', FONT, 'italic');
  panel(ctx, VIEW_W / 2 - 300, 330, 600, 300, 16);
  const pulse = 0.75 + Math.sin(t * 4) * 0.25;
  text(ctx, 'Press Enter or click to begin the descent', VIEW_W / 2, 374, 21, `rgba(255,211,107,${pulse})`);
  const rows = [
    ['ARROWS / WASD', 'glide through the warren'],
    ['CLICK A MAPPED TILE', 'walk there by the known way'],
    ['E', 'pick: break the wall you face'],
    ['F', 'flare: map the dark around you'],
    ['C / RIGHT CLICK', 'chalk a mark'],
    ['M  ·  P', 'full map  ·  pause'],
  ];
  rows.forEach(([k, v], n) => {
    text(ctx, k, VIEW_W / 2 - 18, 418 + n * 30, 16, PALETTE.flame, 'right', MONO);
    text(ctx, v, VIEW_W / 2 + 6, 418 + n * 30, 17, PALETTE.hudInk, 'left', FONT, 'normal');
  });
  text(ctx, `Seed ${seed}  ·  N for a new warren`, VIEW_W / 2, 612, 15, PALETTE.hudDim, 'center', MONO);
  const best = records.bestRunTime === null ? 'no run finished yet' : `best run ${formatTime(records.bestRunTime)} · ${records.bestStars} stars`;
  text(ctx, `6 floors · every step burns wax · ${best}`, VIEW_W / 2, 668, 17, PALETTE.hudDim);
}

/** The card that opens a floor: its name and the reason it is harder than the last. */
export function drawFloorIntro(ctx, floor, t, fade) {
  veil(ctx, 0.62 * fade);
  ctx.save();
  ctx.globalAlpha = fade;
  panel(ctx, VIEW_W / 2 - 360, VIEW_H / 2 - 120, 720, 230, 18);
  text(ctx, `FLOOR ${floor.index + 1} OF ${FLOORS.length}`, VIEW_W / 2, VIEW_H / 2 - 74, 18, PALETTE.flame);
  text(ctx, floor.spec.name, VIEW_W / 2, VIEW_H / 2 - 22, 50, PALETTE.hudInk, 'center', 'Georgia, "DejaVu Serif", serif');
  text(ctx, floor.spec.twist, VIEW_W / 2, VIEW_H / 2 + 26, 19, '#e9dccb', 'center', FONT, 'normal');
  text(ctx, `${floor.grid.cols}×${floor.grid.rows} rooms  ·  par ${floor.par} steps  ·  light ${floor.spec.light.toFixed(1)}`, VIEW_W / 2, VIEW_H / 2 + 62, 15, PALETTE.hudDim, 'center', MONO);
  text(ctx, 'any key to start the clock', VIEW_W / 2, VIEW_H / 2 + 92, 14, `rgba(245,233,215,${0.5 + Math.sin(t * 4) * 0.3})`);
  ctx.restore();
}

export function drawPause(ctx) {
  veil(ctx, 0.6);
  panel(ctx, VIEW_W / 2 - 220, VIEW_H / 2 - 80, 440, 150, 18);
  text(ctx, 'PAUSED', VIEW_W / 2, VIEW_H / 2 - 20, 44, PALETTE.hudInk, 'center', 'Georgia, "DejaVu Serif", serif');
  text(ctx, 'P or Esc to return  ·  R to restart the run', VIEW_W / 2, VIEW_H / 2 + 30, 16, PALETTE.hudDim);
}

/** The full map: the floor as mapped so far, large, with a legend. Returns its layout for the mouse. */
export function drawFullMap(ctx, state, t) {
  veil(ctx, 0.78);
  const x = 90;
  const y = 120;
  const w = VIEW_W - 180;
  const h = VIEW_H - 250;
  ctx.fillStyle = '#0c0a12';
  ctx.beginPath();
  ctx.roundRect(x - 20, y - 60, w + 40, h + 130, 18);
  ctx.fill();
  panel(ctx, x - 20, y - 60, w + 40, h + 130, 18);
  text(ctx, `${state.floor.spec.name.toUpperCase()}  ·  MAPPED ${Math.round(mappedShare(state.fog, state.floor) * 100)}%`, x, y - 22, 22, PALETTE.hudInk, 'left');
  text(ctx, `${formatTime(floorTime(state))}  ·  ${state.steps} steps / par ${state.floor.par}`, x + w, y - 22, 20, PALETTE.flame, 'right', MONO);
  const layout = drawMap(ctx, state, x, y, w, h, t, true);
  const legend = [
    [PALETTE.flame, 'you'], ['#ffb347', 'walked'], ['#9d97b6', 'seen'], [PALETTE.exit, 'Dawn Door'],
    ['#ff6f91', 'rune / gate'], ['#b9a6ff', 'mirror pool'], [PALETTE.wax, 'wax'], ['#ff9b6b', 'tool'], [PALETTE.chalk, 'chalk'],
  ];
  let lx = x;
  for (const [color, name] of legend) {
    ctx.fillStyle = color;
    ctx.fillRect(lx, y + h + 34, 12, 12);
    text(ctx, name, lx + 18, y + h + 45, 15, PALETTE.hudDim, 'left', FONT, 'normal');
    ctx.font = `normal 15px ${FONT}`;
    lx += 36 + ctx.measureText(name).width;
  }
  text(ctx, 'click a mapped tile to walk there  ·  right-click to chalk  ·  M to close', x + w / 2, y + h + 66, 14, 'rgba(245,233,215,0.6)');
  return layout;
}

/** The floor-cleared tally: rows count up one by one, then the stars land. */
export function drawFloorClear(ctx, row, run, t, age, beaten, isLast) {
  veil(ctx, Math.min(0.7, age * 1.5));
  const burst = Math.max(0, 1 - age * 1.2);
  if (burst > 0) {
    const g = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, 10, VIEW_W / 2, VIEW_H / 2, 700);
    g.addColorStop(0, `rgba(200,255,240,${burst * 0.8})`);
    g.addColorStop(1, 'rgba(125,251,224,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
  const cx = VIEW_W / 2;
  const top = 136;
  panel(ctx, cx - 330, top, 660, 540, 20);
  drawDawnDoor(ctx, cx, top + 4, t, 1.6);
  text(ctx, isLast ? 'THE DAWN!' : 'FLOOR CLEARED', cx, top + 84, 46, PALETTE.exit, 'center', 'Georgia, "DejaVu Serif", serif');
  text(ctx, `${row.name}  ·  floor ${row.floor + 1} of ${FLOORS.length}`, cx, top + 116, 18, PALETTE.hudDim);
  const lines = [
    ['Time', formatTime(row.time) + (row.snuffs ? `  (+${row.snuffs * 15}s snuffed)` : '')],
    ['Steps', `${row.steps}  (par ${row.par}, ${row.steps <= row.par ? 'on par!' : `+${row.steps - row.par}`})`],
    ['Wax left', `${row.wax}`],
    ['Mapped', `${Math.round(row.mapped * 100)}% of the floor`],
    ['Walls broken', `${row.walls}`],
    ['Run so far', `${formatTime(run.totalTime)}  ·  ${run.totalSteps} steps`],
  ];
  lines.forEach(([k, v], n) => {
    const shown = age > 0.35 + n * 0.12;
    if (!shown) return;
    text(ctx, k, cx - 30, top + 168 + n * 36, 20, PALETTE.hudDim, 'right');
    text(ctx, v, cx - 10, top + 168 + n * 36, 20, PALETTE.hudInk, 'left', MONO);
  });
  for (let k = 0; k < 3; k += 1) {
    const landAt = 1.2 + k * 0.25;
    if (age < landAt) continue;
    const pop = Math.min(1, (age - landAt) * 5);
    star(ctx, cx - 80 + k * 80, top + 396, 26 * (0.6 + pop * 0.4) * (1 + Math.max(0, 1 - pop) * 0.5), k < row.stars, t);
  }
  if (beaten.length > 0 && age > 1.9) text(ctx, `New best ${beaten.join(' and ')}!`, cx, top + 436, 18, '#ffd36b');
  const next = FLOORS[row.floor + 1];
  if (next && age > 1.4) {
    ctx.fillStyle = 'rgba(255,200,140,0.08)';
    ctx.beginPath();
    ctx.roundRect(cx - 300, top + 448, 600, 52, 10);
    ctx.fill();
    text(ctx, `NEXT  ·  FLOOR ${row.floor + 2}  ·  ${next.name.toUpperCase()}  ·  ${next.cols}×${next.rows} rooms, light ${next.light.toFixed(1)}`, cx, top + 468, 14, PALETTE.flame);
    text(ctx, next.twist, cx, top + 490, 15, '#e9dccb', 'center', FONT, 'normal');
  }
  if (age > 1.6) {
    text(ctx, isLast ? 'ENTER to see the whole run' : 'ENTER or click to descend', cx, top + 526, 18, `rgba(245,233,215,${0.6 + Math.sin(t * 4) * 0.3})`);
  }
}

/** The end of a run: the dawn reached, or the last spark snuffed. */
export function drawRunEnd(ctx, run, t, won, records) {
  veil(ctx, 0.78);
  const cx = VIEW_W / 2;
  panel(ctx, cx - 380, 90, 760, 620, 20);
  if (won) drawDawnDoor(ctx, cx, 92, t, 2);
  else drawFlame(ctx, cx, 120, t, 0.05, 2, false, 0, 1.1);
  text(ctx, won ? 'YOU BROUGHT THE DAWN' : 'THE FLAME IS OUT', cx, 190, 44, won ? PALETTE.exit : '#ff9b8a', 'center', 'Georgia, "DejaVu Serif", serif');
  text(ctx, `${rankTitle(run)}  ·  seed ${run.seed}`, cx, 226, 20, PALETTE.flame);
  const headY = 272;
  text(ctx, 'FLOOR', cx - 330, headY, 13, PALETTE.hudDim, 'left');
  text(ctx, 'TIME', cx + 20, headY, 13, PALETTE.hudDim, 'right');
  text(ctx, 'STEPS / PAR', cx + 170, headY, 13, PALETTE.hudDim, 'right');
  text(ctx, 'STARS', cx + 320, headY, 13, PALETTE.hudDim, 'right');
  run.floors.forEach((row, n) => {
    const y = headY + 36 + n * 38;
    text(ctx, `${row.floor + 1}. ${row.name}`, cx - 330, y, 19, PALETTE.hudInk, 'left');
    text(ctx, formatTime(row.time), cx + 20, y, 19, PALETTE.hudInk, 'right', MONO);
    text(ctx, `${row.steps} / ${row.par}`, cx + 170, y, 19, PALETTE.hudInk, 'right', MONO);
    for (let k = 0; k < 3; k += 1) star(ctx, cx + 250 + k * 26, y - 7, 10, k < row.stars, t);
  });
  const y = headY + 36 + 6 * 38 + 20;
  ctx.fillStyle = PALETTE.hudLine;
  ctx.fillRect(cx - 330, y - 26, 660, 1.5);
  text(ctx, 'TOTAL', cx - 330, y + 4, 20, PALETTE.flame, 'left');
  text(ctx, formatTime(run.totalTime), cx + 20, y + 4, 22, PALETTE.flame, 'right', MONO);
  text(ctx, String(run.totalSteps), cx + 170, y + 4, 22, PALETTE.flame, 'right', MONO);
  text(ctx, `${run.totalStars} / ${FLOORS.length * 3}`, cx + 320, y + 4, 22, PALETTE.flame, 'right', MONO);
  const best = records.bestRunTime === null ? 'none yet' : formatTime(records.bestRunTime);
  text(ctx, `Best run ${best}  ·  runs finished ${records.runs}`, cx, y + 46, 16, PALETTE.hudDim);
  text(ctx, 'ENTER for a new descent  ·  N for a new warren', cx, y + 80, 18, `rgba(245,233,215,${0.6 + Math.sin(t * 4) * 0.3})`);
}
