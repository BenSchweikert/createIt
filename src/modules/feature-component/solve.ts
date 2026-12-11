/**
 * Assembly constraint solver (pure): finds placements of the free components so that all
 * constraints hold, moving them as little as possible. A sequential pass first turns and shifts
 * components roughly into place (a least-squares solver cannot leave a face pointing exactly the
 * wrong way), then Levenberg–Marquardt over six degrees of freedom per component fixes all
 * constraints together.
 */
import type { ConstraintParams, ConstraintSide, GeometryRef } from './params';
import {
  add,
  applyDirection,
  applyPoint,
  axisAngle,
  cross,
  dot,
  eulerFromMatrix,
  expRotation,
  length,
  matmul,
  mul,
  normalize,
  rotationMatrix,
  scale,
  sub,
  type M3,
  type Placement,
  type V3,
} from './transform';

export interface SolverComponent {
  id: string;
  placement: Placement;
  grounded: boolean;
}

export interface SolveResult {
  placements: Map<string, Placement>;
  /** Largest remaining constraint error (mm or unit vector length). */
  error: number;
  /** All constraints hold within 1e-4. */
  ok: boolean;
}

/** World placement as a matrix and a translation (rotation about the origin, then shift). */
interface Pose {
  r: M3;
  t: V3;
}

const toPose = (p: Placement): Pose => ({ r: rotationMatrix(p.rotation), t: p.position });
const toPlacement = (p: Pose): Placement => ({ position: p.t.map((v) => Math.round(v * 1e9) / 1e9 || 0) as V3, rotation: eulerFromMatrix(p.r) });

/** World geometry of a constraint side under the given poses. */
function world(side: ConstraintSide, poses: Map<string, Pose>): { point: V3; dir: V3; type: GeometryRef['type'] } {
  const g = side.geometry;
  const local = g.type === 'plane' ? g.normal : g.dir;
  const pose = side.component ? poses.get(side.component) : undefined;
  if (!pose) return { point: g.point, dir: normalize(local), type: g.type };
  return { point: add(mul(pose.r, g.point), pose.t), dir: normalize(mul(pose.r, local)), type: g.type };
}

/** Residuals of one constraint (all zero when it holds). */
function residuals(c: ConstraintParams, poses: Map<string, Pose>): number[] {
  const a = world(c.a, poses);
  const b = world(c.b, poses);
  if (c.kind === 'angle') return [dot(a.dir, b.dir) - Math.cos((c.angle * Math.PI) / 180)];
  if (a.type === 'axis' && b.type === 'axis') {
    const w = sub(b.point, a.point);
    return [...cross(a.dir, b.dir), ...sub(w, scale(a.dir, dot(w, a.dir)))];
  }
  const dirs = c.kind === 'mate' ? add(a.dir, b.dir) : sub(a.dir, b.dir);
  return [...dirs, dot(sub(b.point, a.point), a.dir) - c.offset];
}

/** Why a constraint cannot be used, or null. */
export function constraintProblem(c: ConstraintParams): 'same-component' | 'mixed-geometry' | 'angle-needs-planes' | null {
  if (c.a.component === c.b.component) return 'same-component';
  if (c.kind === 'angle') return c.a.geometry.type === 'plane' && c.b.geometry.type === 'plane' ? null : 'angle-needs-planes';
  if (c.a.geometry.type !== c.b.geometry.type) return 'mixed-geometry';
  if (c.kind === 'flush' && c.a.geometry.type === 'axis') return 'mixed-geometry';
  return null;
}

/** Turns `pose` by `rot` about the world point `pivot`. */
function turn(pose: Pose, rot: M3, pivot: V3): Pose {
  return { r: matmul(rot, pose.r), t: add(mul(rot, sub(pose.t, pivot)), pivot) };
}

