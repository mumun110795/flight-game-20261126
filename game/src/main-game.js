// main-game.js — boot, game loop, cameras and scene assembly for
// Metro Air — Skyline Run. Owns the WebGL renderer, the city meshes, the
// airliner, the mission director and the HUD; every other module does one
// job and is wired together here.

import { WebglRenderer, mat4Perspective, mat4LookAt, mat4Multiply, mat4FromPose, mat4Translation, mat4Identity, sunScreenPosition, SUN_DIRECTION } from './render-webgl.js';
import { buildTerrainMeshData, buildWaterMeshData, buildCityMeshData, buildShadowMeshData, buildSceneryMeshData, buildCloudMeshData, buildAirportMeshData, buildBlobShadowData, terrainHeightAt, DOWNTOWN } from './city-world.js';
import { buildAircraftMeshData, buildGearMeshData, buildFanMeshData, ENGINE_OFFSETS, COCKPIT_EYE_OFFSET } from './aircraft-mesh.js';
import { createFlightState, resetFlightState, updateFlight, altitudeFeet, speedKnots, headingDegrees } from './flight-model.js';
import { InputControls } from './input-controls.js';
import { AudioSynth } from './audio-synth.js';
import { MissionDirector, buildRingMeshData, buildRingCourse, APPROACH_GATE, MISSION_LIST } from './missions.js';
import { drawFlightHud, drawChaseInstrumentStrip, drawCockpitPanel, drawMenuScreen } from './instruments.js';
import { readSeedFromUrl } from './seeded-random.js';
import { readShotName, stageShot } from './screenshot-staging.js';

const glCanvas = document.getElementById('gl-canvas');
const hudCanvas = document.getElementById('hud-canvas');
const hudCtx = hudCanvas.getContext('2d');

const seed = readSeedFromUrl(window.location.search);
const shotName = readShotName(window.location.search);

const renderer = new WebglRenderer(glCanvas);
const ringSpots = buildRingCourse();
const meshes = {
  terrain: renderer.createMesh(buildTerrainMeshData()),
  water: renderer.createMesh(buildWaterMeshData()),
  city: renderer.createMesh(buildCityMeshData(seed, ringSpots)),
  cityShadows: renderer.createMesh(buildShadowMeshData(seed, ringSpots)),
  scenery: renderer.createMesh(buildSceneryMeshData(seed)),
  clouds: renderer.createMesh(buildCloudMeshData(seed, ringSpots)),
  airport: renderer.createMesh(buildAirportMeshData()),
  aircraft: renderer.createMesh(buildAircraftMeshData()),
  parkedTeal: renderer.createMesh(buildAircraftMeshData([0.05, 0.55, 0.55])),
  parkedRed: renderer.createMesh(buildAircraftMeshData([0.62, 0.14, 0.16])),
  gear: renderer.createMesh(buildGearMeshData()),
  fan: renderer.createMesh(buildFanMeshData()),
  blob: renderer.createMesh(buildBlobShadowData()),
  ringNext: renderer.createMesh(buildRingMeshData([1.0, 0.72, 0.12])),
  ringUpcoming: renderer.createMesh(buildRingMeshData([0.85, 0.62, 0.28])),
  ringPassed: renderer.createMesh(buildRingMeshData([0.25, 0.85, 0.40])),
  gateMarker: renderer.createMesh(buildRingMeshData([0.30, 0.85, 1.0])),
};

const state = createFlightState();
const director = new MissionDirector();
const input = new InputControls();
const audio = new AudioSynth();

let mode = 'menu';           // 'menu' | 'flying'
let cameraMode = 'chase';    // 'chase' | 'cockpit'
let missionIndex = 0;
let elapsed = 0;
let chaseCamPos = [state.x, state.y + 16, state.z + 62];
const staged = shotName !== null;

const gameFacade = {
  state,
  director,
  setMode(next) { mode = next; },
  setCameraMode(next) { cameraMode = next; },
};

function startSortie(missionId) {
  director.startMission(missionId);
  resetFlightState(state);
  cameraMode = 'chase';
  mode = 'flying';
  audio.ensureStarted();
}

input.onToggle((code) => {
  audio.ensureStarted();
  if (mode === 'menu') {
    if (code === 'Enter') startSortie(MISSION_LIST[missionIndex].id);
    const digit = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(code);
    if (digit >= 0) startSortie(MISSION_LIST[digit].id);
    return;
  }
  if (code === 'KeyV') cameraMode = cameraMode === 'chase' ? 'cockpit' : 'chase';
  if (code === 'KeyG' && !state.onGround) state.gearDown = !state.gearDown;
  if (code === 'KeyB') state.brake = !state.brake;
  if (code === 'KeyM') {
    missionIndex = (missionIndex + 1) % MISSION_LIST.length;
    startSortie(MISSION_LIST[missionIndex].id);
  }
  if (code === 'KeyR') startSortie(director.activeId);
  if (code === 'Escape') mode = 'menu';
});
input.attach();
window.addEventListener('pointerdown', () => audio.ensureStarted(), { once: true });

