// Keyboard and mouse. Direction keys are tracked as held (for gliding on) and as presses (so a
// tap made mid-step is buffered, never lost); other keys and clicks arrive as a queue of actions.
// Mouse points come in canvas coordinates, whatever size the window scales the canvas to.
import { VIEW_H, VIEW_W } from './config.js';

const DIR_KEYS = {
  ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3,
};
const ACTION_KEYS = {
  Enter: 'confirm', Space: 'confirm', KeyE: 'pick', KeyF: 'flare', KeyC: 'chalk', KeyM: 'map', Tab: 'map',
  KeyP: 'pause', Escape: 'pause', KeyR: 'restart', KeyN: 'newSeed', KeyQ: 'mute',
};

export function createInput(canvas) {
  const held = [];
  const queue = [];
  let pointer = { x: 0, y: 0, inside: false };

  function toCanvas(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * VIEW_W, y: ((e.clientY - rect.top) / rect.height) * VIEW_H };
  }

  window.addEventListener('keydown', (e) => {
    const dir = DIR_KEYS[e.code];
    if (dir !== undefined) {
      e.preventDefault();
      if (!held.includes(dir)) held.push(dir);
      if (!e.repeat) queue.push({ type: 'dir', dir });
      return;
    }
    const action = ACTION_KEYS[e.code];
    if (action) {
      e.preventDefault();
      if (!e.repeat) queue.push({ type: action });
    } else if (!e.repeat) queue.push({ type: 'any' });
  });
  window.addEventListener('keyup', (e) => {
    const dir = DIR_KEYS[e.code];
    if (dir !== undefined) {
      const k = held.indexOf(dir);
      if (k >= 0) held.splice(k, 1);
    }
  });
  window.addEventListener('blur', () => {
    held.length = 0;
  });
  canvas.addEventListener('mousedown', (e) => {
    const p = toCanvas(e);
    queue.push({ type: e.button === 2 ? 'rightClick' : 'click', x: p.x, y: p.y });
  });
  canvas.addEventListener('mousemove', (e) => {
    const p = toCanvas(e);
    pointer = { x: p.x, y: p.y, inside: true };
  });
  canvas.addEventListener('mouseleave', () => {
    pointer.inside = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    /** The most recently pressed direction still held, or -1. */
    heldDirection() {
      return held.length > 0 ? held[held.length - 1] : -1;
    },
    take() {
      return queue.splice(0, queue.length);
    },
    pointer() {
      return pointer;
    },
  };
}
