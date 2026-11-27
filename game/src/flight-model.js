// flight-model.js — arcade flight dynamics tuned for a twin-jet airliner:
// throttle with turbofan spool lag, pitch, roll and rudder, lift that
// fades into a stall, gravity bite in climbs, ground roll to a jet rotate
// speed, gear/brake state, fuel burn and damage from hard contact. The
// structure is the house arcade model; only the numbers are airliner
// numbers — approach near 140 kt, cruise at jet speed.

import { terrainHeightAt, isOnStrip, INTL_RUNWAY } from './city-world.js';
import { GEAR_CONTACT_HEIGHT } from './aircraft-mesh.js';

export const STALL_SPEED = 52;      // m/s (~101 kt), below this the wing fades
export const ROTATE_SPEED = 62;     // m/s (~120 kt), safe rotation speed
export const MAX_SPEED = 255;       // m/s at full throttle, level
const METRES_TO_FEET = 3.28084;
const MS_TO_KNOTS = 1.94384;

/** Create the aircraft state parked at the south threshold of the runway. */
export function createFlightState() {
  return {
    x: INTL_RUNWAY.x, y: INTL_RUNWAY.elevation + GEAR_CONTACT_HEIGHT, z: INTL_RUNWAY.zMax - 90,
    heading: 0, // nose points -Z (north), taking off toward the zMin threshold
    pitch: 0, roll: 0,
    speed: 0, verticalSpeed: 0,
    throttle: 0, spool: 0, gearDown: true, brake: false,
    onGround: true, airborne: false,
    fuel: 1, damage: 0, crashed: false, crashReason: '',
    fanSpin: 0, stallWarning: false,
    lastTouchdown: null,
  };
}

/** Reset the state to the runway threshold for a fresh sortie. */
export function resetFlightState(state) {
  const fresh = createFlightState();
  Object.assign(state, fresh);
  return state;
}

/** Display helpers: feet, knots, degrees. */
export function altitudeFeet(state) { return Math.max(0, (state.y - GEAR_CONTACT_HEIGHT) * METRES_TO_FEET); }
export function speedKnots(state) { return state.speed * MS_TO_KNOTS; }
export function headingDegrees(state) {
  let deg = (-state.heading * 180 / Math.PI) % 360;
  if (deg < 0) deg += 360;
  return deg;
}
export function verticalSpeedFpm(state) { return state.verticalSpeed * METRES_TO_FEET * 60; }

/**
 * Advance the simulation one step.
 * input: { pitch, roll, yaw, throttleDelta } each in -1..1 (throttleDelta is a rate).
 * Returns an events object { tookOff, touchedDown, crashed } for sound/missions.
 */
