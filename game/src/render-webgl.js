// render-webgl.js — a small hand-written WebGL renderer for Metro Air:
// one lit, fogged, vertex-coloured triangle program with per-fragment
// Blinn-Phong specular, hemisphere ambient, a procedural lit-window mode
// for city facades, an animated water mode with a sun-glint path, and a
// gradient sky dome pass with sun glow. No libraries: shaders, matrix
// maths and buffer handling live here.

// ---------------------------------------------------------------- matrices
export function mat4Identity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

export function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = s;
    }
  }
  return out;
}

export function mat4Perspective(fovYRadians, aspect, near, far) {
  const f = 1 / Math.tan(fovYRadians / 2);
  const out = new Float32Array(16);
  out[0] = f / aspect; out[5] = f;
  out[10] = (far + near) / (near - far); out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

export function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let zl = Math.hypot(zx, zy, zz) || 1; zx /= zl; zy /= zl; zz /= zl;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  let xl = Math.hypot(xx, xy, xz) || 1; xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  const out = mat4Identity();
  out[0] = xx; out[1] = yx; out[2] = zx;
  out[4] = xy; out[5] = yy; out[6] = zy;
  out[8] = xz; out[9] = yz; out[10] = zz;
  out[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  out[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  out[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  return out;
}

/** Model matrix from position + yaw/pitch/roll (aeronautical order Y-X-Z). */
export function mat4FromPose(x, y, z, yaw, pitch, roll, scale = 1) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const out = mat4Identity();
  out[0] = (cy * cr + sy * sp * sr) * scale;
  out[1] = (cp * sr) * scale;
  out[2] = (-sy * cr + cy * sp * sr) * scale;
  out[4] = (-cy * sr + sy * sp * cr) * scale;
  out[5] = (cp * cr) * scale;
  out[6] = (sy * sr + cy * sp * cr) * scale;
  out[8] = (sy * cp) * scale;
  out[9] = (-sp) * scale;
  out[10] = (cy * cp) * scale;
  out[12] = x; out[13] = y; out[14] = z;
  return out;
}

export function mat4Translation(x, y, z) {
  const out = mat4Identity();
  out[12] = x; out[13] = y; out[14] = z;
  return out;
}

/** Forward vector for a heading (0 = north/-Z) and pitch, as [x, y, z]. */
export function forwardVector(heading, pitch) {
  return [
    -Math.sin(heading) * Math.cos(pitch),
    Math.sin(pitch),
    -Math.cos(heading) * Math.cos(pitch),
  ];
}

/** Right vector for a heading, as [x, y, z]. */
export function rightVector(heading) {
  return [Math.cos(heading), 0, -Math.sin(heading)];
}

/** Golden-hour sun: low in the west-northwest, warm. Direction TO the sun. */
export const SUN_DIRECTION = (() => {
  const v = [-0.66, 0.34, -0.30];
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
})();

// ---------------------------------------------------------------- shaders
const VERT_SRC = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec3 aColor;
uniform mat4 uModelViewProj;
uniform mat4 uModel;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vViewZ;
void main() {
  vec4 world = uModel * vec4(aPosition, 1.0);
  vec4 view = uModelViewProj * vec4(aPosition, 1.0);
  gl_Position = view;
  vColor = aColor;
  vNormal = normalize(mat3(uModel) * aNormal);
  vWorld = world.xyz;
  vViewZ = -view.z;
}`;

const FRAG_SRC = `
precision mediump float;
uniform vec3 uSunDirection;
uniform vec3 uCamPos;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uUnlit;
uniform float uOpacity;
uniform float uSpecStrength;
uniform float uSpecPower;
uniform float uWater;
uniform float uWindows;
uniform float uTime;
varying vec3 vColor;
varying vec3 vNormal;
varying vec3 vWorld;
varying float vViewZ;

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

void main() {
  vec3 sunDir = normalize(uSunDirection);
  vec3 viewDir = normalize(uCamPos - vWorld);
  vec3 n = normalize(vNormal);
  vec3 base = vColor;

  // Water: ripple the normal with two travelling sine fields so the sun
  // glint sparkles; the phase is driven by uTime (pinned in shot mode).
  if (uWater > 0.5) {
    float t = uTime;
    float rx = sin(vWorld.x * 0.31 + t * 1.35) * 0.055
             + sin(vWorld.x * 0.081 - t * 0.62) * 0.075
             + sin((vWorld.x + vWorld.z) * 0.045 + t * 0.4) * 0.05;
    float rz = sin(vWorld.z * 0.27 - t * 1.1) * 0.055
             + sin(vWorld.z * 0.093 + t * 0.53) * 0.075;
    n = normalize(vec3(rx, 1.0, rz));
  }

  // City facades: a procedural window grid in world space. Lit windows
  // glow warm or cool by hash; unlit ones read as dark glass.
  float emissive = 0.0;
  vec3 emissiveColor = vec3(0.0);
  if (uWindows > 0.5 && abs(n.y) < 0.45) {
    vec2 faceCoord = abs(n.x) > 0.5 ? vec2(vWorld.z, vWorld.y) : vec2(vWorld.x, vWorld.y);
    vec2 cell = vec2(3.1, 3.35);
    vec2 id = floor(faceCoord / cell);
    vec2 f = fract(faceCoord / cell);
    float inWindow = step(0.20, f.x) * step(f.x, 0.80) * step(0.28, f.y) * step(f.y, 0.82);
    if (inWindow > 0.5) {
      float h1 = hash21(id);
      float h2 = hash21(id + 17.7);
      vec3 glass = base * 0.22 + vec3(0.03, 0.045, 0.07);
      vec3 litWarm = vec3(1.0, 0.72, 0.38);
      vec3 litCool = vec3(0.72, 0.84, 1.0);
      vec3 litColor = mix(litWarm, litCool, step(0.72, h2));
      float isLit = step(h1, 0.52);
      base = mix(glass, base * 0.35, 0.25);
      emissive = isLit * 1.25;
      emissiveColor = litColor;
      if (isLit < 0.5) base = glass;
    }
  }

  // Golden-hour lighting: wrapped diffuse (soft terminator), hemisphere
  // ambient so no face is ever a single flat band, warm sun colour.
  float wrap = max((dot(n, sunDir) + 0.28) / 1.28, 0.0);
  vec3 hemi = mix(vec3(0.40, 0.34, 0.28), vec3(0.46, 0.58, 0.78), n.y * 0.5 + 0.5);
  vec3 sunTint = vec3(1.0, 0.76, 0.50);
  vec3 lit = base * (hemi * 0.62 + sunTint * wrap * 0.95);

  // Blinn-Phong specular: glossy paint, glass and the water glint path.
  vec3 halfV = normalize(sunDir + viewDir);
  float spec = pow(max(dot(n, halfV), 0.0), uSpecPower) * uSpecStrength;
  if (uWater > 0.5) {
    float fres = pow(1.0 - max(dot(n, viewDir), 0.0), 3.0);
    lit = mix(lit, vec3(0.55, 0.62, 0.72), fres * 0.45);
    spec = pow(max(dot(n, halfV), 0.0), 210.0) * 3.0
         + pow(max(dot(n, halfV), 0.0), 36.0) * 0.42;
  }
  lit += sunTint * spec;
  lit += emissiveColor * emissive;

  vec3 shaded = mix(lit, base, uUnlit);
  float fogF = smoothstep(uFogNear, uFogFar, vViewZ);
  vec3 finalColor = mix(shaded, uFogColor, fogF * (1.0 - uUnlit * 0.55));
  gl_FragColor = vec4(finalColor, uOpacity);
}`;

const SKY_VERT_SRC = `
attribute vec2 aClip;
varying vec2 vClip;
void main() { vClip = aClip; gl_Position = vec4(aClip, 0.999, 1.0); }`;

const SKY_FRAG_SRC = `
precision mediump float;
uniform vec2 uSunScreen;
varying vec2 vClip;
void main() {
  float t = clamp(vClip.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 horizon = vec3(1.0, 0.74, 0.47);
  vec3 lowBand = vec3(0.96, 0.78, 0.60);
  vec3 zenith = vec3(0.22, 0.47, 0.82);
  vec3 color = mix(horizon, lowBand, smoothstep(0.42, 0.58, t));
  color = mix(color, zenith, smoothstep(0.55, 0.95, t));
  vec2 d = vClip - uSunScreen;
  d.x *= 1.6;
  float glow = exp(-dot(d, d) * 7.0);
  float halo = exp(-dot(d, d) * 1.8);
  float disc = smoothstep(0.012, 0.006, dot(d, d));
  color += vec3(1.0, 0.80, 0.48) * glow * 0.60
         + vec3(1.0, 0.62, 0.30) * halo * 0.22
         + vec3(1.0, 0.96, 0.85) * disc * 1.1;
  gl_FragColor = vec4(color, 1.0);
}`;

function compileShader(gl, type, src) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error('shader compile failed: ' + gl.getShaderInfoLog(shader));
  }
  return shader;
}

function linkProgram(gl, vertSrc, fragSrc) {
  const program = gl.createProgram();
  gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, vertSrc));
  gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, fragSrc));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error('program link failed: ' + gl.getProgramInfoLog(program));
  }
  return program;
}

// ---------------------------------------------------------------- renderer
export class WebglRenderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
    if (!gl) throw new Error('WebGL is not available in this browser');
    gl.getExtension('OES_element_index_uint'); // meshes use 32-bit indices
    this.gl = gl;
    this.canvas = canvas;
    this.program = linkProgram(gl, VERT_SRC, FRAG_SRC);
    this.skyProgram = linkProgram(gl, SKY_VERT_SRC, SKY_FRAG_SRC);
    const U = (name) => gl.getUniformLocation(this.program, name);
    this.loc = {
      position: gl.getAttribLocation(this.program, 'aPosition'),
      normal: gl.getAttribLocation(this.program, 'aNormal'),
      color: gl.getAttribLocation(this.program, 'aColor'),
      mvp: U('uModelViewProj'),
      model: U('uModel'),
      sun: U('uSunDirection'),
      camPos: U('uCamPos'),
      fogColor: U('uFogColor'),
      fogNear: U('uFogNear'),
      fogFar: U('uFogFar'),
      unlit: U('uUnlit'),
      opacity: U('uOpacity'),
      specStrength: U('uSpecStrength'),
      specPower: U('uSpecPower'),
      water: U('uWater'),
      windows: U('uWindows'),
      time: U('uTime'),
    };
    this.skyLoc = {
      clip: gl.getAttribLocation(this.skyProgram, 'aClip'),
      sunScreen: gl.getUniformLocation(this.skyProgram, 'uSunScreen'),
    };
    this.skyBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    this.sunDirection = SUN_DIRECTION.slice();
    this.fogColor = [0.88, 0.76, 0.60];
    this.time = 0;
  }

  /** Upload mesh data once; returns an opaque mesh handle. */
  createMesh(data) {
    const gl = this.gl;
    const make = (array) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, array, gl.STATIC_DRAW);
      return buffer;
    };
    const indexBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.indices, gl.STATIC_DRAW);
    return {
      positionBuffer: make(data.positions),
      normalBuffer: make(data.normals),
      colorBuffer: make(data.colors),
      indexBuffer,
      indexCount: data.indices.length,
    };
  }

  /** Clear and paint the gradient sky; sunScreen is clip-space [x, y]. */
  beginFrame(sunScreen, camPos = [0, 0, 0], time = 0) {
    const gl = this.gl;
    this.time = time;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(this.fogColor[0], this.fogColor[1], this.fogColor[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.skyProgram);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.skyBuffer);
    gl.enableVertexAttribArray(this.skyLoc.clip);
    gl.vertexAttribPointer(this.skyLoc.clip, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(this.skyLoc.sunScreen, sunScreen[0], sunScreen[1]);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);
    gl.useProgram(this.program);
    gl.uniform3fv(this.loc.sun, this.sunDirection);
    gl.uniform3fv(this.loc.camPos, camPos);
    gl.uniform3fv(this.loc.fogColor, this.fogColor);
    gl.uniform1f(this.loc.fogNear, 650);
    gl.uniform1f(this.loc.fogFar, 4600);
    gl.uniform1f(this.loc.time, time);
  }

  /** Draw one mesh with a model matrix under the current view-projection. */
  drawMesh(mesh, model, viewProj, options = {}) {
    const gl = this.gl;
    const bind = (buffer, location) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 3, gl.FLOAT, false, 0, 0);
    };
    bind(mesh.positionBuffer, this.loc.position);
    bind(mesh.normalBuffer, this.loc.normal);
    bind(mesh.colorBuffer, this.loc.color);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
    gl.uniformMatrix4fv(this.loc.model, false, model);
    gl.uniformMatrix4fv(this.loc.mvp, false, mat4Multiply(viewProj, model));
    gl.uniform1f(this.loc.unlit, options.unlit ? 1 : 0);
    gl.uniform1f(this.loc.opacity, options.opacity !== undefined ? options.opacity : 1);
    gl.uniform1f(this.loc.specStrength, options.specular !== undefined ? options.specular : 0.12);
    gl.uniform1f(this.loc.specPower, options.shininess !== undefined ? options.shininess : 24);
    gl.uniform1f(this.loc.water, options.water ? 1 : 0);
    gl.uniform1f(this.loc.windows, options.windows ? 1 : 0);
    if (options.opacity !== undefined && options.opacity < 1) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
    }
    gl.drawElements(gl.TRIANGLES, mesh.indexCount, gl.UNSIGNED_INT, 0);
    if (options.opacity !== undefined && options.opacity < 1) {
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }
  }
}

/** Project a world direction through a view-projection matrix to clip XY. */
export function sunScreenPosition(viewProj, direction) {
  const m = new Float32Array(viewProj);
  m[12] = 0; m[13] = 0; m[14] = 0; // direction: ignore camera translation
  const x = direction[0], y = direction[1], z = direction[2];
  const cx = m[0] * x + m[4] * y + m[8] * z;
  const cy = m[1] * x + m[5] * y + m[9] * z;
  const cw = m[3] * x + m[7] * y + m[11] * z;
  if (cw <= 0.001) return [4, 4]; // sun behind the camera: park the glow off-screen
  return [cx / cw, cy / cw];
}
