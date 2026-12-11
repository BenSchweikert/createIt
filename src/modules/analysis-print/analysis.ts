import type { BodyMesh } from '@core/api';

/**
 * Printability analyses on display meshes. The build direction is +Z: exported files keep
 * the model coordinates, so a part modelled on the XY plane lies flat in the slicer.
 */

type V = [number, number, number];

function vertex(body: BodyMesh, index: number): V {
  const i = body.indices[index]! * 3;
  return [body.positions[i]!, body.positions[i + 1]!, body.positions[i + 2]!];
}

/** Triangle corners, unit normal (outward, oriented by the mesh normals) and area. */
export function triangle(body: BodyMesh, t: number): { a: V; b: V; c: V; normal: V; area: number } {
  const a = vertex(body, t * 3);
  const b = vertex(body, t * 3 + 1);
  const c = vertex(body, t * 3 + 2);
  const u: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const w: V = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n: V = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const length = Math.hypot(...n);
  if (length === 0) return { a, b, c, normal: [0, 0, 0], area: 0 };
  n = [n[0] / length, n[1] / length, n[2] / length];
  // Winding is not guaranteed; the vertex normals point outwards.
  let s = 0;
  for (let k = 0; k < 3; k++) {
    const i = body.indices[t * 3 + k]! * 3;
    s += n[0] * body.normals[i]! + n[1] * body.normals[i + 1]! + n[2] * body.normals[i + 2]!;
  }
  if (s < 0) n = [-n[0], -n[1], -n[2]];
  return { a, b, c, normal: n, area: length / 2 };
}

export const triangleCount = (body: BodyMesh) => body.indices.length / 3;

/** Lowest point of all bodies: where the part touches the print bed. */
export function bedLevel(bodies: BodyMesh[]): number {
  let min = Infinity;
  for (const body of bodies) for (let i = 2; i < body.positions.length; i += 3) min = Math.min(min, body.positions[i]!);
  return min;
}

export const OVERHANG = { fine: 0, overhang: 1, bed: 2 } as const;

/**
 * Per triangle: 1 when it faces downwards steeper than `angle` (degrees from vertical,
 * 0 = wall, 90 = ceiling), 2 when it lies on the bed, else 0.
 */
export function overhangClasses(body: BodyMesh, angle: number, bedZ: number, tolerance = 0.01): Uint8Array {
  const limit = Math.sin((angle * Math.PI) / 180);
  const result = new Uint8Array(triangleCount(body));
  for (let t = 0; t < result.length; t++) {
    const { a, b, c, normal } = triangle(body, t);
    if (normal[2] >= 0) continue;
    if (Math.max(a[2], b[2], c[2]) - bedZ < tolerance) result[t] = OVERHANG.bed;
    else if (-normal[2] > limit + 1e-9) result[t] = OVERHANG.overhang;
  }
  return result;
}

/** Möller–Trumbore; returns the ray parameter or Infinity. */
function hit(o: V, d: V, a: V, b: V, c: V): number {
  const e1: V = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const e2: V = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const p: V = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
  const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2];
  if (Math.abs(det) < 1e-12) return Infinity;
  const inv = 1 / det;
  const s: V = [o[0] - a[0], o[1] - a[1], o[2] - a[2]];
  const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) * inv;
  if (u < -1e-9 || u > 1 + 1e-9) return Infinity;
  const q: V = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
  const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) * inv;
  if (v < -1e-9 || u + v > 1 + 1e-9) return Infinity;
  return (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) * inv;
}

/**
 * Wall thickness per triangle: distance from the triangle's centre straight into the
 * material to the opposite surface (Infinity if the ray leaves nowhere, e.g. an open mesh).
 * Brute force over all triangles, with a bounding-box test per triangle; fine for the
 * display meshes of typical printed parts (a few thousand triangles).
 */
export function wallThickness(body: BodyMesh): Float32Array {
  const count = triangleCount(body);
  const tris = Array.from({ length: count }, (_, t) => triangle(body, t));
  const boxes = tris.map(({ a, b, c }) => ({
    min: [Math.min(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1]), Math.min(a[2], b[2], c[2])] as V,
    max: [Math.max(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1]), Math.max(a[2], b[2], c[2])] as V,
  }));
  const result = new Float32Array(count).fill(Infinity);
  for (let t = 0; t < count; t++) {
    const { a, b, c, normal, area } = tris[t]!;
    if (area === 0) continue;
    const d: V = [-normal[0], -normal[1], -normal[2]];
    const o: V = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    let best = Infinity;
    for (let k = 0; k < count; k++) {
      if (k === t) continue;
      const other = tris[k]!;
      // Only surfaces where the ray leaves the material (their outward normal along the ray).
      if (other.normal[0] * d[0] + other.normal[1] * d[1] + other.normal[2] * d[2] <= 1e-6) continue;
      if (!rayMayHitBox(o, d, boxes[k]!, best)) continue;
      const s = hit(o, d, other.a, other.b, other.c);
      if (s > 1e-6 && s < best) best = s;
    }
    result[t] = best;
  }
  return result;
}

/** Slab test: can the ray reach the box before `limit`? */
function rayMayHitBox(o: V, d: V, box: { min: V; max: V }, limit: number): boolean {
  let near = 0;
  let far = limit;
  for (let i = 0; i < 3; i++) {
    const pad = 1e-6;
    if (Math.abs(d[i]!) < 1e-12) {
      if (o[i]! < box.min[i]! - pad || o[i]! > box.max[i]! + pad) return false;
      continue;
    }
    let t1 = (box.min[i]! - pad - o[i]!) / d[i]!;
    let t2 = (box.max[i]! + pad - o[i]!) / d[i]!;
    if (t1 > t2) [t1, t2] = [t2, t1];
    near = Math.max(near, t1);
    far = Math.min(far, t2);
    if (near > far) return false;
  }
  return true;
}

export const THICKNESS = { fine: 0, thin: 1, critical: 2 } as const;

/** 2 below the nozzle diameter (not printable as a wall), 1 below the minimum wall, else 0. */
export function thicknessClasses(thickness: Float32Array, minWall: number, nozzle: number): Uint8Array {
  return Uint8Array.from(thickness, (d) => (d < nozzle - 1e-6 ? THICKNESS.critical : d < minWall - 1e-6 ? THICKNESS.thin : THICKNESS.fine));
}

/** Total area per class. */
export function classAreas(body: BodyMesh, classes: Uint8Array, classCount: number): number[] {
  const areas = new Array<number>(classCount).fill(0);
  for (let t = 0; t < classes.length; t++) areas[classes[t]!]! += triangle(body, t).area;
  return areas;
}

/** Axis-aligned size of all bodies. */
export function extent(bodies: BodyMesh[]): V | null {
  const min: V = [Infinity, Infinity, Infinity];
  const max: V = [-Infinity, -Infinity, -Infinity];
  for (const body of bodies)
    for (let i = 0; i < body.positions.length; i += 3)
      for (let k = 0; k < 3; k++) {
        min[k] = Math.min(min[k]!, body.positions[i + k]!);
        max[k] = Math.max(max[k]!, body.positions[i + k]!);
      }
  return min[0] === Infinity ? null : [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
}
