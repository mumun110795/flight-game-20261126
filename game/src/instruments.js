// instruments.js — everything drawn over the 3D view for Metro Air: the
// big glass HUD numerals (ALT / SPD / HDG) with gold accents and a soft
// glow, the mission banner, fuel and hull bars, the chase-view instrument
// strip, and the airliner flight deck — a PFD with attitude ball, speed
// and altitude tapes, a compass rose, VSI and twin throttle bars. Also
// draws the title / mission menu as a game cover.

import { altitudeFeet, speedKnots, headingDegrees, verticalSpeedFpm } from './flight-model.js';
import { MISSION_LIST } from './missions.js';

const INK = '#f2f7ff';
const GOLD = '#ffc44d';
const GOLD_DIM = 'rgba(255, 196, 77, 0.55)';
const CYAN = '#7fd4ff';
const GREEN = '#5df08a';
const RED = '#ff5d5d';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Glassy dark panel: vertical gradient, gold hairline, top sheen. */
function glassPanel(ctx, x, y, w, h, r = 12) {
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  grad.addColorStop(0, 'rgba(26, 36, 52, 0.88)');
  grad.addColorStop(0.5, 'rgba(12, 19, 30, 0.90)');
  grad.addColorStop(1, 'rgba(6, 10, 17, 0.92)');
  ctx.fillStyle = grad;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = GOLD_DIM;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
  roundRect(ctx, x + 1, y + 1, w - 2, Math.max(2, h * 0.16), r - 2);
  ctx.fill();
}

function drawReadoutBox(ctx, x, y, label, value, unit, accent) {
  glassPanel(ctx, x, y, 148, 64, 10);
  ctx.fillStyle = accent;
  ctx.fillRect(x, y + 10, 3.5, 44);
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x + 13, y + 21);
  ctx.save();
  ctx.shadowColor = 'rgba(160, 210, 255, 0.55)';
  ctx.shadowBlur = 9;
  ctx.fillStyle = INK;
  ctx.font = 'bold 32px ui-monospace, monospace';
  ctx.fillText(value, x + 13, y + 55);
  const valueWidth = ctx.measureText(value).width;
  ctx.restore();
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(234, 246, 255, 0.65)';
  ctx.fillText(unit, x + 21 + valueWidth, y + 55);
}

