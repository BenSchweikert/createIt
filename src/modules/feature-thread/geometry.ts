import type { CylinderData, P2, PlaneBasis, Region2D, Vec3 } from '@kernel/api';
import { threadDepth } from './sizes';
import type { ThreadParams } from './params';

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => scale(a, 1 / Math.hypot(...a));
const TAN30 = Math.tan(Math.PI / 6);
const COS30 = Math.cos(Math.PI / 6);

/**
 * The current face for a stored fingerprint: same side, parallel coaxial axis, nearest
 * radius. The span is converted to the stored origin and axis direction.
 */
export function findCylinder(stored: CylinderData, faces: (CylinderData | undefined)[]): CylinderData | null {
  const axis = unit(stored.axis);
  let best: CylinderData | null = null;
  for (const face of faces) {
    if (!face?.span || face.convex !== stored.convex) continue;
    const alignment = dot(unit(face.axis), axis);
    if (Math.abs(alignment) < 0.9999) continue;
    const d = add(face.origin, scale(stored.origin, -1));
    if (Math.hypot(...add(d, scale(axis, -dot(d, axis)))) > 0.01) continue;
    if (best && Math.abs(face.radius - stored.radius) >= Math.abs(best.radius - stored.radius)) continue;
    const shift = dot(d, axis);
    const ends = face.span.map((t) => shift + t * Math.sign(alignment));
    best = { ...stored, axis, radius: face.radius, span: [Math.min(...ends), Math.max(...ends)] };
  }
  return best;
}

/**
 * Start angles tried in turn. OpenCascade's boolean sometimes misses a helical groove that
 * starts on the seam of the cylinder (usually at 0°), so begin elsewhere and retry.
 */
export const THREAD_PHASES = [0.7, 2.3, 4.1, 5.5];

export interface ThreadTool {
  plane: PlaneBasis;
  region: Region2D;
  axis: { origin: Vec3; dir: Vec3 };
  pitch: number;
  turns: number;
  leftHanded: boolean;
}

/**
 * Groove of the basic ISO profile (60° flanks) as a coil: in a plane through the axis,
 * x = radius, y = along the thread. Widened by the clearance, run out one pitch past a
 * free start end, and never wider than 98 % of the pitch so the turns do not touch.
 */
export function threadTool(
  face: CylinderData,
  p: Pick<ThreadParams, 'flip' | 'fullLength' | 'length' | 'offset' | 'nominal' | 'pitch' | 'rotation' | 'clearance'>,
  /** Angle (rad) around the axis where the groove starts. */
  phase = 0,
): ThreadTool {
  if (!face.span) throw new Error('The extent of the round face is unknown');
  const P = p.pitch;
  const depth = threadDepth(P);
  const major = p.nominal / 2;
  const minor = major - depth;
  const c = p.clearance;
  const extra = 0.05 * P + 0.05;
  const maxWidth = 0.98 * P;
  const internal = !face.convex;
  // Deep end of the groove and where it leaves the material.
  const r0 = internal ? major + c : minor - c;
  const w0 = (internal ? P / 8 : P / 4) + (2 * c) / COS30;
  const r1 = internal ? Math.min(face.radius, minor) - extra : Math.max(face.radius, major) + extra;
  if (w0 >= maxWidth) throw new Error('The clearance is too large for this pitch');
  if (r1 <= 0.01) throw new Error('The bore is too small for this thread');
  if (internal ? face.radius >= major + c : face.radius <= minor - c) throw new Error('The face diameter does not fit this thread size');
  const reach = Math.abs(r1 - r0);
  const clipAt = (maxWidth - w0) / (2 * TAN30);
  const toward = internal ? -1 : 1;
  const pts: P2[] = [[r0, -w0 / 2]];
  if (clipAt < reach) pts.push([r0 + toward * clipAt, -maxWidth / 2], [r1, -maxWidth / 2], [r1, maxWidth / 2], [r0 + toward * clipAt, maxWidth / 2]);
  else {
    const w1 = w0 + 2 * reach * TAN30;
    pts.push([r1, -w1 / 2], [r1, w1 / 2]);
  }
  pts.push([r0, w0 / 2]);
  const width = Math.min(maxWidth, w0 + 2 * reach * TAN30);

  // Along the axis: start end, direction, length.
  const [t0, t1] = face.span;
  const s = p.flip ? -1 : 1;
  const faceLength = t1 - t0;
  const offset = p.fullLength ? 0 : Math.min(p.offset, faceLength);
  const length = p.fullLength ? faceLength : Math.min(p.length, faceLength - offset);
  if (!(length > width)) throw new Error('The thread is shorter than one turn');
  const start = (p.flip ? t1 : t0) + s * offset;
  // From a free end the groove runs out one pitch before it; otherwise it starts inside.
  const first = offset > 0 ? start + (s * width) / 2 : start - s * P;
  // Stop a little short of the far end: a groove end touching an end face upsets the boolean.
  const last = start + s * (length - width / 2 - 0.05 * P);
  const turns = Math.abs(last - first) / P;

  const axis = scale(unit(face.axis), s);
  const helper: Vec3 = Math.abs(axis[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const x0 = unit(cross(cross(axis, helper), axis));
  const y0 = cross(axis, x0);
  const xDir = add(scale(x0, Math.cos(phase)), scale(y0, Math.sin(phase)));
  const origin = add(face.origin, scale(unit(face.axis), first));
  const plane: PlaneBasis = { origin, xDir, yDir: axis, normal: cross(xDir, axis) };
  const outer = pts.map((from, i) => ({ kind: 'line' as const, from, to: pts[(i + 1) % pts.length]! }));
  let area = 0;
  for (let i = 0; i < pts.length; i++) area += pts[i]![0] * pts[(i + 1) % pts.length]![1] - pts[(i + 1) % pts.length]![0] * pts[i]![1];
  const region: Region2D = { outer, holes: [], area: Math.abs(area) / 2, sample: [(r0 + r1) / 2, 0] };
  return { plane, region, axis: { origin, dir: axis }, pitch: P, turns, leftHanded: p.rotation === 'left' };
}
