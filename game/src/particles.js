// Small bursts of light and stone: embers off the flame, grit from a broken wall, sparks from a
// flare, ripples from a pool and the shower of dawn when a floor is cleared. World-space pixels,
// seeded so a staged screenshot looks the same every time.
import { TILE } from './config.js';
import { createRng } from './rng.js';

export function createParticles(seed = 99) {
  const rng = createRng(seed);
  const list = [];
  return {
    list,
    /** A burst of n particles at tile (tx, ty). */
    burst(tx, ty, n, style) {
      const cx = tx * TILE + TILE / 2;
      const cy = ty * TILE + TILE / 2;
      for (let k = 0; k < n; k += 1) {
        const a = rng.next() * Math.PI * 2;
        const speed = style.speed * (0.4 + rng.next() * 0.8);
        list.push({
          x: cx + (rng.next() - 0.5) * (style.spread ?? 8),
          y: cy + (rng.next() - 0.5) * (style.spread ?? 8),
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed - (style.lift ?? 0),
          life: style.life * (0.6 + rng.next() * 0.6),
          max: style.life,
          size: style.size * (0.6 + rng.next() * 0.8),
          color: rng.pick(style.colors),
          gravity: style.gravity ?? 0,
          glow: style.glow ?? true,
        });
      }
    },
    update(dt) {
      for (const p of list) {
        p.life -= dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += p.gravity * dt;
        p.vx *= 1 - dt * 1.5;
      }
      for (let k = list.length - 1; k >= 0; k -= 1) if (list[k].life <= 0) list.splice(k, 1);
    },
    draw(ctx, camX, camY) {
      ctx.save();
      for (const p of list) {
        const a = Math.max(0, p.life / p.max);
        ctx.globalCompositeOperation = p.glow ? 'lighter' : 'source-over';
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x - camX, p.y - camY, p.size * (p.glow ? 0.6 + a * 0.4 : 1), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    },
  };
}

export const BURSTS = {
  wax: { speed: 60, life: 0.7, size: 3, colors: ['#ffe39a', '#ffb347', '#fff3c4'], lift: 40 },
  key: { speed: 90, life: 0.9, size: 3.5, colors: ['#ffffff', '#ffd36b'], lift: 20 },
  stone: { speed: 160, life: 0.8, size: 3.5, colors: ['#8a7a8f', '#5a4a60', '#c0b0b8'], gravity: 300, glow: false, spread: 18 },
  flare: { speed: 260, life: 1.2, size: 3, colors: ['#ffef9a', '#ff9b4a', '#ffffff'], gravity: 40 },
  pool: { speed: 70, life: 0.8, size: 3, colors: ['#b9a6ff', '#e6dcff', '#8ff0ff'] },
  dawn: { speed: 240, life: 1.6, size: 4, colors: ['#7dfbe0', '#fffbe0', '#ffd36b'], lift: 30, spread: 12 },
  drain: { speed: 110, life: 0.7, size: 4, colors: ['#8f6bff', '#2a1844', '#c8a6ff'] },
  snuff: { speed: 50, life: 1.4, size: 5, colors: ['#5a5560', '#3a3540', '#807888'], lift: 50, glow: false },
  ember: { speed: 20, life: 0.9, size: 1.8, colors: ['#ffb347', '#ff7a2b'], lift: 45, spread: 10 },
};
