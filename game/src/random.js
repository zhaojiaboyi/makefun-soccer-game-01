// Backstreet Strikers — seeded randomness.
// Every random choice in a match comes from one of these, never from
// Math.random, so the same seed always replays the same match. That is
// what makes the staged screenshot scenes and the headless balance
// sweeps reproducible.

// Mulberry32: small, fast, good enough for a game.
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

// A little toolkit around one stream, so call sites read like intent
// instead of arithmetic.
export function makeRng(seed) {
  const next = mulberry32(seed);
  return {
    next,
    // Uniform float in [a, b).
    range(a, b) {
      return a + (b - a) * next();
    },
    // Uniform integer in [a, b] inclusive.
    int(a, b) {
      return a + Math.floor(next() * (b - a + 1));
    },
    // True with the given probability.
    chance(p) {
      return next() < p;
    },
    // One element of an array, uniformly.
    pick(list) {
      return list[Math.floor(next() * list.length)];
    },
    // Fisher-Yates shuffle, in place, on this stream. The match loop
    // shuffles the acting order every step with this: it is what keeps
    // the first team in the players array from always acting first.
    shuffle(list) {
      for (let i = list.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        const tmp = list[i];
        list[i] = list[j];
        list[j] = tmp;
      }
      return list;
    },
  };
}

// Turn a short string into a stable 32-bit seed, for the rare call site
// that has a name instead of a number.
export function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