/** One round steam gauge with a needle, tick ring and digital caption. */
function drawDialGauge(ctx, cx, cy, radius, label, valueText, needleAngle, minLabel, maxLabel) {
  const grad = ctx.createRadialGradient(cx, cy - radius * 0.3, radius * 0.2, cx, cy, radius);
  grad.addColorStop(0, '#26394e');
  grad.addColorStop(1, '#0a141f');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = GOLD_DIM;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.lineWidth = 1;
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const inner = radius * 0.78, outer = radius * 0.92;
    ctx.strokeStyle = 'rgba(234, 246, 255, 0.7)';
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(234, 246, 255, 0.75)';
  ctx.font = `bold ${Math.max(9, radius * 0.22)}px system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(minLabel, cx - radius * 0.82, cy + radius * 0.42);
  ctx.textAlign = 'right';
  ctx.fillText(maxLabel, cx + radius * 0.82, cy + radius * 0.42);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needleAngle) * radius * 0.72, cy + Math.sin(needleAngle) * radius * 0.72);
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `bold ${Math.max(10, radius * 0.26)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.fillText(valueText, cx, cy + radius * 0.52);
  ctx.fillStyle = 'rgba(255, 196, 77, 0.9)';
  ctx.font = `bold ${Math.max(9, radius * 0.22)}px system-ui, sans-serif`;
  ctx.fillText(label, cx, cy - radius * 0.55);
}

/** Artificial horizon: sky/ground ball that rolls and pitches with the jet. */
function drawAttitudeIndicator(ctx, cx, cy, radius, state) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-state.roll);
  const pitchOffset = state.pitch * radius * 1.4;
  const sky = ctx.createLinearGradient(0, -radius, 0, pitchOffset);
  sky.addColorStop(0, '#2f7fc4');
  sky.addColorStop(1, '#79b6e8');
  ctx.fillStyle = sky;
  ctx.fillRect(-radius, -radius + pitchOffset - radius, radius * 2, radius * 2);
  ctx.fillStyle = '#7a4d22';
  ctx.fillRect(-radius, pitchOffset, radius * 2, radius * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-radius, pitchOffset);
  ctx.lineTo(radius, pitchOffset);
  ctx.stroke();
  for (const off of [-0.5, -0.25, 0.25, 0.5]) {
    const y = pitchOffset + off * radius;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-radius * 0.28, y);
    ctx.lineTo(radius * 0.28, y);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - radius * 0.55, cy);
  ctx.lineTo(cx - radius * 0.15, cy);
  ctx.lineTo(cx - radius * 0.15, cy + radius * 0.14);
  ctx.moveTo(cx + radius * 0.55, cy);
  ctx.lineTo(cx + radius * 0.15, cy);
  ctx.lineTo(cx + radius * 0.15, cy + radius * 0.14);
  ctx.stroke();
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.arc(cx, cy, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = GOLD_DIM;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255, 196, 77, 0.9)';
  ctx.font = `bold ${Math.max(9, radius * 0.22)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', cx, cy - radius - 6);
}

/** Compass rose dial with a heading needle and cardinal letters. */
function drawCompassGauge(ctx, cx, cy, radius, headingDeg) {
  const grad = ctx.createRadialGradient(cx, cy - radius * 0.3, radius * 0.2, cx, cy, radius);
  grad.addColorStop(0, '#1d2f45');
  grad.addColorStop(1, '#0a141f');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = GOLD_DIM;
  ctx.lineWidth = 2;
  ctx.stroke();
  const cardinals = ['N', 'E', 'S', 'W'];
  ctx.font = `bold ${Math.max(11, radius * 0.3)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  for (let i = 0; i < 4; i++) {
    const a = (i * 90 - headingDeg) * Math.PI / 180 - Math.PI / 2;
    ctx.fillStyle = i === 0 ? RED : INK;
    ctx.fillText(cardinals[i], cx + Math.cos(a) * radius * 0.66, cy + Math.sin(a) * radius * 0.66 + 5);
  }
  for (let deg = 0; deg < 360; deg += 30) {
    const a = (deg - headingDeg) * Math.PI / 180 - Math.PI / 2;
    ctx.strokeStyle = 'rgba(234,246,255,0.6)';
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * radius * 0.86, cy + Math.sin(a) * radius * 0.86);
    ctx.lineTo(cx + Math.cos(a) * radius * 0.97, cy + Math.sin(a) * radius * 0.97);
    ctx.stroke();
  }
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(cx, cy - radius - 2);
  ctx.lineTo(cx - 6, cy - radius - 12);
  ctx.lineTo(cx + 6, cy - radius - 12);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.font = `bold ${Math.max(11, radius * 0.3)}px ui-monospace, monospace`;
  ctx.fillText(String(Math.round(headingDeg)).padStart(3, '0') + '°', cx, cy + radius * 0.42);
  ctx.fillStyle = 'rgba(255, 196, 77, 0.9)';
  ctx.font = `bold ${Math.max(9, radius * 0.22)}px system-ui, sans-serif`;
  ctx.fillText('HEADING', cx, cy - radius - 16);
}

function gaugeAngle(value, min, max) {
  const t = Math.min(1, Math.max(0, (value - min) / (max - min)));
  return Math.PI * 0.75 + t * Math.PI * 1.5;
}

/** A PFD tape: vertical scale with moving ticks and a digital window. */
function drawTape(ctx, x, y, h, value, step, window_, label, format) {
  ctx.fillStyle = 'rgba(8, 14, 22, 0.72)';
  roundRect(ctx, x, y, 54, h, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(127, 212, 255, 0.4)';
  ctx.stroke();
  const cy = y + h / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, 54, h);
  ctx.clip();
  ctx.font = 'bold 11px ui-monospace, monospace';
  const first = Math.ceil((value - window_) / step) * step;
  for (let v = first; v <= value + window_; v += step) {
    const ty = cy - ((v - value) / window_) * (h / 2);
    ctx.strokeStyle = 'rgba(234,246,255,0.65)';
    ctx.beginPath();
    ctx.moveTo(x + 40, ty);
    ctx.lineTo(x + 52, ty);
    ctx.stroke();
    ctx.fillStyle = 'rgba(234,246,255,0.85)';
    ctx.textAlign = 'right';
    ctx.fillText(String(Math.round(v)), x + 37, ty + 4);
  }
  ctx.restore();
  // Digital window at the centre.
  ctx.fillStyle = '#05090f';
  roundRect(ctx, x + 3, cy - 13, 48, 26, 4);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.stroke();
  ctx.save();
  ctx.shadowColor = 'rgba(160, 210, 255, 0.6)';
  ctx.shadowBlur = 7;
  ctx.fillStyle = INK;
  ctx.font = 'bold 15px ui-monospace, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(format(value), x + 27, cy + 5);
  ctx.restore();
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, x + 27, y - 6);
}

