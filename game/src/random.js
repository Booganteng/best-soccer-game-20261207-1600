// random.js — one clear job: a small seeded RNG (mulberry32).
// The match seeds it, so a staged screenshot scene is reproducible.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pick one item from an array with the given rng.
export function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

// A number in [min, max) from the given rng.
export function range(rng, min, max) {
  return min + rng() * (max - min);
}