/** Rotation taking unit vector `from` onto `to` (the shortest one). */
function rotationBetween(from: V3, to: V3): M3 {
  const axis = cross(from, to);
  const c = Math.max(-1, Math.min(1, dot(from, to)));
  if (length(axis) < 1e-12) {
    if (c > 0) return expRotation([0, 0, 0]);
    // Opposite: any axis across `from`.
    const helper: V3 = Math.abs(from[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    return axisAngle(normalize(cross(from, helper)), Math.PI);
  }
  return axisAngle(axis, Math.acos(c));
}

/** Rough placement: satisfies each constraint on its own, in order, moving the free side. */
function sequential(constraints: ConstraintParams[], poses: Map<string, Pose>, free: Set<string>) {
  for (const c of constraints) {
    const moveB = c.b.component !== null && free.has(c.b.component);
    const moveA = !moveB && c.a.component !== null && free.has(c.a.component);
    if (!moveA && !moveB) continue;
    const id = (moveB ? c.b.component : c.a.component)!;
    const fixed = world(moveB ? c.a : c.b, poses);
    const moving = world(moveB ? c.b : c.a, poses);
    let pose = poses.get(id)!;
    // Direction.
    let target: V3;
    if (c.kind === 'angle') {
      const current = Math.acos(Math.max(-1, Math.min(1, dot(fixed.dir, moving.dir))));
      let axis = cross(fixed.dir, moving.dir);
      if (length(axis) < 1e-9) axis = cross(fixed.dir, Math.abs(fixed.dir[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
      const rot = axisAngle(normalize(axis), (c.angle * Math.PI) / 180 - current);
      poses.set(id, turn(pose, rot, moving.point));
      continue;
    }
    if (moving.type === 'axis') target = dot(fixed.dir, moving.dir) >= 0 ? fixed.dir : scale(fixed.dir, -1);
    else target = c.kind === 'mate' ? scale(fixed.dir, -1) : fixed.dir;
    pose = turn(pose, rotationBetween(moving.dir, target), moving.point);
    poses.set(id, pose);
    // Position.
    const now = world(moveB ? c.b : c.a, poses);
    let shift: V3;
    if (now.type === 'axis') {
      const w = sub(fixed.point, now.point);
      shift = sub(w, scale(fixed.dir, dot(w, fixed.dir)));
    } else {
      // Plane b at `offset` along a's normal from plane a.
      const a = moveB ? fixed : now;
      const b = moveB ? now : fixed;
      const error = dot(sub(b.point, a.point), a.dir) - c.offset;
      shift = scale(a.dir, moveB ? -error : error);
    }
    poses.set(id, { r: pose.r, t: add(pose.t, shift) });
  }
}

/** Solves (J^T J + λ D) δ = −J^T r by Gaussian elimination. */
function step(j: number[][], r: number[], lambda: number): number[] {
  const n = j[0]?.length ?? 0;
  const a = Array.from({ length: n }, () => new Array<number>(n + 1).fill(0));
  for (let p = 0; p < n; p++) {
    for (let q = 0; q < n; q++) {
      let sum = 0;
      for (let k = 0; k < r.length; k++) sum += j[k]![p]! * j[k]![q]!;
      a[p]![q] = sum;
    }
    let g = 0;
    for (let k = 0; k < r.length; k++) g += j[k]![p]! * r[k]!;
    a[p]![n] = -g;
    a[p]![p]! += lambda * (a[p]![p]! + 1e-9) + 1e-12;
  }
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) if (Math.abs(a[row]![col]!) > Math.abs(a[pivot]![col]!)) pivot = row;
    [a[col], a[pivot]] = [a[pivot]!, a[col]!];
    const d = a[col]![col]!;
    if (Math.abs(d) < 1e-18) continue;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const f = a[row]![col]! / d;
      if (f === 0) continue;
      for (let k = col; k <= n; k++) a[row]![k]! -= f * a[col]![k]!;
    }
  }
  return a.map((row, i) => (Math.abs(row[i]!) < 1e-18 ? 0 : row[n]! / row[i]!));
}

export function solve(components: SolverComponent[], constraints: ConstraintParams[]): SolveResult {
  const usable = constraints.filter((c) => constraintProblem(c) === null);
  const poses = new Map(components.map((c) => [c.id, toPose(c.placement)]));
  // Free: not grounded and taking part in a constraint.
  const involved = new Set(usable.flatMap((c) => [c.a.component, c.b.component]).filter((id): id is string => id !== null));
  const free = new Set(components.filter((c) => !c.grounded && involved.has(c.id)).map((c) => c.id));
  const ids = [...free];

  const all = () => usable.flatMap((c) => residuals(c, poses));
  const cost = (r: number[]) => r.reduce((s, v) => s + v * v, 0);
  let r = all();
  if (ids.length > 0 && cost(r) > 1e-20) {
    // A rough pass only where it helps (it can also undo a good placement of an earlier pass).
    const before = new Map(poses);
    sequential(usable, poses, free);
    sequential(usable, poses, free);
    const after = all();
    if (cost(after) <= cost(r)) r = after;
    else for (const [k, v] of before) poses.set(k, v);

    // Levenberg–Marquardt; each component turns about the centre of its constrained geometry.
    const pivots = new Map(
      ids.map((id) => {
        const points = usable.flatMap((c) => [c.a, c.b]).filter((s) => s.component === id).map((s) => s.geometry.point);
        const local = points.reduce((s, p) => add(s, p), [0, 0, 0] as V3).map((v) => v / Math.max(1, points.length)) as V3;
        return [id, local];
      }),
    );
    let lambda = 1e-3;
    for (let iteration = 0; iteration < 200 && cost(r) > 1e-20; iteration++) {
      const base = new Map(poses);
      const apply = (x: number[]) => {
        ids.forEach((id, i) => {
          const pose = base.get(id)!;
          const pivot = add(mul(pose.r, pivots.get(id)!), pose.t);
          const turned = turn(pose, expRotation([x[i * 6 + 3]!, x[i * 6 + 4]!, x[i * 6 + 5]!]), pivot);
          poses.set(id, { r: turned.r, t: add(turned.t, [x[i * 6]!, x[i * 6 + 1]!, x[i * 6 + 2]!]) });
        });
      };
      const n = ids.length * 6;
      const h = 1e-7;
      const jacobian: number[][] = r.map(() => new Array<number>(n).fill(0));
      for (let k = 0; k < n; k++) {
        const x = new Array<number>(n).fill(0);
        x[k] = h;
        apply(x);
        const rk = all();
        for (let m = 0; m < r.length; m++) jacobian[m]![k] = (rk[m]! - r[m]!) / h;
      }
      let improved = false;
      for (let attempt = 0; attempt < 12; attempt++) {
        const delta = step(jacobian, r, lambda);
        apply(delta);
        const trial = all();
        if (cost(trial) < cost(r)) {
          r = trial;
          lambda = Math.max(1e-12, lambda / 3);
          improved = true;
          break;
        }
        lambda *= 4;
      }
      if (!improved) {
        for (const [k, v] of base) poses.set(k, v);
        break;
      }
    }
  }
  const error = r.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const placements = new Map(components.map((c) => [c.id, free.has(c.id) ? toPlacement(poses.get(c.id)!) : c.placement]));
  return { placements, error, ok: error < 1e-4 && usable.length === constraints.length };
}

/** A picked face in world coordinates to a constraint side in the component's own coordinates. */
export function sideFromWorld(component: { id: string; placement: Placement } | null, geometry: GeometryRef): ConstraintSide {
  if (!component) return { component: null, geometry };
  const p = component.placement;
  const r = rotationMatrix(p.rotation);
  const back = (v: V3) => mul([[r[0][0], r[1][0], r[2][0]], [r[0][1], r[1][1], r[2][1]], [r[0][2], r[1][2], r[2][2]]], v);
  const point = back(sub(geometry.point, p.position));
  return {
    component: component.id,
    geometry: geometry.type === 'plane' ? { type: 'plane', point, normal: back(geometry.normal) } : { type: 'axis', point, dir: back(geometry.dir) },
  };
}

export { applyDirection, applyPoint };
