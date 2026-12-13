// Boot and the one loop. The game moves between screens: title, floor intro, play, pause, full
// map, floor cleared and run end. Play advances in fixed 1/60 s ticks; what the rules report
// (finds, gates, snuffs, the exit) becomes sound, sparks of light and the toast line.
//
// ?seed=N fixes the warren. ?shot=NAME stages a screenshot scene (see shots.js) instead of
// running the loop, paints it and sets window.__shotReady.
import { FLOORS, SPARKS_START, TICK, VIEW_H, VIEW_W } from './config.js';
import { buildFloor } from './floor-builder.js';
import {
  bufferStep, createFloorState, planRoute, playerPosition, tickFloor, toggleChalk, useFlare, usePick,
} from './floor-state.js';
import { mappedShare } from './fog-of-war.js';
import { createInput } from './input.js';
import { mapLayout, tileAtMapPoint } from './map-view.js';
import { BURSTS, createParticles } from './particles.js';
import { createAudio } from './audio.js';
import { createMazeRenderer, drawWorld, tileAtScreen } from './render-maze.js';
import { drawHud, MINIMAP } from './render-hud.js';
import { drawFloorClear, drawFloorIntro, drawFullMap, drawPause, drawRunEnd, drawTitle } from './render-screens.js';
import { createRunStats, loadRecords, recordFloor, updateRecords } from './run-stats.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const TOAST_SECONDS = 2.6;

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const canvas = document.getElementById('game');
const status = document.getElementById('status');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');
const mazeRenderer = createMazeRenderer();

const EVENT_LOOK = {
  wax: { burst: 'wax', color: '#ffe39a' },
  tool: { burst: 'key', color: '#ffb38a' },
  key: { burst: 'key', color: '#ffd36b' },
  gate: { burst: 'key', color: '#c8f7e8' },
  locked: { color: '#ff9b8a' },
  break: { burst: 'stone', color: '#e9dccb' },
  flare: { burst: 'flare', color: '#ffe9a8' },
  pool: { burst: 'pool', color: '#d6cbff' },
  drain: { burst: 'drain', color: '#c8a6ff' },
  snuff: { burst: 'snuff', color: '#ff9b8a' },
  exit: { burst: 'dawn', color: '#7dfbe0' },
  spotExit: { color: '#7dfbe0' },
  denied: { color: '#ff9b8a' },
  chalk: {},
};

function newSeed() {
  return Math.floor(Math.random() * 90000) + 10000;
}

/** A floor for the title's backdrop: fully mapped, with a flame wandering it by itself. */
function createTitleDemo(seed) {
  const floor = buildFloor(seed, 2);
  const state = createFloorState(floor, { sparks: 3, picks: 0, flares: 0 });
  state.fog.explored.fill(1);
  for (const i of floor.items.keys()) state.seen.add(i);
  state.shades = [];
  return state;
}

