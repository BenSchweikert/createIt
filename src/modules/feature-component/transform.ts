/**
 * Placement of a component: rotation about the world axes X, then Y, then Z (degrees), then a
 * translation. Pure maths shared by the worker (building) and the dialogs (constraints).
 */
export type V3 = [number, number, number];
export type M3 = [V3, V3, V3];

export interface Placement {
  position: V3;
  /** Degrees about X, Y, Z, applied in this order. */
  rotation: V3;
}

const DEG = Math.PI / 180;

export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: V3): V3 => scale(a, 1 / (length(a) || 1));

export const mul = (m: M3, v: V3): V3 => [dot(m[0], v), dot(m[1], v), dot(m[2], v)];
export const transpose = (m: M3): M3 => [
  [m[0][0], m[1][0], m[2][0]],
  [m[0][1], m[1][1], m[2][1]],
  [m[0][2], m[1][2], m[2][2]],
];
export function matmul(a: M3, b: M3): M3 {
  const bt = transpose(b);
  return [0, 1, 2].map((i) => [0, 1, 2].map((j) => dot(a[i]!, bt[j]!))) as M3;
}

/** Rotation by `angle` (radians) about the unit vector `axis` (Rodrigues). */
export function axisAngle(axis: V3, angle: number): M3 {
  const [x, y, z] = normalize(axis);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;
  return [
    [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
    [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
    [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
  ];
}

/** Rotation vector (axis × angle in radians) to a matrix. */
export function expRotation(w: V3): M3 {
  const angle = length(w);
  return angle < 1e-15 ? [[1, 0, 0], [0, 1, 0], [0, 0, 1]] : axisAngle(w, angle);
}

export function rotationMatrix(rotation: V3): M3 {
  const [x, y, z] = rotation.map((r) => r * DEG) as V3;
  return matmul(axisAngle([0, 0, 1], z), matmul(axisAngle([0, 1, 0], y), axisAngle([1, 0, 0], x)));
}

/** Inverse of `rotationMatrix` (angles in degrees, rounded to 1e-9). */
export function eulerFromMatrix(m: M3): V3 {
  const r = (v: number) => Math.round((v / DEG) * 1e9) / 1e9 || 0;
  const sy = -m[2][0];
  if (Math.abs(sy) > 1 - 1e-12) {
    // Gimbal lock: rotation about Y is ±90°, X and Z turn about the same axis.
    return [0, r(Math.sign(sy) * 90 * DEG), r(Math.atan2(-m[0][1], m[1][1]))];
  }
  return [r(Math.atan2(m[2][1], m[2][2])), r(Math.asin(Math.max(-1, Math.min(1, sy)))), r(Math.atan2(m[1][0], m[0][0]))];
}

export const applyPoint = (p: Placement, v: V3): V3 => add(mul(rotationMatrix(p.rotation), v), p.position);
export const applyDirection = (p: Placement, v: V3): V3 => mul(rotationMatrix(p.rotation), v);
export const inversePoint = (p: Placement, v: V3): V3 => mul(transpose(rotationMatrix(p.rotation)), sub(v, p.position));
export const inverseDirection = (p: Placement, v: V3): V3 => mul(transpose(rotationMatrix(p.rotation)), v);