/** Fuel and damage bars plus gear/brake/stall annunciators. */
function drawStatusCluster(ctx, x, y, state) {
  glassPanel(ctx, x, y, 210, 86, 10);
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = CYAN;
  ctx.fillText('FUEL', x + 12, y + 20);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  roundRect(ctx, x + 58, y + 9, 138, 13, 6);
  ctx.fill();
  ctx.fillStyle = state.fuel < 0.2 ? RED : GREEN;
  roundRect(ctx, x + 58, y + 9, Math.max(4, 138 * state.fuel), 13, 6);
  ctx.fill();
  ctx.fillStyle = CYAN;
  ctx.fillText('HULL', x + 12, y + 46);
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  roundRect(ctx, x + 58, y + 35, 138, 13, 6);
  ctx.fill();
  if (state.damage > 0.01) {
    ctx.fillStyle = RED;
    roundRect(ctx, x + 58, y + 35, Math.max(4, 138 * state.damage), 13, 6);
    ctx.fill();
  }
  const lights = [
    ['GEAR', state.gearDown ? GREEN : RED],
    ['BRK', state.brake ? GOLD : 'rgba(255,255,255,0.25)'],
    ['STALL', state.stallWarning ? RED : 'rgba(255,255,255,0.25)'],
  ];
  lights.forEach(([label, color], i) => {
    const lx = x + 14 + i * 66;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(lx + 7, y + 68, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillText(label, lx + 17, y + 72);
  });
}

/** The compact instrument strip used in chase view (cover screenshot). */
export function drawChaseInstrumentStrip(ctx, width, height, state) {
  const stripH = 124;
  const y = height - stripH - 10;
  glassPanel(ctx, width / 2 - 330, y, 660, stripH, 14);
  const cy = y + 74;
  drawAttitudeIndicator(ctx, width / 2 - 262, cy, 38, state);
  drawDialGauge(ctx, width / 2 - 150, cy, 42, 'AIRSPEED', Math.round(speedKnots(state)) + ' kt',
    gaugeAngle(speedKnots(state), 0, 500), '0', '500');
  drawDialGauge(ctx, width / 2 - 30, cy, 42, 'ALTIMETER', Math.round(altitudeFeet(state)) + ' ft',
    gaugeAngle(altitudeFeet(state), 0, 4000), '0', '4k');
  drawCompassGauge(ctx, width / 2 + 92, cy, 38, headingDegrees(state));
  drawDialGauge(ctx, width / 2 + 208, cy, 42, 'VERT SPEED', Math.round(verticalSpeedFpm(state) / 10) * 10 + '',
    gaugeAngle(verticalSpeedFpm(state), -4000, 4000), '-4k', '+4k');
  // Twin throttle bars (one per engine).
  ctx.fillStyle = GOLD;
  ctx.font = 'bold 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('N1', width / 2 + 292, y + 22);
  for (const dx of [282, 296]) {
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    roundRect(ctx, width / 2 + dx, y + 30, 11, 66, 5);
    ctx.fill();
    ctx.fillStyle = GOLD;
    const th = Math.max(7, 66 * state.throttle);
    roundRect(ctx, width / 2 + dx, y + 30 + (66 - th), 11, th, 5);
    ctx.fill();
  }
}

/** The airliner flight deck: PFD with tapes, compass, VSI, systems. */
export function drawCockpitPanel(ctx, width, height, state) {
  const panelH = Math.round(height * 0.42);
  const y = height - panelH;
  const grad = ctx.createLinearGradient(0, y, 0, height);
  grad.addColorStop(0, '#232f42');
  grad.addColorStop(0.10, '#101a29');
  grad.addColorStop(1, '#05090f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, y, width, panelH);
  ctx.fillStyle = GOLD;
  ctx.fillRect(0, y, width, 2.5);
  ctx.fillStyle = 'rgba(234, 246, 255, 0.88)';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('METRO AIR · FLIGHT DECK', width / 2, y + 26);
  const cy = y + panelH * 0.60;
  const r = Math.min(76, width / 17);
  // PFD cluster: speed tape, attitude ball, altitude tape.
  const pfdX = width * 0.30;
  drawTape(ctx, pfdX - r - 66, cy - r, r * 2, speedKnots(state), 20, 60, 'SPD KT',
    (v) => String(Math.round(v)).padStart(3, '0'));
  drawAttitudeIndicator(ctx, pfdX, cy, r, state);
  drawTape(ctx, pfdX + r + 12, cy - r, r * 2, altitudeFeet(state), 100, 300, 'ALT FT',
    (v) => String(Math.round(v)).padStart(4, '0'));
  // Navigation display: compass rose.
  drawCompassGauge(ctx, width * 0.545, cy, r, headingDegrees(state));
  // Engine / systems column.
  drawDialGauge(ctx, width * 0.70, cy, r * 0.92, 'VERT SPEED',
    (Math.round(verticalSpeedFpm(state) / 10) * 10) + '',
    gaugeAngle(verticalSpeedFpm(state), -4000, 4000), '-4k', '+4k');
  drawDialGauge(ctx, width * 0.845, cy, r * 0.92, 'FUEL', Math.round(state.fuel * 100) + ' %',
    gaugeAngle(state.fuel, 0, 1), 'E', 'F');
  // Gear annunciators under the PFD.
  const gearY = y + panelH - 30;
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const gearLabel = state.gearDown ? 'GEAR ▼ DOWN' : 'GEAR ▲ UP';
  ctx.fillStyle = state.gearDown ? GREEN : RED;
  ctx.fillText(gearLabel, pfdX, gearY);
  ctx.fillStyle = state.brake ? GOLD : 'rgba(234,246,255,0.5)';
  ctx.fillText(state.brake ? 'BRAKE SET' : 'BRAKE OFF', width * 0.545, gearY);
  ctx.fillStyle = GOLD;
  ctx.fillText('THR ' + Math.round(state.throttle * 100) + ' %', width * 0.70, gearY);
  ctx.fillStyle = 'rgba(234,246,255,0.5)';
  ctx.fillText(state.stallWarning ? 'STALL' : 'APU · READY', width * 0.845, gearY);
  // Yoke hint at the bottom centre.
  ctx.strokeStyle = 'rgba(170, 200, 230, 0.45)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(width / 2, height + 52, 78, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
}

/** Top-of-screen HUD: numerals, banner, objective, status cluster. */
export function drawFlightHud(ctx, width, height, state, director) {
  drawReadoutBox(ctx, 16, 14, 'ALTITUDE', String(Math.round(altitudeFeet(state))), 'ft', CYAN);
  drawReadoutBox(ctx, 176, 14, 'SPEED', String(Math.round(speedKnots(state))), 'kt', GREEN);
  drawReadoutBox(ctx, width - 344, 14, 'HEADING', String(Math.round(headingDegrees(state))).padStart(3, '0'), 'deg', GOLD);
  // Mission banner, centred, in a deep gold glass chip. The font shrinks
  // on long banners so the chip never collides with the readout boxes.
  const banner = director.bannerText(state);
  let bannerSize = 22;
  ctx.font = `bold ${bannerSize}px system-ui, sans-serif`;
  while (ctx.measureText(banner).width > 540 && bannerSize > 13) {
    bannerSize -= 1;
    ctx.font = `bold ${bannerSize}px system-ui, sans-serif`;
  }
  const bw = ctx.measureText(banner).width + 48;
  glassPanel(ctx, width / 2 - bw / 2, 14, bw, 46, 12);
  ctx.fillStyle = '#ffe1a0';
  ctx.textAlign = 'center';
  ctx.save();
  ctx.shadowColor = 'rgba(255, 180, 60, 0.45)';
  ctx.shadowBlur = 8;
  ctx.fillText(banner, width / 2, 46);
  ctx.restore();
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(240, 246, 255, 0.94)';
  ctx.fillText(director.objectiveText(state), width / 2, 84);
  // Rings counter chip (ring mission) or generic sortie chip.
  if (director.activeId === 'rings') {
    glassPanel(ctx, width - 176, 14, 160, 64, 10);
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('RINGS', width - 163, 35);
    ctx.fillStyle = INK;
    ctx.font = 'bold 30px ui-monospace, monospace';
    ctx.fillText(director.ringsPassed + ' / 8', width - 163, 67);
  }
  drawStatusCluster(ctx, width - 226, 92, state);
  if (state.crashed) {
    ctx.fillStyle = 'rgba(60, 4, 4, 0.55)';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#ffb3b3';
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.crashReason, width / 2, height / 2 - 10);
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillText('Press R to fly again', width / 2, height / 2 + 30);
  }
  if (director.landingGrade && director.activeId === 'landing' && !director.completed) {
    ctx.fillStyle = GOLD;
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(director.landingGrade, width / 2, 118);
  }
}

/** Title / mission menu drawn over the orbiting city vista, cover-style. */
export function drawMenuScreen(ctx, width, height) {
  const panelW = Math.min(640, width - 60);
  const panelX = (width - panelW) / 2;
  const panelY = 50;
  glassPanel(ctx, panelX, panelY, panelW, height - 100, 18);
  ctx.textAlign = 'center';
  // Cover title treatment: gold gradient wordmark with a double rule.
  const titleGrad = ctx.createLinearGradient(0, panelY + 18, 0, panelY + 78);
  titleGrad.addColorStop(0, '#ffe9b0');
  titleGrad.addColorStop(0.55, '#ffc44d');
  titleGrad.addColorStop(1, '#d18a1d');
  ctx.save();
  ctx.shadowColor = 'rgba(255, 170, 50, 0.5)';
  ctx.shadowBlur = 16;
  ctx.fillStyle = titleGrad;
  ctx.font = 'bold 47px system-ui, sans-serif';
  ctx.fillText('METRO AIR', width / 2, panelY + 62);
  ctx.restore();
  ctx.fillStyle = INK;
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.fillText('— S K Y L I N E   R U N —', width / 2, panelY + 92);
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(panelX + 60, panelY + 106);
  ctx.lineTo(panelX + panelW - 60, panelY + 106);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(panelX + 60, panelY + 111);
  ctx.lineTo(panelX + panelW - 60, panelY + 111);
  ctx.stroke();
  ctx.fillStyle = 'rgba(234, 246, 255, 0.85)';
  ctx.font = '14.5px system-ui, sans-serif';
  ctx.fillText('A hand-built WebGL airliner over a golden-hour city', width / 2, panelY + 134);
  ctx.fillStyle = CYAN;
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillText('CHOOSE YOUR SORTIE — PRESS 1, 2, 3 OR 4', width / 2, panelY + 162);
  ctx.textAlign = 'left';
  let y = panelY + 190;
  MISSION_LIST.forEach((mission, i) => {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.055)';
    roundRect(ctx, panelX + 24, y - 24, panelW - 48, 60, 10);
    ctx.fill();
    ctx.fillStyle = GOLD;
    ctx.fillRect(panelX + 24, y - 24, 4, 60);
    ctx.font = 'bold 17.5px system-ui, sans-serif';
    ctx.fillText((i + 1) + '  ' + mission.name, panelX + 42, y);
    ctx.fillStyle = 'rgba(234, 246, 255, 0.88)';
    ctx.font = '13px system-ui, sans-serif';
    wrapText(ctx, mission.goal, panelX + 42, y + 19, panelW - 84, 16);
    y += 71;
  });
  ctx.fillStyle = CYAN;
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('CONTROLS', width / 2, y + 4);
  ctx.fillStyle = 'rgba(234, 246, 255, 0.9)';
  ctx.font = '14px system-ui, sans-serif';
  const lines = [
    'Arrows or mouse — pitch & roll · A/D or Q/E — rudder · W/S or Shift/Ctrl — throttle',
    'V — cockpit / chase camera · G — landing gear · B — wheel brake · M — next mission',
    'Jet engines spool slowly and she turns wide — plan your approaches early.',
    'Press ENTER to take the active sortie, or 1–4 to pick one.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, width / 2, y + 27 + i * 20));
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '', yy = y;
  for (const word of words) {
    const test = line ? line + ' ' + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, yy);
}