function runGame() {
  const input = createInput(canvas);
  const audio = createAudio();
  const particles = createParticles(7);
  const game = {
    screen: 'title',
    seed: Number.isInteger(seedParam) ? seedParam : newSeed(),
    records: loadRecords(),
    run: null,
    state: null,
    carry: null,
    toast: null,
    clearRow: null,
    clearAge: 0,
    beaten: [],
    introAge: 0,
    won: false,
    demo: null,
    cam: [0, 0],
    mapBox: null,
  };
  game.demo = createTitleDemo(game.seed);

  function announce(message) {
    status.textContent = message;
  }

  function showToast(text, color) {
    if (game.toast && game.toast.text === text && game.toast.life > 0.5) {
      game.toast.life = TOAST_SECONDS;
      return;
    }
    game.toast = { text, color, life: TOAST_SECONDS, max: TOAST_SECONDS };
    announce(text);
  }

  function beginFloor(index) {
    const floor = buildFloor(game.seed, index);
    game.state = createFloorState(floor, game.carry);
    game.screen = 'intro';
    game.introAge = 0;
    game.toast = null;
    particles.list.length = 0;
    announce(`Floor ${index + 1}: ${floor.spec.name}. ${floor.spec.twist}`);
  }

  function startRun() {
    game.run = createRunStats(game.seed);
    game.carry = { sparks: SPARKS_START, picks: 0, flares: 0 };
    beginFloor(0);
  }

  function finishFloor() {
    const s = game.state;
    game.clearRow = recordFloor(game.run, s, mappedShare(s.fog, s.floor));
    const last = s.floor.index === FLOORS.length - 1;
    game.beaten = updateRecords(game.records, game.clearRow, game.run, last);
    game.carry = { sparks: s.sparks, picks: s.picks, flares: s.flares };
    game.screen = 'clear';
    game.clearAge = 0;
    announce(`Floor cleared in ${game.clearRow.steps} steps, par ${game.clearRow.par}. ${game.clearRow.stars} stars.`);
  }

  function handleEvents() {
    const s = game.state;
    for (const e of s.events) {
      const look = EVENT_LOOK[e.type] ?? {};
      audio.play(e.type);
      if (look.burst) particles.burst(e.x, e.y, e.type === 'exit' ? 70 : e.type === 'flare' ? 60 : 18, BURSTS[look.burst]);
      if (e.text) showToast(e.text, look.color);
    }
    s.events.length = 0;
  }

  function clickInPlay(action) {
    const s = game.state;
    const m = MINIMAP;
    let tile = -1;
    if (action.x >= m.x && action.x <= m.x + m.w && action.y >= m.y && action.y <= m.y + m.h) {
      const layout = mapLayout(s, m.x + m.pad, m.y + m.head + 6, m.w - m.pad * 2, m.h - m.head - m.pad - 6);
      tile = tileAtMapPoint(s, layout, action.x, action.y);
    } else tile = tileAtScreen(s, game.cam[0], game.cam[1], action.x, action.y);
    if (tile < 0) return;
    if (action.type === 'rightClick') toggleChalk(s, tile);
    else if (!planRoute(s, tile)) audio.play('denied');
  }

  function handleActions() {
    for (const action of input.take()) {
      audio.unlock();
      if (action.type === 'mute') {
        showToast(audio.toggleMute() ? 'Sound off (Q)' : 'Sound on (Q)');
        continue;
      }
      if (game.screen === 'title') {
        if (action.type === 'newSeed') {
          game.seed = newSeed();
          game.demo = createTitleDemo(game.seed);
          audio.play('click');
        } else if (action.type === 'confirm' || action.type === 'click') {
          audio.play('click');
          startRun();
        }
      } else if (game.screen === 'intro') {
        if (action.type === 'pause') game.screen = 'pause';
        else if (game.introAge > 0.25) {
          game.screen = 'play';
          if (action.type === 'dir') bufferStep(game.state, action.dir);
        }
      } else if (game.screen === 'play') {
        const s = game.state;
        if (action.type === 'dir') bufferStep(s, action.dir);
        else if (action.type === 'pick') usePick(s);
        else if (action.type === 'flare') useFlare(s);
        else if (action.type === 'chalk') toggleChalk(s, s.player.y * s.floor.grid.w + s.player.x);
        else if (action.type === 'map') game.screen = 'map';
        else if (action.type === 'pause') {
          game.screen = 'pause';
          announce('Paused.');
        } else if (action.type === 'click' || action.type === 'rightClick') clickInPlay(action);
      } else if (game.screen === 'pause') {
        if (action.type === 'pause' || action.type === 'confirm') game.screen = 'play';
        else if (action.type === 'restart') game.screen = 'title';
      } else if (game.screen === 'map') {
        if (action.type === 'map' || action.type === 'pause' || action.type === 'confirm') game.screen = 'play';
        else if ((action.type === 'click' || action.type === 'rightClick') && game.mapBox) {
          const tile = tileAtMapPoint(game.state, game.mapBox, action.x, action.y);
          if (tile >= 0) {
            if (action.type === 'rightClick') toggleChalk(game.state, tile);
            else if (planRoute(game.state, tile)) game.screen = 'play';
            else audio.play('denied');
          }
        }
      } else if (game.screen === 'clear') {
        if ((action.type === 'confirm' || action.type === 'click') && game.clearAge > 1.0) {
          if (game.state.floor.index === FLOORS.length - 1) {
            game.won = true;
            game.screen = 'end';
          } else beginFloor(game.state.floor.index + 1);
        }
      } else if (game.screen === 'end') {
        if (action.type === 'newSeed') {
          game.seed = newSeed();
          startRun();
        } else if (action.type === 'confirm' || action.type === 'click') startRun();
      }
    }
  }

  function stepPlay(dt) {
    const s = game.state;
    const before = s.steps;
    tickFloor(s, dt, input.heldDirection());
    if (s.steps > before) audio.play('step');
    handleEvents();
    if (s.status === 'cleared') finishFloor();
    else if (s.status === 'dead') {
      game.won = false;
      game.screen = 'end';
      announce('The flame is out. Press Enter to try again.');
    }
  }

  function stepDemo(dt) {
    const d = game.demo;
    if (d.route.length === 0 && d.player.t >= 1) {
      const grid = d.floor.grid;
      for (let tries = 0; tries < 20; tries += 1) {
        const i = d.rng.int(grid.w * grid.h);
        if (grid.tiles[i] === 1 && planRoute(d, i)) break;
      }
    }
    d.wax = 100;
    tickFloor(d, dt, -1);
    d.events.length = 0;
  }

  let accumulator = 0;
  let last = performance.now();
  let emberClock = 0;

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const t = now / 1000;
    handleActions();
    accumulator += dt;
    while (accumulator >= TICK) {
      accumulator -= TICK;
      if (game.screen === 'title') stepDemo(TICK);
      else if (game.screen === 'play') stepPlay(TICK);
    }
    if (game.screen === 'intro') game.introAge += dt;
    if (game.screen === 'clear') game.clearAge += dt;
    if (game.toast) game.toast.life -= dt;
    particles.update(dt);
    if (game.screen === 'play') {
      emberClock += dt;
      if (emberClock > 0.12) {
        emberClock = 0;
        const [px, py] = playerPosition(game.state);
        particles.burst(px, py - 0.4, 1, BURSTS.ember);
      }
    }
    render(t);
  }

  function render(t) {
    if (game.screen === 'title') {
      drawWorld(ctx, mazeRenderer, game.demo, t, null);
      drawTitle(ctx, t, game.seed, game.records);
      return;
    }
    const s = game.state;
    game.cam = drawWorld(ctx, mazeRenderer, s, t, particles);
    if (game.screen !== 'end') drawHud(ctx, s, game.run.totalTime, game.screen === 'play' ? game.toast : null, t);
    if (game.screen === 'intro') drawFloorIntro(ctx, s.floor, t, Math.min(1, game.introAge * 4));
    else if (game.screen === 'pause') drawPause(ctx);
    else if (game.screen === 'map') game.mapBox = drawFullMap(ctx, s, t);
    else if (game.screen === 'clear') drawFloorClear(ctx, game.clearRow, game.run, t, game.clearAge, game.beaten, s.floor.index === FLOORS.length - 1);
    else if (game.screen === 'end') drawRunEnd(ctx, game.run, t, game.won, game.records);
  }

  // Leaving the tab pauses a floor in play rather than letting the wax burn unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.screen === 'play') game.screen = 'pause';
  });

  announce('Emberwick. Press Enter or click to begin.');
  requestAnimationFrame(frame);
}

function runShot(name) {
  const floorParam = Number.parseInt(params.get('floor') ?? '', 10);
  const scene = stageShot(name, Number.isInteger(seedParam) ? seedParam : 1, Number.isInteger(floorParam) ? floorParam : null);
  let painted = 0;
  function paint() {
    scene.draw(ctx, mazeRenderer);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

const shot = params.get('shot');
if (shot) runShot(shot);
else runGame();
