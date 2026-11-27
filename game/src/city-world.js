// city-world.js — the Metro Air city: a procedural, seeded skyline on a
// bay coast. An analytic ground function (flat city plateau, sloping bay
// shore) plus generated mesh data for terrain, water, the tower city with
// shader-lit windows, baked golden-hour building shadows, the airport,
// bridges, park trees and layered clouds. Everything derives from the
// seed, so staged renders are reproducible.

import { GeometryBuilder } from './geometry-builder.js';
import { createSeededRandom, randomRange } from './seeded-random.js';
import { SUN_DIRECTION } from './render-webgl.js';

export const WORLD_HALF = 2400; // metres from centre to edge of the chart
export const SEA_LEVEL = 0;
export const GROUND_Y = 3;      // city plateau height above the bay
export const DOWNTOWN = { x: -150, z: -50 };

/** Metro International runway: long, wide, along Z on the city's east edge. */
export const INTL_RUNWAY = { x: 1560, zMin: -820, zMax: 1020, width: 60, elevation: GROUND_Y };

/** Green park rectangles (x0, z0, x1, z1) cut into the street grid. */
export const PARK_RECTS = [
  { x0: 180, z0: 420, x1: 470, z1: 650 },
  { x0: -830, z0: 560, x1: -560, z1: 810 },
  { x0: -360, z0: -1260, x1: -70, z1: -1010 },
];

/** Airport reservation: no city buildings inside this rectangle. */
const AIRPORT_ZONE = { x0: 1100, x1: 2100, z0: -1100, z1: 1560 };

