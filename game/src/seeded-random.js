// seeded-random.js — deterministic pseudo-random helpers for Metro Air — Skyline Run.
// The whole world (city scatter, tree scatter, cloud placement) is derived from
// one integer seed so screenshot captures and play sessions are reproducible.

/** Create a mulberry32 generator: tiny, fast and identical on every machine. */
export function createSeededRandom(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) | 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), 1 | t);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Turn a short text tag into a stable 32-bit seed value. */
export function hashSeedString(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Read the ?seed= query parameter, falling back to the house default of 1. */
export function readSeedFromUrl(search) {
  const params = new URLSearchParams(search || '');
  const raw = parseInt(params.get('seed') || '1', 10);
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
}

/** Pick a float in [min, max) from the generator. */
export function randomRange(rng, min, max) {
  return min + rng() * (max - min);
}

/** Pick an integer in [min, max] inclusive from the generator. */
export function randomInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}
