// geometry-builder.js — collects transformed boxes, cones and tori into one
// flat vertex-coloured mesh. Every prop in the game (aircraft, trees, runway
// furniture, beacons, clouds) is assembled with this builder; there are no
// loaded models and no image assets anywhere in Metro Air — Skyline Run.

/** Multiply a 3x3 rotation (given as 9 numbers, row major) by a vector. */
function rotateVector(rot, x, y, z) {
  return [
    rot[0] * x + rot[1] * y + rot[2] * z,
    rot[3] * x + rot[4] * y + rot[5] * z,
    rot[6] * x + rot[7] * y + rot[8] * z,
  ];
}

/** Build a rotation matrix from yaw (Y), pitch (X) and roll (Z) in radians. */
export function rotationFromYawPitchRoll(yaw, pitch, roll) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  // R = Ry * Rx * Rz
  return [
    cy * cr + sy * sp * sr, -cy * sr + sy * sp * cr, sy * cp,
    cp * sr, cp * cr, -sp,
    -sy * cr + cy * sp * sr, sy * sr + cy * sp * cr, cy * cp,
  ];
}

export class GeometryBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.colors = [];
    this.indices = [];
    this.vertexCount = 0;
  }

  /** Push one quad (two triangles) with a flat normal and a single colour. */
  addQuad(corners, normal, color) {
    const base = this.vertexCount;
    for (const c of corners) {
      this.positions.push(c[0], c[1], c[2]);
      this.normals.push(normal[0], normal[1], normal[2]);
      this.colors.push(color[0], color[1], color[2]);
    }
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    this.vertexCount += 4;
  }

  /**
   * Add an axis-aligned box, then rotate it by yaw/pitch/roll and move it to
   * (cx, cy, cz). Sizes are full extents. Colour is [r, g, b] in 0..1.
   */
  addBox(cx, cy, cz, sx, sy, sz, color, yaw = 0, pitch = 0, roll = 0) {
    const rot = rotationFromYawPitchRoll(yaw, pitch, roll);
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const corner = (x, y, z) => {
      const r = rotateVector(rot, x, y, z);
      return [cx + r[0], cy + r[1], cz + r[2]];
    };
    const faceNormal = (x, y, z) => rotateVector(rot, x, y, z);
    // Six faces, wound counter-clockwise seen from outside.
    this.addQuad([corner(-hx, -hy, hz), corner(hx, -hy, hz), corner(hx, hy, hz), corner(-hx, hy, hz)], faceNormal(0, 0, 1), color);
    this.addQuad([corner(hx, -hy, -hz), corner(-hx, -hy, -hz), corner(-hx, hy, -hz), corner(hx, hy, -hz)], faceNormal(0, 0, -1), color);
    this.addQuad([corner(hx, -hy, hz), corner(hx, -hy, -hz), corner(hx, hy, -hz), corner(hx, hy, hz)], faceNormal(1, 0, 0), color);
    this.addQuad([corner(-hx, -hy, -hz), corner(-hx, -hy, hz), corner(-hx, hy, hz), corner(-hx, hy, -hz)], faceNormal(-1, 0, 0), color);
    this.addQuad([corner(-hx, hy, hz), corner(hx, hy, hz), corner(hx, hy, -hz), corner(-hx, hy, -hz)], faceNormal(0, 1, 0), color);
    this.addQuad([corner(-hx, -hy, -hz), corner(hx, -hy, -hz), corner(hx, -hy, hz), corner(-hx, -hy, hz)], faceNormal(0, -1, 0), color);
  }

  /** Add a cone (pyramid with `sides` faces) standing on its base centre. */
  addCone(cx, cy, cz, radius, height, color, sides = 6) {
    const apex = [cx, cy + height, cz];
    for (let i = 0; i < sides; i++) {
      const a0 = (i / sides) * Math.PI * 2;
      const a1 = ((i + 1) / sides) * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * radius, cy, cz + Math.sin(a0) * radius];
      const p1 = [cx + Math.cos(a1) * radius, cy, cz + Math.sin(a1) * radius];
      const mid = [(p0[0] + p1[0]) / 2, cy, (p0[2] + p1[2]) / 2];
      const n = [mid[0] - cx, radius * 0.4, mid[2] - cz];
      const len = Math.hypot(n[0], n[1], n[2]) || 1;
      const base = this.vertexCount;
      for (const p of [p1, p0, apex]) {
        this.positions.push(p[0], p[1], p[2]);
        this.normals.push(n[0] / len, n[1] / len, n[2] / len);
        this.colors.push(color[0], color[1], color[2]);
      }
      this.indices.push(base, base + 1, base + 2);
      this.vertexCount += 3;
    }
  }

  /** Add a flat ring (torus) centred at (cx, cy, cz), facing +Z before yaw. */
  addTorus(cx, cy, cz, ringRadius, tubeRadius, color, yaw = 0, tubeSegments = 10, ringSegments = 28) {
    const rot = rotationFromYawPitchRoll(yaw, 0, 0);
    const place = (x, y, z) => {
      const r = rotateVector(rot, x, y, z);
      return [cx + r[0], cy + r[1], cz + r[2]];
    };
    const grid = [];
    for (let i = 0; i <= ringSegments; i++) {
      const a = (i / ringSegments) * Math.PI * 2;
      const ringPoint = [Math.cos(a) * ringRadius, Math.sin(a) * ringRadius, 0];
      const row = [];
      for (let j = 0; j <= tubeSegments; j++) {
        const b = (j / tubeSegments) * Math.PI * 2;
        const local = [
          ringPoint[0] + Math.cos(a) * Math.cos(b) * tubeRadius,
          ringPoint[1] + Math.sin(a) * Math.cos(b) * tubeRadius,
          Math.sin(b) * tubeRadius,
        ];
        const normalLocal = [
          Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b),
        ];
        const p = place(local[0], local[1], local[2]);
        const n = rotateVector(rot, normalLocal[0], normalLocal[1], normalLocal[2]);
        row.push(this.vertexCount);
        this.positions.push(p[0], p[1], p[2]);
        this.normals.push(n[0], n[1], n[2]);
        this.colors.push(color[0], color[1], color[2]);
        this.vertexCount += 1;
      }
      grid.push(row);
    }
    for (let i = 0; i < ringSegments; i++) {
      for (let j = 0; j < tubeSegments; j++) {
        const a = grid[i][j], b = grid[i + 1][j], c = grid[i + 1][j + 1], d = grid[i][j + 1];
        this.indices.push(a, b, d, b, c, d);
      }
    }
  }

  /**
   * Add a tapered tube along the local Z axis (used for the airliner
   * fuselage and engine nacelles). `sections` is a list of [z, radius,
   * color] from tail (-Z) to nose (+Z); consecutive sections are joined
   * with smooth radial normals, and both open ends are capped with a fan.
   */
  addTube(cx, cy, cz, sections, sides = 14) {
    const ringStart = [];
    for (const [z, radius, color] of sections) {
      ringStart.push(this.vertexCount);
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        const nx = Math.cos(a), ny = Math.sin(a);
        this.positions.push(cx + nx * radius, cy + ny * radius, cz + z);
        this.normals.push(nx, ny, 0);
        this.colors.push(color[0], color[1], color[2]);
        this.vertexCount += 1;
      }
    }
    for (let s = 0; s < sections.length - 1; s++) {
      for (let i = 0; i < sides; i++) {
        const a = ringStart[s] + i, b = a + 1, c = ringStart[s + 1] + i, d = c + 1;
        this.indices.push(a, c, b, b, c, d);
      }
    }
    // End caps: a centre vertex fanned to the first / last ring.
    const cap = (ringIdx, flip) => {
      const [z, , color] = sections[ringIdx];
      const centre = this.vertexCount;
      this.positions.push(cx, cy, cz + z);
      this.normals.push(0, 0, flip ? 1 : -1);
      this.colors.push(color[0], color[1], color[2]);
      this.vertexCount += 1;
      for (let i = 0; i < sides; i++) {
        const a = ringStart[ringIdx] + i, b = a + 1;
        if (flip) this.indices.push(centre, a, b); else this.indices.push(centre, b, a);
      }
    };
    cap(0, false);
    cap(sections.length - 1, true);
  }

  /** Add a flat disc facing +Z (fan discs, intake faces, blob shadow). */
  addDisc(cx, cy, cz, radius, color, segments = 20) {
    const centre = this.vertexCount;
    this.positions.push(cx, cy, cz);
    this.normals.push(0, 0, 1);
    this.colors.push(color[0], color[1], color[2]);
    this.vertexCount += 1;
    for (let i = 0; i <= segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      this.positions.push(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, cz);
      this.normals.push(0, 0, 1);
      this.colors.push(color[0], color[1], color[2]);
      this.vertexCount += 1;
    }
    for (let i = 0; i < segments; i++) {
      this.indices.push(centre, centre + 1 + i, centre + 2 + i);
    }
  }

  /** Freeze the collected arrays into plain mesh data for the renderer. */
  build() {
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      colors: new Float32Array(this.colors),
      indices: new Uint32Array(this.indices),
    };
  }
}