if (staged) {
  stageShot(gameFacade, shotName);
} else {
  director.startMission(MISSION_LIST[0].id);
}

function resizeCanvases() {
  const w = window.innerWidth, h = window.innerHeight;
  for (const canvas of [glCanvas, hudCanvas]) {
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }
}
window.addEventListener('resize', resizeCanvases);
resizeCanvases();

/** Extract the basis vectors (columns) of a pose matrix for camera work. */
function poseBasis(pose) {
  return {
    right: [pose[0], pose[1], pose[2]],
    up: [pose[4], pose[5], pose[6]],
    back: [pose[8], pose[9], pose[10]],
  };
}

/** The menu's display jet: a slow banking circuit over downtown. */
function menuJetPose() {
  if (staged) {
    // Pinned in the left margin of the orbiting vista, banking over the city.
    return { x: 337, y: 311, z: 742, pose: mat4FromPose(337, 311, 742, 0.9, 0.02, 0.38) };
  }
  const a = elapsed * 0.045;
  const x = DOWNTOWN.x + Math.cos(a) * 560;
  const y = 252 + Math.sin(elapsed * 0.11) * 12;
  const z = DOWNTOWN.z + Math.sin(a) * 560;
  return { x, y, z, pose: mat4FromPose(x, y, z, Math.PI - a, 0.02, 0.38) };
}

function computeCamera() {
  const pose = mat4FromPose(state.x, state.y, state.z, state.heading, state.pitch, state.roll);
  const basis = poseBasis(pose);
  const fwd = [-basis.back[0], -basis.back[1], -basis.back[2]];
  if (mode === 'menu') {
    const t = staged ? 0.85 : elapsed * 0.016;
    const eye = [DOWNTOWN.x + Math.cos(t) * 1150, 335 + Math.sin(t * 0.7) * 26, DOWNTOWN.z + Math.sin(t) * 1150];
    return { eye, target: [DOWNTOWN.x + 60, 42, DOWNTOWN.z - 40], up: [0, 1, 0], pose };
  }
  if (cameraMode === 'cockpit') {
    const eye = [
      state.x + basis.right[0] * COCKPIT_EYE_OFFSET.x + basis.up[0] * COCKPIT_EYE_OFFSET.y + basis.back[0] * COCKPIT_EYE_OFFSET.z,
      state.y + basis.right[1] * COCKPIT_EYE_OFFSET.x + basis.up[1] * COCKPIT_EYE_OFFSET.y + basis.back[1] * COCKPIT_EYE_OFFSET.z,
      state.z + basis.right[2] * COCKPIT_EYE_OFFSET.x + basis.up[2] * COCKPIT_EYE_OFFSET.y + basis.back[2] * COCKPIT_EYE_OFFSET.z,
    ];
    const target = [eye[0] + fwd[0] * 60, eye[1] + fwd[1] * 60, eye[2] + fwd[2] * 60];
    return { eye, target, up: basis.up, pose };
  }
  // Chase: settle behind and above the jet, with a whisper of its bank.
  const desired = [
    state.x - fwd[0] * 62,
    state.y - fwd[1] * 62 + 19,
    state.z - fwd[2] * 62,
  ];
  if (staged) {
    chaseCamPos = desired;
  } else {
    const blend = 1 - Math.pow(0.0015, 1 / 60);
    for (let i = 0; i < 3; i++) chaseCamPos[i] += (desired[i] - chaseCamPos[i]) * blend;
    const groundY = terrainHeightAt(chaseCamPos[0], chaseCamPos[2]) + 4;
    if (chaseCamPos[1] < groundY) chaseCamPos[1] = groundY;
  }
  const up = [
    basis.up[0] * 0.30, basis.up[1] * 0.30 + 0.95, basis.up[2] * 0.30,
  ];
  const target = [
    state.x + fwd[0] * 80, state.y + fwd[1] * 80 + 2, state.z + fwd[2] * 80,
  ];
  return { eye: chaseCamPos.slice(), target, up, pose };
}

function rotationZMatrix(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const out = mat4Identity();
  out[0] = c; out[1] = s; out[4] = -s; out[5] = c;
  return out;
}

