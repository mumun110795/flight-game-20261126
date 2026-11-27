// missions.js — three sorties with different goals, plus free flight.
// SKYLINE RING RUN threads eight golden rings between and above the
// downtown towers; CITY APPROACH flies a downwind gate over the bay
// bridge and sets up the arrival; INTERNATIONAL LANDING grades a final
// approach to Metro International against airliner limits.

import { GeometryBuilder } from './geometry-builder.js';
import { INTL_RUNWAY } from './city-world.js';

export const MISSION_FREE = 'free';
export const MISSION_RINGS = 'rings';
export const MISSION_APPROACH = 'approach';
export const MISSION_LANDING = 'landing';

export const MISSION_LIST = [
  {
    id: MISSION_RINGS, name: 'SKYLINE RING RUN',
    goal: 'Thread all 8 golden rings over downtown, then land back at Metro International.',
  },
  {
    id: MISSION_APPROACH, name: 'CITY APPROACH',
    goal: 'Take off, cross the city, pass the approach gate over the bay bridge, then land at Metro International.',
  },
  {
    id: MISSION_LANDING, name: 'INTERNATIONAL LANDING',
    goal: 'Fly a circuit and land on the big runway between 112 and 168 kt, gentler than -780 fpm.',
  },
  {
    id: MISSION_FREE, name: 'FREE FLIGHT',
    goal: 'No orders. Explore the city and the bay, mind the fuel gauge.',
  },
];

/**
 * Ring course: departure gate north of the airport, west over the
 * skyline, a swing over the bay shore and back to the airport.
 * y is absolute (the city plateau is flat); towers are cleared around
 * each spot by the city generator.
 */
export function buildRingCourse() {
  const waypoints = [
    { x: 1560, z: -1520, y: 118 },
    { x: 640, z: -1380, y: 150 },
    { x: -40, z: -820, y: 188 },
    { x: -500, z: -260, y: 208 },
    { x: -380, z: 330, y: 168 },
    { x: 430, z: 640, y: 145 },
    { x: -980, z: -160, y: 112 },
    { x: 1120, z: 330, y: 125 },
  ];
  return waypoints.map((wp, i) => {
    const next = waypoints[(i + 1) % waypoints.length];
    const yaw = Math.atan2(next.x - wp.x, next.z - wp.z); // torus axis along the course line
    return { x: wp.x, z: wp.z, y: wp.y, yaw, radius: 30, passed: false };
  });
}

/** The CITY APPROACH gate: over the bay bridge, west of downtown. */
export const APPROACH_GATE = { x: -1150, y: 132, z: 280, radius: 150 };

/** One ring's torus mesh data in a given colour (built in local space). */
export function buildRingMeshData(color) {
  const builder = new GeometryBuilder();
  builder.addTorus(0, 0, 0, 30, 2.0, color, 0, 10, 30);
  return builder.build();
}

export class MissionDirector {
  constructor() {
    this.rings = buildRingCourse();
    this.activeId = MISSION_RINGS;
    this.reset();
  }

  /** Start (or restart) a mission by id, clearing its progress. */
  startMission(id) {
    this.activeId = id;
    this.reset();
  }

  reset() {
    for (const ring of this.rings) ring.passed = false;
    this.ringsPassed = 0;
    this.nextRingIndex = 0;
    this.completed = false;
    this.completionNote = '';
    this.delivered = false;
    this.landingGrade = '';
    this.hasTakenOff = false;
    this.gatePassed = false;
  }

  get active() {
    return MISSION_LIST.find((m) => m.id === this.activeId) || MISSION_LIST[0];
  }

  /** The ring the pilot should aim for next, or null. */
  nextRing() {
    if (this.activeId !== MISSION_RINGS || this.completed) return null;
    return this.rings[this.nextRingIndex] || null;
  }

