/** 2D helpers for sketch editing: hit testing, measuring, arcs through three points. */
import type { P2, SketchData, SketchDimension, SketchEntity, SketchPoint } from '@core/api';

export type Hit = { kind: 'point' | 'entity' | 'dimension'; id: string };

export const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const mid = (a: P2, b: P2): P2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const TAU = Math.PI * 2;

export function pointMap(data: SketchData): Map<string, SketchPoint> {
  return new Map(data.points.map((p) => [p.id, p]));
}

export function pos(data: SketchData, id: string): P2 {
  const p = data.points.find((q) => q.id === id);
  if (!p) throw new Error(`Unknown sketch point ${id}`);
  return [p.x, p.y];
}

export function distToSegment(p: P2, a: P2, b: P2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return dist(p, [a[0] + t * dx, a[1] + t * dy]);
}

/** Start and end angle (ccw, end > start) of an arc entity. */
export function arcAngles(data: SketchData, e: Extract<SketchEntity, { kind: 'arc' }>): { c: P2; a0: number; a1: number } {
  const c = pos(data, e.center);
  const s = pos(data, e.start);
  const t = pos(data, e.end);
  const a0 = Math.atan2(s[1] - c[1], s[0] - c[0]);
  let a1 = Math.atan2(t[1] - c[1], t[0] - c[0]);
  while (a1 <= a0) a1 += TAU;
  return { c, a0, a1 };
}

function angleWithin(angle: number, a0: number, a1: number): boolean {
  let a = angle;
  while (a < a0) a += TAU;
  while (a >= a0 + TAU) a -= TAU;
  return a <= a1;
}

export function distToEntity(data: SketchData, e: SketchEntity, p: P2): number {
  if (e.kind === 'line') return distToSegment(p, pos(data, e.p1), pos(data, e.p2));
  if (e.kind === 'circle') return Math.abs(dist(p, pos(data, e.center)) - e.radius);
  const { c, a0, a1 } = arcAngles(data, e);
  if (angleWithin(Math.atan2(p[1] - c[1], p[0] - c[0]), a0, a1)) return Math.abs(dist(p, c) - e.radius);
  return Math.min(dist(p, pos(data, e.start)), dist(p, pos(data, e.end)));
}

/** Where a dimension's value is anchored (the label sits at anchor + offset). */
export function dimensionAnchor(data: SketchData, d: SketchDimension): P2 {
  if ('curve' in d) {
    const e = data.entities.find((x) => x.id === d.curve);
    return e && e.kind !== 'line' ? pos(data, e.center) : [0, 0];
  }
  return mid(pos(data, d.a), pos(data, d.b));
}

/** Current geometric value of a dimension (mm). */
export function measure(data: SketchData, d: SketchDimension): number {
  if ('curve' in d) {
    const e = data.entities.find((x) => x.id === d.curve);
    const r = e && e.kind !== 'line' ? e.radius : 0;
    return d.kind === 'diameter' ? 2 * r : r;
  }
  const a = pos(data, d.a);
  const b = pos(data, d.b);
  if (d.kind === 'horizontal') return b[0] - a[0];
  if (d.kind === 'vertical') return b[1] - a[1];
  return dist(a, b);
}

/**
 * Nearest point, curve or dimension label within `tolerance` (mm). Points win
 * over curves, as in Inventor, so ends can be picked where lines meet.
 */
export function hitTest(data: SketchData, p: P2, tolerance: number, accept: (hit: Hit) => boolean = () => true): Hit | null {
  let best: { hit: Hit; d: number } | null = null;
  const consider = (hit: Hit, d: number, bias = 0) => {
    if (d - bias > tolerance || !accept(hit)) return;
    if (!best || d - bias < best.d) best = { hit, d: d - bias };
  };
  for (const point of data.points) consider({ kind: 'point', id: point.id }, dist(p, [point.x, point.y]), tolerance * 0.5);
  for (const e of data.entities) consider({ kind: 'entity', id: e.id }, distToEntity(data, e, p));
  for (const d of data.dimensions) {
    const anchor = dimensionAnchor(data, d);
    consider({ kind: 'dimension', id: d.id }, dist(p, [anchor[0] + d.offset[0], anchor[1] + d.offset[1]]), tolerance * 0.25);
  }
  return (best as { hit: Hit } | null)?.hit ?? null;
}

/** Circle through three points; null if they are (nearly) collinear. */
export function circleThrough(a: P2, b: P2, c: P2): { center: P2; radius: number } | null {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  const scale = Math.max(dist(a, b), dist(b, c), dist(a, c)) ** 2;
  if (Math.abs(d) < 1e-9 * scale) return null;
  const sq = (p: P2) => p[0] * p[0] + p[1] * p[1];
  const center: P2 = [
    (sq(a) * (b[1] - c[1]) + sq(b) * (c[1] - a[1]) + sq(c) * (a[1] - b[1])) / d,
    (sq(a) * (c[0] - b[0]) + sq(b) * (a[0] - c[0]) + sq(c) * (b[0] - a[0])) / d,
  ];
  return { center, radius: dist(center, a) };
}

/**
 * Arc from `start` to `end` passing through `through`. Returns the end points in
 * counter-clockwise order (swapped if the arc runs clockwise).
 */
export function arcThrough(start: P2, end: P2, through: P2) {
  const circle = circleThrough(start, end, through);
  if (!circle) return null;
  const { center } = circle;
  const angle = (p: P2) => Math.atan2(p[1] - center[1], p[0] - center[0]);
  const a0 = angle(start);
  const norm = (a: number) => {
    let x = a - a0;
    while (x < 0) x += TAU;
    while (x >= TAU) x -= TAU;
    return x;
  };
  const ccw = norm(angle(through)) < norm(angle(end));
  return { ...circle, ccw };
}

/** Next free id with a prefix, e.g. "p7" after p1…p6. Dimensions use d0, d1 … like Inventor. */
export function nextId(existing: Iterable<string>, prefix: string, start = 1): string {
  let max = start - 1;
  for (const id of existing) {
    const m = new RegExp(`^${prefix}(\\d+)$`).exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}${max + 1}`;
}