/** Draw the aircraft (or the menu display jet) with gear and fans. */
function drawAircraft(viewProj, pose, gearDown, fanAngle) {
  renderer.drawMesh(meshes.aircraft, pose, viewProj, { specular: 0.55, shininess: 42 });
  if (gearDown) renderer.drawMesh(meshes.gear, pose, viewProj, { specular: 0.3, shininess: 30 });
  for (const off of ENGINE_OFFSETS) {
    const fanModel = mat4Multiply(
      pose,
      mat4Multiply(mat4Translation(off.x, off.y, off.z), rotationZMatrix(fanAngle)),
    );
    renderer.drawMesh(meshes.fan, fanModel, viewProj, { opacity: 0.9, specular: 0.2 });
  }
}

/**
 * The jet's soft shadow: a blob on the ground, offset along the sun's
 * shadow direction by height, growing and fading as the jet climbs.
 */
function drawBlobShadow(viewProj, px = state.x, py = state.y, pz = state.z) {
  const groundY = terrainHeightAt(px, pz);
  const heightAbove = py - groundY;
  if (heightAbove > 300 || heightAbove < 0) return;
  const sd = [-SUN_DIRECTION[0] / SUN_DIRECTION[1], -SUN_DIRECTION[2] / SUN_DIRECTION[1]];
  const offLen = Math.min(heightAbove * 0.35, 70);
  const sdNorm = Math.hypot(sd[0], sd[1]) || 1;
  const ox = (sd[0] / sdNorm) * offLen, oz = (sd[1] / sdNorm) * offLen;
  const scale = 21 + Math.min(heightAbove * 0.10, 26);
  const model = mat4FromPose(px + ox, groundY + 0.45, pz + oz, 0, -Math.PI / 2, 0, scale);
  const opacity = 0.52 * (1 - heightAbove / 300);
  renderer.drawMesh(meshes.blob, model, viewProj, { unlit: true, opacity });
}

function renderScene() {
  const width = glCanvas.width, height = glCanvas.height;
  const camera = computeCamera();
  const fov = staged ? 1.16 : 1.12 + Math.min(0.10, state.speed * 0.00035);
  const proj = mat4Perspective(fov, width / height, 0.3, 7000);
  const view = mat4LookAt(camera.eye, camera.target, camera.up);
  const viewProj = mat4Multiply(proj, view);
  const time = staged ? 1.7 : elapsed;
  renderer.beginFrame(sunScreenPosition(viewProj, renderer.sunDirection), camera.eye, time);
  const identity = mat4Identity();
  renderer.drawMesh(meshes.terrain, identity, viewProj, { specular: 0.05, shininess: 12 });
  renderer.drawMesh(meshes.water, identity, viewProj, { opacity: 0.94, water: true });
  renderer.drawMesh(meshes.cityShadows, identity, viewProj, { unlit: true, opacity: 0.34 });
  renderer.drawMesh(meshes.airport, identity, viewProj, { windows: true, specular: 0.22, shininess: 20 });
  renderer.drawMesh(meshes.city, identity, viewProj, { windows: true, specular: 0.30, shininess: 26 });
  renderer.drawMesh(meshes.scenery, identity, viewProj, { specular: 0.08 });
  // Parked jets at the terminal gates.
  renderer.drawMesh(meshes.parkedTeal, mat4FromPose(1352, 7.7, 60, -1.25, 0, 0), viewProj, { specular: 0.5, shininess: 42 });
  renderer.drawMesh(meshes.gear, mat4FromPose(1352, 7.7, 60, -1.25, 0, 0), viewProj, { specular: 0.3 });
  renderer.drawMesh(meshes.parkedRed, mat4FromPose(1352, 7.7, 330, -1.25, 0, 0), viewProj, { specular: 0.5, shininess: 42 });
  renderer.drawMesh(meshes.gear, mat4FromPose(1352, 7.7, 330, -1.25, 0, 0), viewProj, { specular: 0.3 });
  // Mission rings: next is bright gold, passed are green, the rest wait pale.
  director.rings.forEach((ring, i) => {
    const mesh = ring.passed ? meshes.ringPassed : (i === director.nextRingIndex && director.activeId === 'rings' ? meshes.ringNext : meshes.ringUpcoming);
    const model = mat4FromPose(ring.x, ring.y, ring.z, ring.yaw, 0, 0);
    renderer.drawMesh(mesh, model, viewProj, { unlit: true });
  });
  // The CITY APPROACH gate marker over the bay bridge.
  if (director.activeId === 'approach' && !director.completed) {
    const model = mat4FromPose(APPROACH_GATE.x, APPROACH_GATE.y, APPROACH_GATE.z, Math.PI / 2, 0, 0);
    renderer.drawMesh(director.gatePassed ? meshes.ringPassed : meshes.gateMarker, model, viewProj, { unlit: true });
  }
  // The aircraft itself (hidden from the cockpit seat).
  if (mode === 'menu') {
    const jet = menuJetPose();
    drawBlobShadow(viewProj, jet.x, jet.y, jet.z);
    drawAircraft(viewProj, jet.pose, false, elapsed * 9);
  } else if (!(cameraMode === 'cockpit')) {
    drawBlobShadow(viewProj);
    drawAircraft(viewProj, camera.pose, state.gearDown, state.fanSpin);
  }
  // Clouds last, drifting slowly in live play (pinned when staged).
  const drift = staged ? 0 : (elapsed * 2.2) % 480;
  renderer.drawMesh(meshes.clouds, mat4Translation(drift, 0, 0), viewProj, { unlit: true, opacity: 0.94 });
}

