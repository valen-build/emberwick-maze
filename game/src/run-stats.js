// The run's scorekeeping: each floor's time, steps against par and stars, the run's totals, and
// the best records kept in the browser between visits.
import { FLOORS, RECORD_KEY } from './config.js';

/** Stars for a cleared floor: one for the exit, one for a tidy route, one for a clean, near-par run. */
export function starsFor(steps, par, snuffs) {
  let stars = 1;
  if (steps <= Math.ceil(par * 1.6)) stars += 1;
  if (steps <= Math.ceil(par * 1.25) && snuffs === 0) stars += 1;
  return stars;
}

export function createRunStats(seed) {
  return { seed, floors: [], totalTime: 0, totalSteps: 0, totalStars: 0, snuffs: 0 };
}

/** Records a cleared floor and returns its result row. */
export function recordFloor(run, state, mapped) {
  const time = state.clock + state.penalty;
  const row = {
    floor: state.floor.index,
    name: state.floor.spec.name,
    time,
    steps: state.steps,
    par: state.floor.par,
    stars: starsFor(state.steps, state.floor.par, state.snuffs),
    wax: Math.max(0, Math.round(state.wax)),
    mapped,
    snuffs: state.snuffs,
    walls: state.wallsBroken,
  };
  run.floors.push(row);
  run.totalTime += time;
  run.totalSteps += state.steps;
  run.totalStars += row.stars;
  run.snuffs += state.snuffs;
  return row;
}

/** A title earned by how the run went. */
export function rankTitle(run) {
  const max = FLOORS.length * 3;
  if (run.floors.length < FLOORS.length) return run.floors.length >= 3 ? 'Tunnel Moth' : 'Flickering Wick';
  if (run.totalStars >= max) return 'Dawnbringer';
  if (run.totalStars >= max - 3) return 'Kiln-Walker';
  if (run.totalStars >= max - 7) return 'Lamplighter';
  return 'Ember Scout';
}

export function formatTime(seconds) {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${String(m).padStart(2, '0')}:${rest.toFixed(1).padStart(4, '0')}`;
}

export function loadRecords() {
  try {
    const raw = window.localStorage.getItem(RECORD_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // Storage may be off (a private window): records then last this visit only.
  }
  return { bestRunTime: null, bestStars: 0, runs: 0, floorBest: {} };
}

/** Folds a finished floor or run into the records; returns which records it beat. */
export function updateRecords(records, row, run, finished) {
  const beaten = [];
  const prev = records.floorBest[row.floor];
  if (!prev || row.time < prev.time) {
    records.floorBest[row.floor] = { time: row.time, steps: row.steps };
    if (prev) beaten.push('floor time');
  }
  if (finished) {
    records.runs += 1;
    if (records.bestRunTime === null || run.totalTime < records.bestRunTime) {
      if (records.bestRunTime !== null) beaten.push('run time');
      records.bestRunTime = run.totalTime;
    }
    if (run.totalStars > records.bestStars) records.bestStars = run.totalStars;
  }
  try {
    window.localStorage.setItem(RECORD_KEY, JSON.stringify(records));
  } catch {
    // See loadRecords.
  }
  return beaten;
}
