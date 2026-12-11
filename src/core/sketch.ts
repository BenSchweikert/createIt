/**
 * Sketch data model, shared by the sketch module (editing), the extrusion
 * feature (UI and worker) and the kernel (profiles). Lengths in mm.
 */
import type { Vec3 } from './geometry';

export type SketchPlaneId = 'xy' | 'xz' | 'yz';
export type P2 = [number, number];

export interface PlaneBasis {
  origin: Vec3;
  xDir: Vec3;
  yDir: Vec3;
  /** xDir × yDir; extrusion "normal" direction. */
  normal: Vec3;
}

/**
 * Origin planes with the sketch axes Inventor uses when you look at them with
 * the ViewCube: XY from the front, XZ from the top (front edge down), YZ from the right.
 */
export const SKETCH_PLANES: Record<SketchPlaneId, PlaneBasis> = {
  xy: { origin: [0, 0, 0], xDir: [1, 0, 0], yDir: [0, 1, 0], normal: [0, 0, 1] },
  xz: { origin: [0, 0, 0], xDir: [1, 0, 0], yDir: [0, 0, -1], normal: [0, 1, 0] },
  yz: { origin: [0, 0, 0], xDir: [0, 0, -1], yDir: [0, 1, 0], normal: [1, 0, 0] },
};

const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit3 = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * Sketch axes for a plane with the given normal, matching the screen axes of
 * the corresponding ViewCube view (as Inventor orients a sketch on a face).
 * The origin is the point of the plane closest to the model origin.
 */
export function basisFromNormal(pointOnPlane: Vec3, normal: Vec3): PlaneBasis {
  const n = unit3(normal);
  const yWorld: Vec3 = [0, 1, 0];
  const along = dot3(n, yWorld);
  const up: Vec3 =
    Math.abs(along) > 0.999 ? (along > 0 ? [0, 0, -1] : [0, 0, 1]) : unit3([-n[0] * along, 1 - n[1] * along, -n[2] * along]);
  const xDir = unit3(cross3(up, n));
  const yDir = cross3(n, xDir);
  const d = dot3(pointOnPlane, n);
  const clean = (v: Vec3): Vec3 => [v[0] || 0, v[1] || 0, v[2] || 0]; // no -0
  return { origin: clean([n[0] * d, n[1] * d, n[2] * d]), xDir: clean(xDir), yDir: clean(yDir), normal: clean(n) };
}

/** The plane of a sketch, for origin planes and faces alike. */
export function planeOf(sketch: { plane: SketchPlane }): PlaneBasis {
  return typeof sketch.plane === 'string' ? SKETCH_PLANES[sketch.plane] : sketch.plane;
}

/** The plane of a sketch, following its work plane when it has one (and that still exists). */
export function resolveSketchPlane(sketch: { plane: SketchPlane; planeRef?: string }, workPlane: (featureId: string) => PlaneBasis | null): PlaneBasis {
  return (sketch.planeRef ? workPlane(sketch.planeRef) : null) ?? planeOf(sketch);
}

export function toWorld(plane: PlaneBasis, [u, v]: P2): Vec3 {
  const { origin: o, xDir: x, yDir: y } = plane;
  return [o[0] + u * x[0] + v * y[0], o[1] + u * x[1] + v * y[1], o[2] + u * x[2] + v * y[2]];
}

export function toPlane(plane: PlaneBasis, p: Vec3): P2 {
  const d: Vec3 = [p[0] - plane.origin[0], p[1] - plane.origin[1], p[2] - plane.origin[2]];
  const dot = (a: Vec3) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
  return [dot(plane.xDir), dot(plane.yDir)];
}

/** Intersection of a ray with a plane, in plane coordinates; null if parallel. */
export function rayToPlane(plane: PlaneBasis, origin: Vec3, dir: Vec3): P2 | null {
  const n = plane.normal;
  const denom = n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2];
  if (Math.abs(denom) < 1e-9) return null;
  const t =
    (n[0] * (plane.origin[0] - origin[0]) + n[1] * (plane.origin[1] - origin[1]) + n[2] * (plane.origin[2] - origin[2])) / denom;
  return toPlane(plane, [origin[0] + t * dir[0], origin[1] + t * dir[1], origin[2] + t * dir[2]]);
}

/** Id of the projected, fixed origin point every sketch contains (Inventor projects it automatically). */
export const SKETCH_ORIGIN = 'o';

export interface SketchPoint {
  id: string;
  x: number;
  y: number;
  fixed?: boolean;
}

export type SketchEntity =
  | { id: string; kind: 'line'; p1: string; p2: string; construction?: boolean }
  | { id: string; kind: 'circle'; center: string; radius: number; construction?: boolean }
  /** Counter-clockwise from `start` to `end` around `center`. */
  | { id: string; kind: 'arc'; center: string; start: string; end: string; radius: number; construction?: boolean };

export type SketchConstraint =
  | { id: string; kind: 'horizontal' | 'vertical'; line: string }
  | { id: string; kind: 'parallel' | 'perpendicular'; a: string; b: string }
  /** Equal length (lines) or equal radius (circles/arcs). */
  | { id: string; kind: 'equal'; a: string; b: string }
  | { id: string; kind: 'coincident'; a: string; b: string }
  | { id: string; kind: 'pointOnCurve'; point: string; curve: string }
  | { id: string; kind: 'fix'; point: string }
  /** Tangent curves; collinear lines; concentric circles/arcs. */
  | { id: string; kind: 'tangent' | 'collinear' | 'concentric'; a: string; b: string }
  /** Points `a` and `b` mirror each other across `line`. */
  | { id: string; kind: 'symmetric'; a: string; b: string; line: string };

export type SketchDimension =
  /** Aligned distance between two points (also a line's length). */
  | { id: string; kind: 'distance' | 'horizontal' | 'vertical'; a: string; b: string; value: number; driven?: boolean; offset: P2; expr?: string }
  | { id: string; kind: 'diameter' | 'radius'; curve: string; value: number; driven?: boolean; offset: P2; expr?: string };

/** An origin plane, or an explicit plane (a sketch on a planar body face). */
export type SketchPlane = SketchPlaneId | PlaneBasis;

export interface SketchData {
  plane: SketchPlane;
  /** Work plane feature the sketch lies on; `plane` is then only its last known position. */
  planeRef?: string;
  points: SketchPoint[];
  entities: SketchEntity[];
  constraints: SketchConstraint[];
  dimensions: SketchDimension[];
}

export function emptySketch(plane: SketchPlane): SketchData {
  return { plane, points: [{ id: SKETCH_ORIGIN, x: 0, y: 0, fixed: true }], entities: [], constraints: [], dimensions: [] };
}
