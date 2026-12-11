/**
 * Pure camera math for the orthographic view, independent of rendering.
 *
 * World axes follow Inventor's default part template: Y up, front view looks
 * along -Z (camera on +Z), right view from +X, top view from +Y.
 */
import { Matrix4, Quaternion, Vector3 } from 'three';

export interface ViewState {
  target: Vector3;
  /** Unit vector from the target towards the camera. */
  dir: Vector3;
  /** Unit vector, perpendicular to `dir`, pointing up on screen. */
  up: Vector3;
  /** 1 = the view shows BASE_HALF_HEIGHT mm above and below the target. */
  zoom: number;
}

export const BASE_HALF_HEIGHT = 60;
export const MIN_ZOOM = 0.005;
export const MAX_ZOOM = 2000;
const WORLD_UP = new Vector3(0, 1, 0);

export function cloneView(v: ViewState): ViewState {
  return { target: v.target.clone(), dir: v.dir.clone(), up: v.up.clone(), zoom: v.zoom };
}

export function rightOf(v: ViewState): Vector3 {
  return new Vector3().crossVectors(v.up, v.dir).normalize();
}

export function halfHeight(v: ViewState): number {
  return BASE_HALF_HEIGHT / v.zoom;
}

/** Screen-up vector for a standard view direction, as the ViewCube uses it. */
export function standardUp(dir: Vector3): Vector3 {
  const d = dir.clone().normalize();
  const dot = d.dot(WORLD_UP);
  if (Math.abs(dot) > 0.999) {
    // Top view: front (+Z) at the bottom of the screen; bottom view mirrored.
    return dot > 0 ? new Vector3(0, 0, -1) : new Vector3(0, 0, 1);
  }
  return WORLD_UP.clone().sub(d.multiplyScalar(dot)).normalize();
}

export function viewFrom(direction: Vector3, current: ViewState): ViewState {
  const dir = direction.clone().normalize();
  return { target: current.target.clone(), dir, up: standardUp(dir), zoom: current.zoom };
}

export const HOME_DIRECTION = new Vector3(1, 1, 1).normalize();

export function homeView(): ViewState {
  return { target: new Vector3(), dir: HOME_DIRECTION.clone(), up: standardUp(HOME_DIRECTION), zoom: 1 };
}

/** Free orbit around the target: horizontal drag turns about world Y, vertical about screen right. */
export function orbit(v: ViewState, dxPx: number, dyPx: number, radiansPerPx = 0.008): ViewState {
  const yaw = new Quaternion().setFromAxisAngle(WORLD_UP, -dxPx * radiansPerPx);
  const dir = v.dir.clone().applyQuaternion(yaw);
  const up = v.up.clone().applyQuaternion(yaw);
  const right = new Vector3().crossVectors(up, dir).normalize();
  const pitch = new Quaternion().setFromAxisAngle(right, -dyPx * radiansPerPx);
  dir.applyQuaternion(pitch).normalize();
  up.applyQuaternion(pitch);
  // Re-orthogonalize against drift.
  up.sub(dir.clone().multiplyScalar(up.dot(dir))).normalize();
  return { target: v.target.clone(), dir, up, zoom: v.zoom };
}

/** Moves the view so the scene follows the cursor. */
export function pan(v: ViewState, dxPx: number, dyPx: number, viewportHeightPx: number): ViewState {
  const worldPerPx = (2 * halfHeight(v)) / viewportHeightPx;
  const target = v.target
    .clone()
    .addScaledVector(rightOf(v), -dxPx * worldPerPx)
    .addScaledVector(v.up, dyPx * worldPerPx);
  return { ...cloneView(v), target };
}

/**
 * Zooms by `factor` (>1 = closer) keeping the point under the cursor fixed.
 * `ndcX`/`ndcY` are the cursor position in -1..1, `aspect` = width / height.
 */
export function zoomAt(v: ViewState, factor: number, ndcX: number, ndcY: number, aspect: number): ViewState {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * factor));
  const h1 = halfHeight(v);
  const h2 = BASE_HALF_HEIGHT / zoom;
  const target = v.target
    .clone()
    .addScaledVector(rightOf(v), ndcX * aspect * (h1 - h2))
    .addScaledVector(v.up, ndcY * (h1 - h2));
  return { ...cloneView(v), target, zoom };
}

/** Frames a bounding sphere so it fills the view with a small margin. */
export function fitSphere(v: ViewState, center: Vector3, radius: number, aspect: number): ViewState {
  const needed = (Math.max(radius, 1) * 1.15) / Math.min(1, aspect);
  return { ...cloneView(v), target: center.clone(), zoom: BASE_HALF_HEIGHT / needed };
}

function orientationOf(v: ViewState): Quaternion {
  const m = new Matrix4().makeBasis(rightOf(v), v.up, v.dir);
  return new Quaternion().setFromRotationMatrix(m);
}

/** Smooth transition for view changes (ViewCube clicks, home view). */
export function interpolate(a: ViewState, b: ViewState, t: number): ViewState {
  const q = orientationOf(a).slerp(orientationOf(b), t);
  return {
    target: a.target.clone().lerp(b.target, t),
    dir: new Vector3(0, 0, 1).applyQuaternion(q).normalize(),
    up: new Vector3(0, 1, 0).applyQuaternion(q).normalize(),
    zoom: a.zoom * Math.pow(b.zoom / a.zoom, t),
  };
}

export function sameView(a: ViewState, b: ViewState, eps = 1e-6): boolean {
  return (
    a.target.distanceTo(b.target) < eps &&
    a.dir.distanceTo(b.dir) < eps &&
    a.up.distanceTo(b.up) < eps &&
    Math.abs(a.zoom - b.zoom) < eps
  );
}

export function toPlain(v: ViewState) {
  return { target: v.target.toArray(), dir: v.dir.toArray(), up: v.up.toArray(), zoom: v.zoom };
}
