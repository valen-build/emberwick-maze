// Seeded randomness: the same seed always builds the same warren, so a run can be shared and the
// screenshot scenes are reproducible. mulberry32, a small fast 32-bit generator.

/** A generator of floats in [0, 1) from a 32-bit seed, with helpers for ints, picks and shuffles. */
export function createRng(seed) {
  let state = seed >>> 0;
  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  return {
    next,
    int(n) {
      return Math.floor(next() * n);
    },
    range(lo, hi) {
      return lo + next() * (hi - lo);
    },
    pick(list) {
      return list[Math.floor(next() * list.length)];
    },
    shuffle(list) {
      for (let i = list.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        const tmp = list[i];
        list[i] = list[j];
        list[j] = tmp;
      }
      return list;
    },
    chance(p) {
      return next() < p;
    },
  };
}

/** Mixes a run seed with a floor number so each floor has its own stream. */
export function floorSeed(runSeed, floorIndex) {
  let h = (runSeed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (floorIndex + 1) * 0x85ebca6b, 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}