export function updateFlight(state, input, dt) {
  const events = { tookOff: false, touchedDown: false, crashed: false };
  if (state.crashed) return events;
  dt = Math.min(dt, 0.05);

  // Throttle lever, turbofan spool lag and fuel burn.
  state.throttle = clamp(state.throttle + input.throttleDelta * dt * 0.5, 0, 1);
  state.spool += (state.throttle - state.spool) * Math.min(1, dt * 1.5);
  const burn = (0.0007 + state.throttle * 0.0028) * dt;
  state.fuel = Math.max(0, state.fuel - burn);
  const engineOut = state.fuel <= 0;
  const effectiveThrottle = engineOut ? 0 : state.spool;

  // Control authority scales with airspeed but never fully vanishes. A jet
  // answers slower and rolls heavier than a light aircraft.
  const authority = clamp(0.30 + state.speed / 140, 0.30, 1.1);
  const pitchRate = input.pitch * 0.46 * authority;
  const rollRate = input.roll * 1.15 * authority;
  state.roll = clamp(state.roll + rollRate * dt, -1.05, 1.05);
  if (Math.abs(input.roll) < 0.05) state.roll *= Math.pow(0.5, dt); // gentle self-level
  // Coordinated turn: banked wing swings the nose, wide and heavy at speed.
  const turnRate = -Math.sin(state.roll) * 0.34 * clamp(state.speed / 85, 0.35, 1.1) - input.yaw * 0.22 * authority;
  if (state.airborne) state.heading += turnRate * dt;

  const groundY = terrainHeightAt(state.x, state.z);
  const gearClearance = state.gearDown ? GEAR_CONTACT_HEIGHT : 2.05;

  if (state.onGround) {
    // Rolling on the surface: steering by rudder, pitch only past rotate speed.
    state.heading += -input.yaw * 0.35 * dt * clamp(state.speed / 20, 0, 1);
    const accel = effectiveThrottle * 23 - state.speed * 0.045 - (state.brake ? state.speed * 0.5 + 3 : 0);
    state.speed = clamp(state.speed + accel * dt, 0, MAX_SPEED);
    state.pitch = state.speed > ROTATE_SPEED ? clamp(state.pitch + pitchRate * dt, -0.05, 0.38) : 0;
    moveAlongHeading(state, dt);
    state.y = groundY + gearClearance;
    state.verticalSpeed = 0;
    if (state.speed > ROTATE_SPEED && state.pitch > 0.10) {
      state.onGround = false;
      state.airborne = true;
      events.tookOff = true;
    }
    if (groundY < -0.5) { // rolled into the bay
      registerCrash(state, events, 'DITCHED IN THE BAY');
    }
    state.fanSpin += (2 + effectiveThrottle * 60) * dt;
    return events;
  }

  // Airborne: pitch follows the stick, gravity trades speed for height.
  state.pitch = clamp(state.pitch + pitchRate * dt, -0.62, 0.55);
  if (Math.abs(input.pitch) < 0.05) state.pitch *= Math.pow(0.45, dt); // airliner pitch damping
  const drag = 0.0011 * state.speed * state.speed + (state.gearDown ? 2.6 : 0.5);
  const thrust = effectiveThrottle * 27;
  let accel = thrust - drag * 0.30 - Math.sin(state.pitch) * 9.0;
  state.speed = clamp(state.speed + accel * dt, 6, MAX_SPEED);

  // Lift and stall: below stall speed the nose drops and the sink builds.
  const stalled = state.speed < STALL_SPEED;
  state.stallWarning = stalled;
  let sink = 0;
  if (stalled) {
    state.pitch = clamp(state.pitch - 0.4 * dt, -0.62, 0.55);
    sink = (STALL_SPEED - state.speed) * 0.5;
  }
  const climb = Math.sin(state.pitch) * state.speed - sink;
  state.verticalSpeed = climb;
  moveAlongHeading(state, dt);
  state.y += climb * dt;

  // Ground / water contact.
  const floorY = groundY + gearClearance;
  if (state.y <= floorY) {
    state.y = floorY;
    handleTouchdown(state, events, groundY);
  }
  state.fanSpin += (2 + effectiveThrottle * 60 + state.speed * 0.25) * dt;
  return events;
}

function moveAlongHeading(state, dt) {
  state.x += -Math.sin(state.heading) * Math.cos(state.pitch) * state.speed * dt;
  state.z += -Math.cos(state.heading) * Math.cos(state.pitch) * state.speed * dt;
}

function handleTouchdown(state, events, groundY) {
  const vs = state.verticalSpeed;
  if (groundY < -0.5) {
    registerCrash(state, events, 'DITCHED IN THE BAY');
    return;
  }
  const onStrip = isOnStrip(INTL_RUNWAY, state.x, state.z);
  const hardHit = vs < -9 || !state.gearDown || state.pitch < -0.30;
  state.lastTouchdown = {
    verticalSpeed: vs, speed: state.speed, onStrip,
    strip: onStrip ? 'intl' : null,
    gentle: vs >= -4.0 && state.gearDown && state.speed < 98,
  };
  if (hardHit) {
    state.damage = clamp(state.damage + (vs < -14 ? 0.65 : 0.4), 0, 1);
    if (vs < -16 || !state.gearDown) {
      registerCrash(state, events, state.gearDown ? 'CRASHED ON IMPACT' : 'BELLY CRASH — GEAR WAS UP');
      return;
    }
  } else if (vs < -5.5) {
    state.damage = clamp(state.damage + 0.15, 0, 1);
  }
  if (state.damage >= 1) {
    registerCrash(state, events, 'AIRFRAME BROKE UP');
    return;
  }
  state.onGround = true;
  state.airborne = false;
  state.pitch = 0;
  events.touchedDown = true;
}

function registerCrash(state, events, reason) {
  state.crashed = true;
  state.crashReason = reason;
  state.damage = 1;
  events.crashed = true;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
