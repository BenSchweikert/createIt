import type { CylinderData, PlaneBasis, Vec3 } from '@kernel/api';

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const add = (...v: Vec3[]): Vec3 => v.reduce((s, a) => [s[0] + a[0], s[1] + a[1], s[2] + a[2]], [0, 0, 0] as Vec3);
const unit = (a: Vec3): Vec3 => scale(a, 1 / Math.hypot(...a));
const clean = (a: Vec3): Vec3 => a.map((v) => (Math.abs(v) < 1e-12 ? 0 : v)) as Vec3;

/**
 * Direction of 0° around a cylinder axis: up (+Z, away from the print bed) where possible,
 * +X for vertical axes. Angles turn right-handed around the axis.
 */
export function zeroDirection(axis: Vec3): Vec3 {
  const a = unit(axis);
  const reference: Vec3 = Math.abs(a[2]) > 0.999 ? [1, 0, 0] : [0, 0, 1];
  return unit(add(reference, scale(a, -dot(reference, a))));
}

/**
 * Work plane tangent to a cylindrical face (Inventor: Ebene › Tangential zu Fläche und …).
 * It touches the surface where the radial direction at `angle` (degrees) meets it, moved
 * `position` mm along the axis and `offset` mm away from the surface. The plane normal
 * points away from the axis, the sketch x axis runs along the cylinder axis, so a circle
 * at the sketch origin extruded "normal" makes a branch (e.g. a pipe tee).
 */
export function tangentPlane(cylinder: CylinderData, angle: number, position: number, offset: number): PlaneBasis {
  const axis = unit(cylinder.axis);
  const zero = zeroDirection(axis);
  const side = cross(axis, zero);
  const rad = (angle * Math.PI) / 180;
  const normal = unit(add(scale(zero, Math.cos(rad)), scale(side, Math.sin(rad))));
  const origin = add(cylinder.origin, scale(axis, position), scale(normal, cylinder.radius + offset));
  return { origin: clean(origin), xDir: clean(axis), yDir: clean(cross(normal, axis)), normal: clean(normal) };
}

/**
 * The face in `faces` that is the stored one now: same side (shaft or bore), axis parallel
 * and on the same line; among several (coaxial pipes) the closest radius. Lets the plane
 * follow a changed diameter.
 */
export function matchCylinder(stored: CylinderData, faces: (CylinderData | undefined)[]): CylinderData | null {
  const axis = unit(stored.axis);
  let best: CylinderData | null = null;
  for (const face of faces) {
    if (!face || face.convex !== stored.convex) continue;
    if (Math.abs(dot(unit(face.axis), axis)) < 0.9999) continue;
    const d = add(stored.origin, scale(face.origin, -1));
    const off = add(d, scale(axis, -dot(d, axis)));
    if (Math.hypot(...off) > 0.01) continue;
    if (!best || Math.abs(face.radius - stored.radius) < Math.abs(best.radius - stored.radius)) best = face;
  }
  // Keep the stored axis position and direction (stable sketch origin), take the current radius.
  return best ? { ...stored, radius: best.radius } : null;
}
