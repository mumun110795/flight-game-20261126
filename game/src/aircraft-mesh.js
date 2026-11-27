// aircraft-mesh.js — the Metro Air twin-jet: a code-built airliner in the
// A320 family silhouette. Tapered tube fuselage with a rounded nose, swept
// wings with winglets, two underwing engine nacelles with spinning fan
// discs, tall fin and stabilisers, a two-tone livery with cheatline and
// window band, separate control-surface pieces, navigation lights, and a
// retractable tricycle gear with twin-wheel main bogies. The model faces
// -Z (nose first at heading 0), matching the renderer's pose convention.

import { GeometryBuilder } from './geometry-builder.js';

const WHITE = [0.94, 0.95, 0.96];       // glossy fuselage white
const BELLY = [0.78, 0.80, 0.84];      // pale grey underside
const GLASS = [0.08, 0.13, 0.20];      // cockpit glazing / window band
const METAL = [0.60, 0.62, 0.66];
const TYRE = [0.08, 0.08, 0.09];
const INTAKE = [0.05, 0.05, 0.06];

/**
 * Build the fixed airframe mesh. `accent` is the airline colour used on
 * the tail, engines, winglets and cheatline (parked jets get variants).
 */
export function buildAircraftMeshData(accent = [0.06, 0.28, 0.62]) {
  const b = new GeometryBuilder();
  // Fuselage: a tapered tube, nose (-Z) to tail (+Z).
  b.addTube(0, 0, 0, [
    [-17.2, 0.12, WHITE],
    [-16.4, 0.85, WHITE],
    [-15.0, 1.50, WHITE],
    [-13.2, 1.92, WHITE],
    [-11.0, 2.02, WHITE],
    [6.0, 2.02, WHITE],
    [10.5, 1.88, WHITE],
    [14.0, 1.42, BELLY],
    [16.4, 0.78, BELLY],
    [17.6, 0.22, METAL],
  ], 16);
  // Belly fairing and wing root glove.
  b.addBox(0, -1.72, 0.5, 2.7, 0.85, 13.5, BELLY);
  b.addBox(0, -0.95, 1.6, 7.6, 0.9, 5.2, WHITE);
  // Cockpit glazing: a raked dark band wrapping the nose top.
  b.addBox(0, 1.02, -13.9, 2.15, 0.72, 1.7, GLASS, 0, 0.34, 0);
  b.addBox(-1.28, 0.92, -13.1, 0.9, 0.6, 1.3, GLASS, 0.55, 0.18, 0);
  b.addBox(1.28, 0.92, -13.1, 0.9, 0.6, 1.3, GLASS, -0.55, 0.18, 0);
  // Passenger window band + livery cheatline along both flanks.
  for (const side of [-1, 1]) {
    b.addBox(side * 1.99, 0.62, -2.2, 0.07, 0.52, 15.6, GLASS);
    b.addBox(side * 2.0, 0.02, -2.2, 0.07, 0.30, 15.6, accent);
    // Forward and aft passenger doors (slightly proud pale panels).
    b.addBox(side * 2.01, -0.15, -10.6, 0.05, 1.7, 0.95, [0.88, 0.89, 0.90]);
    b.addBox(side * 2.01, -0.15, 7.6, 0.05, 1.7, 0.95, [0.88, 0.89, 0.90]);
  }
  // Swept main wings with distinct aileron / flap surfaces and winglets.
  for (const side of [-1, 1]) {
    b.addBox(side * 8.8, -0.95, 2.4, 17.6, 0.34, 3.9, WHITE, side * -0.40, 0, side * 0.045);
    b.addBox(side * 13.4, -0.72, 5.15, 6.4, 0.20, 1.05, [0.82, 0.84, 0.88], side * -0.40, 0, side * 0.045); // aileron
    b.addBox(side * 5.4, -0.80, 2.55, 4.6, 0.22, 1.15, [0.85, 0.86, 0.89], side * -0.40, 0, 0);           // flap
    b.addBox(side * 16.9, 0.05, 6.15, 0.20, 1.9, 1.5, accent, side * -0.40, 0, side * -0.28);              // winglet
    // Navigation light at the tip: port red, starboard green.
    b.addBox(side * 17.15, -0.55, 5.6, 0.28, 0.28, 0.6, side < 0 ? [1.0, 0.12, 0.10] : [0.15, 1.0, 0.35]);
  }
  // Engine nacelles on pylons under the wings (fans are a separate mesh).
  for (const side of [-1, 1]) {
    b.addBox(side * 5.6, -1.55, -1.15, 0.55, 1.7, 3.4, [0.88, 0.89, 0.91], 0, 0.10, 0); // pylon
    b.addTube(side * 5.6, -2.62, -1.3, [
      [-2.75, 1.02, INTAKE],
      [-2.35, 1.18, accent],
      [-1.6, 1.22, WHITE],
      [1.7, 1.10, WHITE],
      [2.6, 0.82, METAL],
    ], 14);
  }
  // Tail: tall swept fin in the airline colour, rudder, stabilisers.
  b.addBox(0, 2.95, 14.3, 0.34, 5.4, 3.9, accent, 0, 0.38, 0);
  b.addBox(0, 4.55, 15.6, 0.36, 1.5, 2.2, WHITE, 0, 0.38, 0);          // fin cap
  b.addBox(0, 2.80, 16.35, 0.30, 4.6, 1.15, [0.10, 0.32, 0.66], 0, 0.38, 0); // rudder
  for (const side of [-1, 1]) {
    b.addBox(side * 3.6, 1.05, 15.6, 7.6, 0.26, 2.3, WHITE, side * -0.34, 0, side * 0.10);
    b.addBox(side * 4.6, 1.12, 16.9, 4.6, 0.18, 0.85, [0.82, 0.84, 0.88], side * -0.34, 0, side * 0.10); // elevator
  }
  // Tail cone strobe, dorsal aerial and belly beacon.
  b.addBox(0, 0.1, 17.7, 0.22, 0.22, 0.3, [1.0, 1.0, 1.0]);
  b.addBox(0, 2.25, -1.5, 0.06, 0.55, 0.5, METAL);
  b.addBox(0, -2.15, 3.5, 0.3, 0.18, 0.3, [1.0, 0.2, 0.12]);
  return b.build();
}

