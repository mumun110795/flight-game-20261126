// screenshot-staging.js — deterministic staged frames for the screenshot
// set. A URL like ?shot=cover&seed=1 pins the seeded world, parks the jet
// in a scripted pose with a scripted mission state, and freezes the
// physics so the captured frame is rich, readable and reproducible.
// These are real renders of the game's own code — nothing is composited.

import { INTL_RUNWAY } from './city-world.js';
import { MISSION_RINGS, MISSION_LANDING } from './missions.js';

/** Read the ?shot= name from a query string, or null for normal play. */
export function readShotName(search) {
  const params = new URLSearchParams(search || '');
  const shot = params.get('shot');
  return shot && ['cover', 'rings', 'landing', 'menu'].includes(shot) ? shot : null;
}

function placeAircraft(state, pose) {
  Object.assign(state, {
    onGround: false, airborne: true, crashed: false,
    pitch: 0, roll: 0, throttle: 0.6, spool: 0.6, gearDown: true, brake: false,
    fuel: 0.8, damage: 0, verticalSpeed: 0, stallWarning: false,
  }, pose);
}

/**
 * Apply one staged scene. `game` exposes { state, director, setMode,
 * setCameraMode }. Returns true when a shot was applied.
 */
export function stageShot(game, name) {
  const { state, director } = game;
  if (name === 'menu') {
    game.setMode('menu');
    return true;
  }
  game.setMode('flying');
  if (name === 'cover') {
    // A low banking run WNW over the river toward the sixth ring: sun
    // glow and glint on the water ahead, downtown towers beyond, the
    // jet's shadow riding the river surface below.
    director.startMission(MISSION_RINGS);
    for (let i = 0; i < 5; i++) director.rings[i].passed = true;
    director.ringsPassed = 5;
    director.nextRingIndex = 5;
    placeAircraft(state, {
      x: 1050, y: 38, z: 700, heading: 1.475, pitch: -0.01, roll: 0.30,
      speed: 128, throttle: 0.8, spool: 0.8, gearDown: false, fuel: 0.74, verticalSpeed: -0.6,
    });
    game.setCameraMode('chase');
    return true;
  }
  if (name === 'rings') {
    // Cockpit view: the fourth ring gold dead ahead, downtown towers
    // looming right of the nose, the bay shore sliding away left.
    director.startMission(MISSION_RINGS);
    for (let i = 0; i < 3; i++) director.rings[i].passed = true;
    director.ringsPassed = 3;
    director.nextRingIndex = 3;
    placeAircraft(state, {
      x: -830, y: 185, z: -30, heading: -0.962, pitch: -0.04, roll: -0.14,
      speed: 118, throttle: 0.74, spool: 0.74, gearDown: false, fuel: 0.66, verticalSpeed: 0.8,
    });
    game.setCameraMode('cockpit');
    return true;
  }
  if (name === 'landing') {
    // Short final for Metro International: gear down, 140 kt, gentle sink,
    // the skyline off the left wing and long shadows across the field.
    director.startMission(MISSION_LANDING);
    director.hasTakenOff = true;
    placeAircraft(state, {
      x: INTL_RUNWAY.x, y: INTL_RUNWAY.elevation + 47, z: INTL_RUNWAY.zMax + 560,
      heading: 0, pitch: -0.045, roll: 0.01,
      speed: 72, throttle: 0.36, spool: 0.36, gearDown: true, fuel: 0.5, verticalSpeed: -3.1,
    });
    game.setCameraMode('chase');
    return true;
  }
  return false;
}