/** Warm colour grade + vignette painted under the HUD each frame. */
function drawGradeAndVignette(width, height) {
  const warm = hudCtx.createLinearGradient(0, 0, 0, height);
  warm.addColorStop(0, 'rgba(255, 166, 77, 0.06)');
  warm.addColorStop(0.6, 'rgba(255, 166, 77, 0.0)');
  warm.addColorStop(1, 'rgba(30, 16, 40, 0.05)');
  hudCtx.fillStyle = warm;
  hudCtx.fillRect(0, 0, width, height);
  const vig = hudCtx.createRadialGradient(
    width / 2, height / 2, Math.min(width, height) * 0.42,
    width / 2, height / 2, Math.max(width, height) * 0.78,
  );
  vig.addColorStop(0, 'rgba(8, 5, 2, 0)');
  vig.addColorStop(1, 'rgba(8, 5, 2, 0.34)');
  hudCtx.fillStyle = vig;
  hudCtx.fillRect(0, 0, width, height);
}

function drawOverlay() {
  const width = hudCanvas.width, height = hudCanvas.height;
  hudCtx.clearRect(0, 0, width, height);
  drawGradeAndVignette(width, height);
  if (mode === 'menu') {
    drawMenuScreen(hudCtx, width, height);
    return;
  }
  drawFlightHud(hudCtx, width, height, state, director);
  if (cameraMode === 'cockpit') drawCockpitPanel(hudCtx, width, height, state);
  else drawChaseInstrumentStrip(hudCtx, width, height, state);
}

let lastTimestamp = performance.now();
let simAccumulator = 0;
function frame(now) {
  const rawDt = (now - lastTimestamp) / 1000;
  const dt = Math.min(0.05, rawDt);
  lastTimestamp = now;
  elapsed += dt;
  if (mode === 'flying') {
    if (staged) {
      // Staged frames hold their pose; only the fans keep turning.
      state.fanSpin += dt * (8 + state.throttle * 60);
    } else if (!state.crashed) {
      // Fixed-step physics: slow displays still fly in real time, and the
      // integrator stays stable however the frame rate wobbles.
      simAccumulator = Math.min(simAccumulator + rawDt, 0.5);
      const step = 1 / 60;
      const sampled = input.sample();
      const events = { tookOff: false, touchedDown: false, crashed: false };
      while (simAccumulator >= step) {
        const stepEvents = updateFlight(state, sampled, step);
        events.tookOff = events.tookOff || stepEvents.tookOff;
        events.touchedDown = events.touchedDown || stepEvents.touchedDown;
        events.crashed = events.crashed || stepEvents.crashed;
        simAccumulator -= step;
        if (state.crashed) break;
      }
      const missionEvents = director.update(state, events);
      if (events.tookOff) audio.playTouchdownThud(false);
      if (events.touchedDown) audio.playTouchdownThud(state.lastTouchdown && state.lastTouchdown.verticalSpeed < -5);
      if (events.crashed) audio.playTouchdownThud(true);
      if (missionEvents.ringPassed) audio.playRingChime();
      if (missionEvents.completed) audio.playMissionComplete();
      audio.setEngine(state.throttle, state.speed);
    }
  }
  renderScene();
  drawOverlay();
  window.__AAR_STATE = {
    mode, cameraMode, mission: director.activeId,
    altitudeFeet: Math.round(altitudeFeet(state)),
    speedKnots: Math.round(speedKnots(state)),
    headingDegrees: Math.round(headingDegrees(state)),
    speedMs: state.speed, y: state.y, x: state.x, z: state.z,
    onGround: state.onGround, airborne: state.airborne, crashed: state.crashed,
    ringsPassed: director.ringsPassed, missionCompleted: director.completed,
    fuel: state.fuel, throttle: state.throttle,
  };
  window.__AAR_READY = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