function smoothstep(edge0, edge1, x) {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** X coordinate of the shoreline at a given z (the bay fills the west). */
export function shoreXAt(z) {
  return -1480 + 60 * Math.sin(z * 0.0009);
}

/** The river: a north-south channel just west of the airport. */
export const RIVER = { x0: 940, x1: 1090 };

/** Terrain height in metres at world (x, z). Pure and deterministic. */
export function terrainHeightAt(x, z) {
  const shore = shoreXAt(z);
  const t = smoothstep(shore - 55, shore + 65, x);
  // Land plateau at GROUND_Y blending down to the bay bed at -7.
  let h = -7 + (GROUND_Y + 7) * t;
  // Carve the river channel (bed at -5, grassy banks either side).
  const inRiver = smoothstep(RIVER.x0 - 15, RIVER.x0 + 30, x)
    * (1 - smoothstep(RIVER.x1 - 30, RIVER.x1 + 15, x));
  h = Math.min(h, GROUND_Y - 8 * inRiver);
  return h;
}

/** True when (x, z) sits on a strip's paved rectangle. */
export function isOnStrip(strip, x, z) {
  return Math.abs(x - strip.x) <= strip.width / 2 && z >= strip.zMin && z <= strip.zMax;
}

/** Deterministic 2D value noise in 0..1 (integer hash, no state). */
function hashNoise(x, z) {
  let h = (Math.floor(x) * 374761393 + Math.floor(z) * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const s = (a, b) => hashNoise(a, b);
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return s(xi, zi) * (1 - u) * (1 - v) + s(xi + 1, zi) * u * (1 - v)
    + s(xi, zi + 1) * (1 - u) * v + s(xi + 1, zi + 1) * u * v;
}

function inRect(x, z, r, pad = 0) {
  return x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad;
}

function inPark(x, z, pad = 0) {
  return PARK_RECTS.some((r) => inRect(x, z, r, pad));
}

// ------------------------------------------------------------- city layout
let cityCache = null;

/**
 * Generate the deterministic building list for a seed. Ring spots are
 * kept clear of towers so the ring course threads open sky. Cached:
 * the city and its shadow pass share one generation.
 */
function generateCity(seed, ringSpots) {
  if (cityCache && cityCache.seed === seed) return cityCache;
  const rng = createSeededRandom(seed * 131 + 7);
  const buildings = [];
  const palettes = [
    [0.34, 0.44, 0.55], // blue glass
    [0.28, 0.38, 0.50], // deep glass
    [0.56, 0.53, 0.49], // pale concrete
    [0.50, 0.40, 0.32], // warm brick
    [0.44, 0.46, 0.50], // silver
    [0.60, 0.58, 0.54], // limestone
  ];
  const clearOfRings = (x, z, r) => !ringSpots.some((s) => Math.hypot(x - s.x, z - s.z) < r);
  for (let gx = -1820; gx <= 1560; gx += 130) {
    for (let gz = -1820; gz <= 1820; gz += 130) {
      const bx = gx + 65 + randomRange(rng, -13, 13);
      const bz = gz + 65 + randomRange(rng, -13, 13);
      const d = Math.hypot(bx - DOWNTOWN.x, bz - DOWNTOWN.z);
      if (d > 1480) continue;
      if (bx < shoreXAt(bz) + 55) continue;
      if (bx > RIVER.x0 - 35 && bx < RIVER.x1 + 35) continue;
      if (inPark(bx, bz, 16) || inRect(bx, bz, AIRPORT_ZONE)) continue;
      if (!clearOfRings(bx, bz, 108)) continue;
      let h, w;
      if (d < 380) { h = randomRange(rng, 118, 196); w = randomRange(rng, 54, 84); }
      else if (d < 720) { h = randomRange(rng, 55, 142); w = randomRange(rng, 48, 76); }
      else if (d < 1100) { h = randomRange(rng, 30, 76); w = randomRange(rng, 42, 66); }
      else { h = randomRange(rng, 16, 38); w = randomRange(rng, 38, 58); }
      buildings.push({
        x: bx, z: bz, w, d: w * randomRange(rng, 0.8, 1.15), h,
        color: palettes[Math.floor(rng() * palettes.length)],
        roof: rng() < 0.42,
      });
    }
  }
  // Suburban houses: small pitched-roof homes ringing the city.
  const houses = [];
  const houseColors = [
    [0.72, 0.66, 0.58], [0.66, 0.60, 0.52], [0.70, 0.62, 0.50],
    [0.62, 0.64, 0.60], [0.74, 0.68, 0.60], [0.58, 0.60, 0.66],
  ];
  const roofColors = [[0.42, 0.26, 0.18], [0.30, 0.30, 0.34], [0.48, 0.32, 0.22]];
  for (let hx = -2340; hx <= 2340; hx += 68) {
    for (let hz = -2340; hz <= 2340; hz += 68) {
      if (rng() > 0.40) continue;
      const x = hx + randomRange(rng, -12, 12), z = hz + randomRange(rng, -12, 12);
      const d = Math.hypot(x - DOWNTOWN.x, z - DOWNTOWN.z);
      if (d < 1230 || d > 2350) continue;
      if (x < shoreXAt(z) + 45) continue;
      if (x > RIVER.x0 - 25 && x < RIVER.x1 + 25) continue;
      if (inPark(x, z, 8) || inRect(x, z, AIRPORT_ZONE)) continue;
      if (!clearOfRings(x, z, 100)) continue;
      houses.push({
        x, z, w: randomRange(rng, 13, 19), h: randomRange(rng, 6.5, 10.5),
        color: houseColors[Math.floor(rng() * houseColors.length)],
        roof: roofColors[Math.floor(rng() * roofColors.length)],
        yaw: (Math.floor(rng() * 4) * Math.PI) / 2,
      });
    }
  }
  cityCache = { seed, buildings, houses };
  return cityCache;
}

/** Ground paint for a terrain vertex: concrete, parks, suburbs, shore. */
function terrainColorAt(x, z, h) {
  const n = valueNoise(x * 0.012, z * 0.012) * 0.6 + valueNoise(x * 0.11, z * 0.11) * 0.4;
  if (h < 0.4) { // bay bed
    const deep = Math.min(1, -h / 7);
    return [0.13 + n * 0.03, 0.20 + n * 0.03, 0.24 - deep * 0.05];
  }
  if (h < 2.3) { // concrete embankment along the shore
    const g = 0.44 + n * 0.05;
    return [g, g * 0.99, g * 0.95];
  }
  if (inPark(x, z)) {
    return [0.17 + n * 0.07, 0.38 + n * 0.10, 0.15 + n * 0.04];
  }
  if (inRect(x, z, AIRPORT_ZONE)) {
    // Airfield grass: green-brown variation between the concrete works.
    return [0.29 + n * 0.06, 0.39 + n * 0.07, 0.23 + n * 0.03];
  }
  const d = Math.hypot(x - DOWNTOWN.x, z - DOWNTOWN.z);
  if (d > 1250) { // suburb lawns and plots
    return [0.26 + n * 0.08, 0.38 + n * 0.09, 0.19 + n * 0.04];
  }
  const g = 0.335 + n * 0.055; // downtown concrete
  return [g, g * 1.0, g * 0.96];
}

/** Build the ground grid mesh (positions, normals, colours, indices). */
export function buildTerrainMeshData(segments = 190) {
  const size = WORLD_HALF * 2;
  const step = size / segments;
  const positions = [], normals = [], colors = [], indices = [];
  const heightAt = (i, j) => terrainHeightAt(-WORLD_HALF + i * step, -WORLD_HALF + j * step);
  for (let j = 0; j <= segments; j++) {
    for (let i = 0; i <= segments; i++) {
      const x = -WORLD_HALF + i * step, z = -WORLD_HALF + j * step;
      const h = heightAt(i, j);
      const slopeX = (heightAt(i + 1, j) - heightAt(i - 1, j)) / (2 * step);
      const slopeZ = (heightAt(i, j + 1) - heightAt(i, j - 1)) / (2 * step);
      let nx = -slopeX, ny = 1, nz = -slopeZ;
      const nl = Math.hypot(nx, ny, nz) || 1;
      positions.push(x, h, z);
      normals.push(nx / nl, ny / nl, nz / nl);
      const c = terrainColorAt(x, z, h);
      colors.push(c[0], c[1], c[2]);
    }
  }
  const row = segments + 1;
  for (let j = 0; j < segments; j++) {
    for (let i = 0; i < segments; i++) {
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    indices: new Uint32Array(indices),
  };
}

/** Build the bay: one large plane, coloured by the depth beneath it. */
export function buildWaterMeshData() {
  const seg = 30, size = WORLD_HALF * 2 + 2800, step = size / seg;
  const positions = [], normals = [], colors = [], indices = [];
  const shallow = [0.13, 0.44, 0.45], deep = [0.03, 0.19, 0.33];
  for (let j = 0; j <= seg; j++) {
    for (let i = 0; i <= seg; i++) {
      const x = -size / 2 + i * step, z = -size / 2 + j * step;
      positions.push(x, SEA_LEVEL, z);
      normals.push(0, 1, 0);
      const depth = Math.max(0, -terrainHeightAt(x, z));
      const t = smoothstep(0.5, 8.5, depth);
      colors.push(
        shallow[0] + (deep[0] - shallow[0]) * t,
        shallow[1] + (deep[1] - shallow[1]) * t,
        shallow[2] + (deep[2] - shallow[2]) * t,
      );
    }
  }
  const row = seg + 1;
  for (let j = 0; j < seg; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * row + i, b = a + 1, c = a + row, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    colors: new Float32Array(colors),
    indices: new Uint32Array(indices),
  };
}

/** The city itself: towers, mid-rise, houses, roads and avenue lights. */
export function buildCityMeshData(seed, ringSpots) {
  const { buildings, houses } = generateCity(seed, ringSpots);
  const builder = new GeometryBuilder();
  for (const b of buildings) {
    builder.addBox(b.x, GROUND_Y + b.h / 2, b.z, b.w, b.h, b.d, b.color);
    if (b.roof) {
      builder.addBox(b.x, GROUND_Y + b.h + 1.4, b.z, b.w * 0.38, 2.8, b.d * 0.38, [0.30, 0.30, 0.32]);
    }
    // A darker podium base so towers meet the street with weight.
    builder.addBox(b.x, GROUND_Y + 1.6, b.z, b.w * 1.06, 3.2, b.d * 1.06,
      [b.color[0] * 0.62, b.color[1] * 0.62, b.color[2] * 0.62]);
  }
  for (const hs of houses) {
    builder.addBox(hs.x, GROUND_Y + hs.h / 2, hs.z, hs.w, hs.h, hs.w * 0.85, hs.color, hs.yaw);
    builder.addCone(hs.x, GROUND_Y + hs.h - 0.2, hs.z, hs.w * 0.72, hs.w * 0.34, hs.roof, 4);
  }
  // Street grid: asphalt slabs on the 130 m grid around downtown.
  const asphalt = [0.145, 0.145, 0.155];
  const R = 1520;
  for (let k = -12; k <= 12; k++) {
    const lx = k * 130, lz = k * 130;
    const dx = lx - DOWNTOWN.x, dz = lz - DOWNTOWN.z;
    if (Math.abs(dx) < R) {
      const len = 2 * Math.sqrt(R * R - dx * dx);
      const inRiver = lx > RIVER.x0 - 30 && lx < RIVER.x1 + 30;
      if (!inRiver && lx > shoreXAt(DOWNTOWN.z) + 95 && !inRect(lx, DOWNTOWN.z, AIRPORT_ZONE)) {
        builder.addBox(lx, GROUND_Y + 0.07, DOWNTOWN.z, 24, 0.14, len, asphalt);
      }
    }
    if (Math.abs(dz) < R) {
      const len = 2 * Math.sqrt(R * R - dz * dz);
      const xStart = Math.max(DOWNTOWN.x - len / 2, shoreXAt(lz) + 30);
      const xEnd = Math.min(DOWNTOWN.x + len / 2, AIRPORT_ZONE.x0 - 12);
      if (xEnd - xStart > 120) {
        builder.addBox((xStart + xEnd) / 2, GROUND_Y + 0.07, lz, xEnd - xStart, 0.14, 24, asphalt);
      }
    }
  }
  // Shore drive along the bay and the airport access road.
  builder.addBox(-1402, GROUND_Y + 0.07, 0, 22, 0.14, 4300, asphalt);
  builder.addBox(1330, GROUND_Y + 0.07, 108, 460, 0.14, 20, asphalt);
  // Dashed centrelines + lamp posts on the two grand avenues.
  const dash = [0.75, 0.72, 0.62], lamp = [1.0, 0.80, 0.42], pole = [0.25, 0.25, 0.27];
  for (let s = -1400; s <= 1400; s += 26) {
    builder.addBox(-130, GROUND_Y + 0.16, DOWNTOWN.z + s, 1.4, 0.05, 11, dash);
    builder.addBox(DOWNTOWN.x + s, GROUND_Y + 0.16, -130, 11, 0.05, 1.4, dash);
  }
  for (let s = -1360; s <= 1360; s += 104) {
    for (const side of [-15, 15]) {
      builder.addBox(-130 + side, GROUND_Y + 3.4, DOWNTOWN.z + s, 0.45, 6.8, 0.45, pole);
      builder.addBox(-130 + side, GROUND_Y + 7.0, DOWNTOWN.z + s, 0.9, 0.9, 0.9, lamp);
      builder.addBox(DOWNTOWN.x + s, GROUND_Y + 3.4, -130 + side, 0.45, 6.8, 0.45, pole);
      builder.addBox(DOWNTOWN.x + s, GROUND_Y + 7.0, -130 + side, 0.9, 0.9, 0.9, lamp);
    }
  }
  return builder.build();
}

/**
 * Baked golden-hour shadows: one soft dark quad per tall building,
 * stretched away from the low sun. Drawn translucent over the ground.
 */
export function buildShadowMeshData(seed, ringSpots) {
  const { buildings } = generateCity(seed, ringSpots);
  const builder = new GeometryBuilder();
  const sd = [-SUN_DIRECTION[0] / SUN_DIRECTION[1], -SUN_DIRECTION[2] / SUN_DIRECTION[1]];
  const sdLen = Math.hypot(sd[0], sd[1]);
  const dir = [sd[0] / sdLen, sd[1] / sdLen];
  const perp = [-dir[1], dir[0]];
  const dark = [0.05, 0.045, 0.06];
  const cast = (x, z, w, h) => {
    const L = Math.min(h * sdLen, 250);
    const hw = w / 2 + 2;
    const y = GROUND_Y + 0.22;
    const c = [
      [x - perp[0] * hw, y, z - perp[1] * hw],
      [x + perp[0] * hw, y, z + perp[1] * hw],
      [x + perp[0] * hw + dir[0] * L, y, z + perp[1] * hw + dir[1] * L],
      [x - perp[0] * hw + dir[0] * L, y, z - perp[1] * hw + dir[1] * L],
    ];
    builder.addQuad(c, [0, 1, 0], dark);
  };
  for (const b of buildings) if (b.h > 14) cast(b.x, b.z, Math.max(b.w, b.d), b.h);
  // Airport structures cast too (terminal row + control tower).
  cast(1288, 40, 150, 18); cast(1288, 230, 150, 18); cast(1288, 420, 150, 18);
  cast(1335, -300, 13, 48);
  return builder.build();
}

/** Metro International: runway, taxiways, apron, terminal, tower, hangars. */
export function buildAirportMeshData() {
  const builder = new GeometryBuilder();
  const R = INTL_RUNWAY, zc = (R.zMin + R.zMax) / 2, len = R.zMax - R.zMin;
  const asphalt = [0.115, 0.115, 0.125], white = [0.93, 0.94, 0.95];
  builder.addBox(R.x, GROUND_Y + 0.16, zc, R.width, 0.32, len, asphalt);
  for (let z = R.zMin + 40; z < R.zMax - 24; z += 46) {
    builder.addBox(R.x, GROUND_Y + 0.36, z, 1.8, 0.06, 24, white);
  }
  for (const zEnd of [R.zMin + 16, R.zMax - 16]) {
    for (let k = -3.5; k <= 3.5; k++) {
      builder.addBox(R.x + k * 6.6, GROUND_Y + 0.36, zEnd, 3.4, 0.06, 15, white);
    }
  }
  // Runway edge lights and PAPI boxes by the south threshold.
  for (let z = R.zMin + 10; z <= R.zMax - 6; z += 92) {
    builder.addBox(R.x - R.width / 2 - 3, GROUND_Y + 0.6, z, 0.9, 0.7, 0.9, [1.0, 0.80, 0.38]);
    builder.addBox(R.x + R.width / 2 + 3, GROUND_Y + 0.6, z, 0.9, 0.7, 0.9, [1.0, 0.80, 0.38]);
  }
  for (let k = 0; k < 4; k++) {
    builder.addBox(R.x - R.width / 2 - 9, GROUND_Y + 0.7, R.zMax - 120 + k * 3.4, 1.6, 0.9, 1.6,
      k < 2 ? [1.0, 0.25, 0.2] : [0.95, 0.95, 0.95]);
  }
  // Approach light system: centreline bars marching south from the
  // threshold, with a green threshold wing bar.
  for (let z = R.zMax + 55; z <= R.zMax + 420; z += 61) {
    builder.addBox(R.x, GROUND_Y + 1.15, z, 11, 0.5, 1.6, [0.95, 0.95, 0.92]);
    builder.addBox(R.x, GROUND_Y + 0.55, z, 0.8, 1.2, 0.8, [0.35, 0.35, 0.37]);
  }
  builder.addBox(R.x, GROUND_Y + 0.8, R.zMax + 24, 46, 0.5, 1.8, [0.30, 1.0, 0.45]);
  // Parallel taxiway, connectors and the apron slab.
  builder.addBox(1468, GROUND_Y + 0.13, zc, 22, 0.26, 1560, [0.20, 0.20, 0.21]);
  for (const z of [-420, 100, 620]) {
    builder.addBox(1514, GROUND_Y + 0.13, z, 70, 0.26, 18, [0.20, 0.20, 0.21]);
  }
  builder.addBox(1380, GROUND_Y + 0.12, 230, 150, 0.24, 580, [0.335, 0.335, 0.325]);
  // Terminal row: three glass blocks with roof slabs and jet bridges.
  for (const z of [40, 230, 420]) {
    builder.addBox(1288, GROUND_Y + 9, z, 34, 18, 150, [0.36, 0.45, 0.55]);
    builder.addBox(1288, GROUND_Y + 18.8, z, 38, 1.6, 156, [0.22, 0.23, 0.26]);
    builder.addBox(1332, GROUND_Y + 5.5, z - 30, 52, 3.2, 5, [0.55, 0.56, 0.58]);
    builder.addBox(1332, GROUND_Y + 5.5, z + 34, 52, 3.2, 5, [0.55, 0.56, 0.58]);
  }
  // Control tower west of the apron.
  builder.addBox(1335, GROUND_Y + 21, -300, 7, 42, 7, [0.58, 0.57, 0.55]);
  builder.addBox(1335, GROUND_Y + 45, -300, 14, 6.5, 14, [0.16, 0.28, 0.38]);
  builder.addBox(1335, GROUND_Y + 48.8, -300, 15, 1.2, 15, [0.25, 0.25, 0.28]);
  // Two hangars north of the terminal.
  for (const z of [-600, -770]) {
    builder.addBox(1245, GROUND_Y + 8, z, 95, 16, 62, [0.42, 0.46, 0.52]);
    builder.addBox(1245, GROUND_Y + 16.8, z, 99, 1.6, 66, [0.30, 0.32, 0.36]);
  }
  return builder.build();
}

/** Bridges over the bay, park trees and promenade planting. */
export function buildSceneryMeshData(seed) {
  const rng = createSeededRandom(seed * 71 + 3);
  const builder = new GeometryBuilder();
  const deck = [0.44, 0.42, 0.40], pylon = [0.38, 0.37, 0.36];
  for (const bz of [300, -520]) {
    builder.addBox(-1935, 9.6, bz, 1030, 1.6, 15, deck);
    builder.addBox(-1935, 11.0, bz - 7.6, 1030, 1.1, 0.7, [0.60, 0.58, 0.55]);
    builder.addBox(-1935, 11.0, bz + 7.6, 1030, 1.1, 0.7, [0.60, 0.58, 0.55]);
    for (const px of [-2320, -2080, -1840, -1600]) {
      builder.addBox(px, 4.2, bz, 9, 10.5, 11, pylon);
    }
    for (const tx of [-2080, -1840]) { // suspension towers
      builder.addBox(tx, 20, bz - 6, 2.2, 24, 2.2, pylon);
      builder.addBox(tx, 20, bz + 6, 2.2, 24, 2.2, pylon);
      builder.addBox(tx, 31.5, bz, 2.2, 1.6, 14, pylon);
    }
  }
  // River bridges on the two east-west avenues.
  for (const bz of [-130, 620]) {
    builder.addBox(1015, 5.1, bz, 250, 1.4, 17, deck);
    builder.addBox(1015, 6.4, bz - 8.6, 250, 1.0, 0.7, [0.60, 0.58, 0.55]);
    builder.addBox(1015, 6.4, bz + 8.6, 250, 1.0, 0.7, [0.60, 0.58, 0.55]);
    for (const px of [955, 1015, 1075]) {
      builder.addBox(px, 0.5, bz, 7, 10, 12, pylon);
    }
  }
  // Park and promenade trees: trunk plus two layered cones.
  const trunk = [0.34, 0.25, 0.16];
  const greens = [[0.13, 0.42, 0.17], [0.18, 0.50, 0.20], [0.10, 0.36, 0.15], [0.22, 0.52, 0.24]];
  const tree = (x, z) => {
    const ground = Math.max(terrainHeightAt(x, z), GROUND_Y);
    const s = randomRange(rng, 0.9, 1.8);
    const g = greens[Math.floor(rng() * greens.length)];
    builder.addBox(x, ground + 2.0 * s, z, 0.5 * s, 4.2 * s, 0.5 * s, trunk, rng() * 0.6);
    builder.addCone(x, ground + 3.9 * s, z, 3.3 * s, 3.1 * s, g, 7);
    builder.addCone(x, ground + 5.7 * s, z, 2.2 * s, 2.3 * s, g, 7);
  };
  for (const park of PARK_RECTS) {
    for (let i = 0; i < 52; i++) {
      tree(randomRange(rng, park.x0 + 12, park.x1 - 12), randomRange(rng, park.z0 + 12, park.z1 - 12));
    }
  }
  for (let z = -2100; z <= 2100; z += 88) {
    tree(-1372 + randomRange(rng, -6, 6), z + randomRange(rng, -16, 16));
  }
  let placed = 0, guard = 0;
  while (placed < 240 && guard < 4000) {
    guard++;
    const x = randomRange(rng, -2300, 2300), z = randomRange(rng, -2300, 2300);
    const d = Math.hypot(x - DOWNTOWN.x, z - DOWNTOWN.z);
    if (d < 1250 || d > 2250) continue;
    if (x < shoreXAt(z) + 40 || inRect(x, z, AIRPORT_ZONE) || inPark(x, z, 6)) continue;
    if (x > RIVER.x0 - 20 && x < RIVER.x1 + 20) continue;
    tree(x, z);
    placed++;
  }
  return builder.build();
}

/** Layered clouds: seeded scatter plus hand-placed hero clusters. */
export function buildCloudMeshData(seed, ringSpots = []) {
  const rng = createSeededRandom(seed * 57 + 11);
  const nearRing = (x, y, z) => ringSpots.some(
    (s) => Math.hypot(x - s.x, z - s.z) < 210 && Math.abs(y - s.y) < 95,
  );
  const builder = new GeometryBuilder();
  const base = [0.85, 0.81, 0.87], mid = [0.97, 0.95, 0.96], top = [1.0, 0.98, 0.94];
  const cluster = (cx, cy, cz, w) => {
    // Three tiers of overlapping puffs so the silhouette stays billowy
    // instead of reading as one flat slab.
    builder.addBox(cx - w * 0.24, cy, cz + w * 0.03, w * 0.52, w * 0.11, w * 0.42, base);
    builder.addBox(cx + w * 0.22, cy - w * 0.01, cz - w * 0.03, w * 0.55, w * 0.12, w * 0.46, base);
    builder.addBox(cx, cy - w * 0.02, cz + w * 0.10, w * 0.48, w * 0.10, w * 0.38, base);
    builder.addBox(cx - w * 0.14, cy + w * 0.07, cz, w * 0.46, w * 0.12, w * 0.40, mid);
    builder.addBox(cx + w * 0.18, cy + w * 0.08, cz + w * 0.04, w * 0.42, w * 0.13, w * 0.36, mid);
    builder.addBox(cx + w * 0.02, cy + w * 0.06, cz - w * 0.12, w * 0.38, w * 0.11, w * 0.32, mid);
    builder.addBox(cx - w * 0.04, cy + w * 0.14, cz + w * 0.02, w * 0.30, w * 0.11, w * 0.28, top);
    builder.addBox(cx + w * 0.16, cy + w * 0.13, cz - w * 0.05, w * 0.24, w * 0.10, w * 0.24, top);
  };
  // High deck.
  for (let i = 0; i < 14; i++) {
    const cx = randomRange(rng, -2300, 2300), cy = randomRange(rng, 330, 640);
    const cz = randomRange(rng, -2300, 2300), w = randomRange(rng, 120, 230);
    if (!nearRing(cx, cy, cz)) cluster(cx, cy, cz, w);
  }
  // Low layer the jet threads between.
  for (let i = 0; i < 8; i++) {
    const cx = randomRange(rng, -2200, 2200), cy = randomRange(rng, 175, 285);
    const cz = randomRange(rng, -2200, 2200), w = randomRange(rng, 80, 150);
    if (!nearRing(cx, cy, cz)) cluster(cx, cy, cz, w);
  }
  // Hero clusters near the staged flight paths (deterministic by hand).
  cluster(-660, 242, 165, 150);
  cluster(-1200, 225, -430, 135);
  cluster(150, 330, -1050, 200);
  cluster(260, 305, -1180, 225);
  cluster(1180, 152, 900, 150);
  cluster(150, 120, 480, 120);
  cluster(-180, 430, 520, 265);
  cluster(820, 235, 240, 140);
  return builder.build();
}

/** Soft blob shadow disc (unit radius), drawn under the jet. */
export function buildBlobShadowData() {
  const builder = new GeometryBuilder();
  builder.addDisc(0, 0, 0, 1, [0.02, 0.02, 0.03], 24);
  return builder.build();
}