  /** Banner line shown at the top of the HUD. */
  bannerText(state) {
    if (this.completed) return this.active.name + ' — COMPLETE';
    switch (this.activeId) {
      case MISSION_RINGS:
        return 'SKYLINE RING RUN — RING ' + Math.min(this.ringsPassed + 1, 8) + ' OF 8';
      case MISSION_APPROACH:
        if (!this.hasTakenOff) return 'CITY APPROACH — TAKE OFF FIRST';
        return this.gatePassed ? 'CITY APPROACH — CLEARED TO LAND, RUNWAY AHEAD' : 'CITY APPROACH — FLY THE BAY GATE';
      case MISSION_LANDING:
        return this.hasTakenOff ? 'INTERNATIONAL LANDING — FINAL TO THE BIG RUNWAY' : 'INTERNATIONAL LANDING — TAKE OFF, FLY A CIRCUIT';
      default:
        return 'FREE FLIGHT — METRO AIR';
    }
  }

  /** Short objective line under the banner. */
  objectiveText(state) {
    if (this.completed) return this.completionNote;
    if (state.crashed) return state.crashReason + ' — PRESS R TO FLY AGAIN';
    switch (this.activeId) {
      case MISSION_RINGS: return 'Follow the gold ring. Green rings are done.';
      case MISSION_APPROACH: return this.gatePassed
        ? 'Gate crossed. Line up on the long runway east of the city.'
        : 'Cross the glowing gate over the bay bridge, west of downtown.';
      case MISSION_LANDING: return 'Touch down 112–168 kt, sink gentler than -780 fpm, gear down.';
      default: return 'Arrows fly · W/S throttle · V camera · G gear · B brake';
    }
  }

  /**
   * Per-frame mission update. Returns events { ringPassed, completed } so the
   * main loop can play sounds.
   */
  update(state, events) {
    const out = { ringPassed: false, completed: false };
    if (state.crashed || this.completed) return out;
    if (events.tookOff) this.hasTakenOff = true;

    if (this.activeId === MISSION_RINGS) {
      const ring = this.nextRing();
      if (ring && state.airborne) {
        const dx = state.x - ring.x, dy = state.y - ring.y, dz = state.z - ring.z;
        const dist = Math.hypot(dx, dy, dz);
        if (dist < ring.radius + 4) {
          ring.passed = true;
          this.ringsPassed++;
          this.nextRingIndex++;
          out.ringPassed = true;
          if (this.ringsPassed >= this.rings.length) {
            this.finish(out, 'All 8 rings threaded. Bring her home and land.');
          }
        }
      }
      if (events.touchedDown && this.ringsPassed >= this.rings.length && state.lastTouchdown && state.lastTouchdown.strip === 'intl') {
        this.finish(out, 'Rings done and home safe. Superb flying, captain.');
      }
    }

    if (this.activeId === MISSION_APPROACH) {
      if (state.airborne && !this.gatePassed) {
        const dx = state.x - APPROACH_GATE.x, dz = state.z - APPROACH_GATE.z;
        const dy = state.y - APPROACH_GATE.y;
        if (Math.hypot(dx, dz) < APPROACH_GATE.radius && Math.abs(dy) < 75) {
          this.gatePassed = true;
          out.ringPassed = true; // reuse the chime for the gate call
        }
      }
      if (events.touchedDown && this.gatePassed && state.lastTouchdown
        && state.lastTouchdown.strip === 'intl' && state.lastTouchdown.gentle) {
        this.delivered = true;
        this.finish(out, 'Approach flown and touchdown gentle. Welcome to Metro International.');
      }
    }

    if (this.activeId === MISSION_LANDING && events.touchedDown && state.lastTouchdown && this.hasTakenOff) {
      const td = state.lastTouchdown;
      if (td.strip === 'intl') {
        const tdKnots = td.speed * 1.94384;
        const fpm = td.verticalSpeed * 3.28084 * 60;
        if (tdKnots >= 112 && tdKnots <= 168 && fpm >= -780 && state.gearDown) {
          this.landingGrade = 'GREASED IT — AIRLINE SMOOTH';
          this.finish(out, 'Touchdown ' + tdKnots.toFixed(0) + ' kt at ' + fpm.toFixed(0) + ' fpm — inside limits.');
        } else {
          this.landingGrade = 'OUTSIDE LIMITS — GO AROUND AND TRY AGAIN';
        }
      }
    }
    return out;
  }

  finish(out, note) {
    this.completed = true;
    this.completionNote = note;
    out.completed = true;
  }
}

export { INTL_RUNWAY };
