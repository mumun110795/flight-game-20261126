// input-controls.js — keyboard and mouse capture for Metro Air — Skyline Run.
// Arrows / WASD fly the aircraft, W/S and Shift/Ctrl work the throttle,
// V swaps camera, G gear, B brake, M mission cycle, Enter starts, R restarts.

export class InputControls {
  constructor() {
    this.keys = new Set();
    this.toggleHandlers = [];
    this.mousePitch = 0;
    this.mouseRoll = 0;
    this.mouseActive = false;
    this.lastMouseX = 0;
    this.lastMouseY = 0;
  }

  /** Begin listening on the window. Safe to call once at boot. */
  attach() {
    window.addEventListener('keydown', (event) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
        event.preventDefault();
      }
      if (!event.repeat) {
        for (const handler of this.toggleHandlers) handler(event.code);
      }
      this.keys.add(event.code);
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('mousedown', (event) => {
      this.mouseActive = true;
      this.lastMouseX = event.clientX;
      this.lastMouseY = event.clientY;
    });
    window.addEventListener('mouseup', () => { this.mouseActive = false; });
    window.addEventListener('mousemove', (event) => {
      if (!this.mouseActive) return;
      this.mouseRoll = clampInput((event.clientX - this.lastMouseX) / 90);
      this.mousePitch = clampInput((event.clientY - this.lastMouseY) / 90);
    });
  }

  /** Register a callback fired once per physical key press with its code. */
  onToggle(handler) {
    this.toggleHandlers.push(handler);
  }

  isDown(code) {
    return this.keys.has(code);
  }

  /**
   * Sample the current control deflections.
   * pitch: +1 pulls the nose up. roll: +1 banks right. yaw: +1 rudders right.
   * throttleDelta: +1 pushes the lever forward.
   */
  sample() {
    let pitch = 0, roll = 0, yaw = 0, throttleDelta = 0;
    if (this.isDown('ArrowDown')) pitch += 1;
    if (this.isDown('ArrowUp')) pitch -= 1;
    if (this.isDown('ArrowLeft') || this.isDown('KeyA')) roll -= 1;
    if (this.isDown('ArrowRight') || this.isDown('KeyD')) roll += 1;
    if (this.isDown('KeyQ')) yaw -= 1;
    if (this.isDown('KeyE')) yaw += 1;
    if (this.isDown('KeyW') || this.isDown('ShiftLeft') || this.isDown('ShiftRight')) throttleDelta += 1;
    if (this.isDown('KeyS') || this.isDown('ControlLeft') || this.isDown('ControlRight')) throttleDelta -= 1;
    if (this.mouseActive) {
      roll += this.mouseRoll;
      pitch += this.mousePitch;
    }
    return {
      pitch: clampInput(pitch),
      roll: clampInput(roll),
      yaw: clampInput(yaw),
      throttleDelta: clampInput(throttleDelta),
    };
  }
}

function clampInput(value) {
  return Math.min(1, Math.max(-1, value));
}