/** Build the retractable gear as its own mesh so G can fold it away. */
export function buildGearMeshData() {
  const b = new GeometryBuilder();
  // Nose gear: single strut, twin wheels.
  b.addBox(0, -3.05, -11.6, 0.30, 2.3, 0.30, METAL);
  b.addBox(-0.30, -4.28, -11.6, 0.34, 0.72, 0.72, TYRE);
  b.addBox(0.30, -4.28, -11.6, 0.34, 0.72, 0.72, TYRE);
  b.addBox(0, -3.95, -11.6, 0.85, 0.22, 0.3, METAL); // axle
  // Main bogies: strut, beam and four wheels each (2 axles × 2).
  for (const side of [-1, 1]) {
    b.addBox(side * 2.7, -3.0, 2.4, 0.42, 2.4, 0.5, METAL);
    b.addBox(side * 2.7, -4.05, 2.4, 0.5, 0.3, 2.6, METAL); // bogie beam
    for (const dx of [-0.42, 0.42]) {
      for (const dz of [-0.82, 0.82]) {
        b.addBox(side * 2.7 + dx, -4.32, 2.4 + dz, 0.36, 0.78, 0.78, TYRE);
      }
    }
    // Gear door hanging beside the strut.
    b.addBox(side * 2.25, -3.1, 2.4, 0.08, 1.9, 1.6, WHITE);
  }
  return b.build();
}

/**
 * Build one engine fan: spinner cone, three crossed blade bars and a
 * translucent blur disc, centred on the intake axis facing -Z.
 */
export function buildFanMeshData() {
  const b = new GeometryBuilder();
  b.addDisc(0, 0, 0, 1.06, [0.55, 0.58, 0.62], 20);            // blur disc
  b.addBox(0, 0, 0.02, 0.30, 2.0, 0.06, [0.16, 0.16, 0.18]);   // blade bar V
  b.addBox(0, 0, 0.02, 2.0, 0.30, 0.06, [0.16, 0.16, 0.18]);   // blade bar H
  b.addCone(0, -0.28, 0, 0.30, 0.55, METAL, 10);               // spinner hint
  return b.build();
}

/** Local offsets of the two engine intakes from the aircraft origin. */
export const ENGINE_OFFSETS = [
  { x: -5.6, y: -2.62, z: -4.15 },
  { x: 5.6, y: -2.62, z: -4.15 },
];
/** Local offset of the pilot's eye for the cockpit camera. */
export const COCKPIT_EYE_OFFSET = { x: 0, y: 1.55, z: -13.4 };
/** Height of the gear contact point below the aircraft origin. */
export const GEAR_CONTACT_HEIGHT = 4.7;
