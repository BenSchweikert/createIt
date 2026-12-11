import type { ExtrudeDirection, GeometryKernel, Outline2D, P2, PlaneBasis, Solid, Vec3 } from '@kernel/api';

export interface WrapCylinder {
  origin: Vec3;
  axis: Vec3;
  radius: number;
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => mul(a, 1 / Math.hypot(...a));

function center(glyph: Outline2D[]): P2 {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const o of glyph) {
    xs.push(o.start[0]);
    ys.push(o.start[1]);
    for (const s of o.segments) xs.push(s.to[0]), ys.push(s.to[1]);
  }
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

function shift(glyph: Outline2D[], by: P2): Outline2D[] {
  const m = (p: P2): P2 => [p[0] - by[0], p[1] - by[1]];
  return glyph.map((o) => ({
    start: m(o.start),
    segments: o.segments.map((s) =>
      s.kind === 'line' ? { ...s, to: m(s.to) } : s.kind === 'quad' ? { ...s, c: m(s.c), to: m(s.to) } : { ...s, c1: m(s.c1), c2: m(s.c2), to: m(s.to) },
    ),
  }));
}

/**
 * Text wrapped onto a cylinder: each glyph is moved back to the line on the sketch plane nearest
 * the axis, projected radially there and turned around the axis by its arc length, so the text
 * keeps its length along the circumference. The result is the glyphs' shell between
 * `radius − depth` and `radius + depth`; joined or cut, the material side decides which half counts.
 * The sketch plane must be parallel to the axis (e.g. a tangent work plane).
 */
export function wrapTool(kernel: GeometryKernel, plane: PlaneBasis, glyphs: Outline2D[][], cylinder: WrapCylinder, depth: number): Solid {
  const d = unit(cylinder.axis);
  const n = unit(plane.normal);
  if (Math.abs(dot(n, d)) > 1e-3) throw new Error('For wrapping, the sketch plane must be parallel to the cylinder axis');
  const a = cylinder.origin;
  const offset = dot(sub(a, plane.origin), n);
  const foot = sub(a, mul(n, offset)); // point of the plane nearest the axis
  const h = Math.abs(offset);
  if (h < 1e-6) throw new Error('For wrapping, the sketch plane must not contain the cylinder axis');
  const radial = unit(sub(foot, a));
  const u = cross(d, radial); // direction of increasing angle on the plane
  const u2: P2 = [dot(u, plane.xDir), dot(u, plane.yDir)];
  const rel = sub(foot, plane.origin);
  const foot2: P2 = [dot(rel, plane.xDir), dot(rel, plane.yDir)];

  // Prisms start outside the shell and end at the axis.
  const outer = cylinder.radius + depth + 1;
  const start: PlaneBasis = { ...plane, origin: add(plane.origin, mul(radial, outer - h)) };
  const towardsAxis: ExtrudeDirection = dot(n, radial) > 0 ? 'reversed' : 'normal';

  // The shell only needs to cover the text along the axis.
  let low = Infinity;
  let high = -Infinity;
  for (const glyph of glyphs) {
    for (const o of glyph) {
      for (const p of [o.start, ...o.segments.map((s) => s.to)]) {
        const t = dot(sub(add(plane.origin, add(mul(plane.xDir, p[0]), mul(plane.yDir, p[1]))), a), d);
        low = Math.min(low, t);
        high = Math.max(high, t);
      }
    }
  }
  const base = add(a, mul(d, low - 1));
  const length = high - low + 2;
  let shell = kernel.cylinder(cylinder.radius + depth, length, base, d);
  if (cylinder.radius - depth > 1e-3) shell = kernel.cut(shell, kernel.cylinder(cylinder.radius - depth, length, base, d));

  // Each glyph is cut to the shell on its own: the prisms overlap near the axis, their shells do not.
  const pieces = glyphs.map((glyph) => {
    const c = center(glyph);
    const s = (c[0] - foot2[0]) * u2[0] + (c[1] - foot2[1]) * u2[1];
    const prism = kernel.extrudeOutlines(start, shift(glyph, [s * u2[0], s * u2[1]]), outer, towardsAxis);
    return kernel.intersect(kernel.rotate(prism, ((s / cylinder.radius) * 180) / Math.PI, a, d), shell);
  });
  // Balanced fusing keeps the operands small.
  let level: Solid[] = pieces;
  while (level.length > 1) {
    const next: Solid[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(i + 1 < level.length ? kernel.fuse(level[i]!, level[i + 1]!) : level[i]!);
    level = next;
  }
  if (!level[0]) throw new Error('The text has no visible characters');
  return level[0];
}
