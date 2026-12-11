/**
 * Sketch editing operations of the Inventor 2013 sketch tab as pure functions on
 * SketchData: trim, extend, offset, 2D fillet/chamfer, polygon, slot, centre
 * rectangle, tangent arc, mirror, copy/move/rotate and patterns. Each returns
 * the changed sketch (still to be solved) or null if the input does not fit.
 */
import type { P2, SketchData, SketchEntity } from '@core/api';
import { cleanup, draft, entityPoints, renamePoints, type Draft } from './draft';
import { arcAngles, circleThrough, dist, distToEntity, pos } from './geometry';

const TAU = Math.PI * 2;
const EPS = 1e-7;

const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const add = (a: P2, b: P2): P2 => [a[0] + b[0], a[1] + b[1]];
const scale = (a: P2, k: number): P2 => [a[0] * k, a[1] * k];
const dot = (a: P2, b: P2) => a[0] * b[0] + a[1] * b[1];
const cross = (a: P2, b: P2) => a[0] * b[1] - a[1] * b[0];
const len = (a: P2) => Math.hypot(a[0], a[1]);
const unit = (a: P2): P2 => scale(a, 1 / (len(a) || 1));
const left = (a: P2): P2 => [-a[1], a[0]];
const angleOf = (c: P2, p: P2) => Math.atan2(p[1] - c[1], p[0] - c[0]);
const onCircle = (c: P2, r: number, a: number): P2 => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
const norm = (a: number) => ((a % TAU) + TAU) % TAU;

type Entity = SketchEntity;
type Line = Extract<Entity, { kind: 'line' }>;
type Arc = Extract<Entity, { kind: 'arc' }>;

type Carrier = { kind: 'line'; a: P2; b: P2 } | { kind: 'circle'; c: P2; r: number };

function carrier(data: SketchData, e: Entity): Carrier {
  return e.kind === 'line' ? { kind: 'line', a: pos(data, e.p1), b: pos(data, e.p2) } : { kind: 'circle', c: pos(data, e.center), r: e.radius };
}

/** Intersections of the infinite line / full circle carriers. */
export function intersect(x: Carrier, y: Carrier): P2[] {
  if (x.kind === 'line' && y.kind === 'line') {
    const d1 = sub(x.b, x.a);
    const d2 = sub(y.b, y.a);
    const den = cross(d1, d2);
    if (Math.abs(den) < EPS * len(d1) * len(d2)) return [];
    const t = cross(sub(y.a, x.a), d2) / den;
    return [add(x.a, scale(d1, t))];
  }
  if (x.kind === 'circle' && y.kind === 'line') return intersect(y, x);
  if (x.kind === 'line' && y.kind === 'circle') {
    const d = unit(sub(x.b, x.a));
    const f = sub(x.a, y.c);
    const b = dot(f, d);
    const c = dot(f, f) - y.r * y.r;
    const disc = b * b - c;
    if (disc < -EPS * y.r * y.r) return [];
    if (disc <= EPS * y.r * y.r) return [add(x.a, scale(d, -b))];
    const s = Math.sqrt(disc);
    return [add(x.a, scale(d, -b - s)), add(x.a, scale(d, -b + s))];
  }
  const a = x as Extract<Carrier, { kind: 'circle' }>;
  const b = y as Extract<Carrier, { kind: 'circle' }>;
  const d = dist(a.c, b.c);
  if (d < EPS || d > a.r + b.r + EPS || d < Math.abs(a.r - b.r) - EPS) return [];
  const along = (a.r * a.r - b.r * b.r + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a.r * a.r - along * along));
  const u = unit(sub(b.c, a.c));
  const m = add(a.c, scale(u, along));
  if (h < EPS) return [m];
  return [add(m, scale(left(u), h)), add(m, scale(left(u), -h))];
}

/**
 * Position along an entity: lines 0…1 from p1 to p2, arcs 0…span (radians) from the
 * start, circles 0…2π from the +X direction.
 */
function paramOf(data: SketchData, e: Entity, p: P2): number {
  if (e.kind === 'line') {
    const a = pos(data, e.p1);
    const d = sub(pos(data, e.p2), a);
    return dot(sub(p, a), d) / dot(d, d);
  }
  const c = pos(data, e.center);
  if (e.kind === 'circle') return norm(angleOf(c, p));
  const { a0 } = arcAngles(data, e);
  return norm(angleOf(c, p) - a0);
}

function span(data: SketchData, e: Entity): number {
  if (e.kind === 'line') return 1;
  if (e.kind === 'circle') return TAU;
  const { a0, a1 } = arcAngles(data, e);
  return a1 - a0;
}

function pointAt(data: SketchData, e: Entity, t: number): P2 {
  if (e.kind === 'line') {
    const a = pos(data, e.p1);
    return add(a, scale(sub(pos(data, e.p2), a), t));
  }
  const c = pos(data, e.center);
  const start = e.kind === 'arc' ? arcAngles(data, e).a0 : 0;
  return onCircle(c, e.radius, start + t);
}

/** Where other geometry cuts an entity: intersections and points lying on it. */
interface Cut {
  t: number;
  at: P2;
  /** Existing sketch point at the cut, if any. */
  point: string | null;
  /** Entity that cuts, for the coincidence constraint. */
  by: string | null;
}

function cutsOf(data: SketchData, e: Entity): Cut[] {
  const tol = 1e-6 * Math.max(1, ...data.points.map((p) => Math.abs(p.x) + Math.abs(p.y)));
  const own = new Set(entityPoints(e));
  const cuts: Cut[] = [];
  const s = span(data, e);
  const inside = (t: number) => (e.kind === 'circle' ? true : t > 1e-9 && t < s - 1e-9);
  const pointNear = (p: P2) => data.points.find((q) => dist([q.x, q.y], p) < tol * 10)?.id ?? null;
  for (const other of data.entities) {
    if (other.id === e.id) continue;
    for (const p of intersect(carrier(data, e), carrier(data, other))) {
      if (distToEntity(data, other, p) > tol * 10 || distToEntity(data, e, p) > tol * 10) continue;
      const t = paramOf(data, e, p);
      if (inside(t)) cuts.push({ t, at: p, point: pointNear(p), by: other.id });
    }
  }
  for (const q of data.points) {
    if (own.has(q.id)) continue;
    const p: P2 = [q.x, q.y];
    if (distToEntity(data, e, p) > tol * 10) continue;
    const t = paramOf(data, e, p);
    if (inside(t)) cuts.push({ t, at: p, point: q.id, by: null });
  }
  cuts.sort((a, b) => a.t - b.t);
  return cuts.filter((c, i) => i === 0 || c.t - cuts[i - 1]!.t > 1e-9);
}

/** Point for a cut: the existing one, or a new point kept on the cutting curve. */
function cutPoint(d: Draft, cut: Cut): string {
  if (cut.point) return cut.point;
  const id = d.point(cut.at);
  if (cut.by) d.constraint({ kind: 'pointOnCurve', point: id, curve: cut.by });
  return id;
}

/** Trim (X): removes the piece of a curve between the cuts around `click`. */
export function trim(data: SketchData, entityId: string, click: P2): SketchData | null {
  const e = data.entities.find((x) => x.id === entityId);
  if (!e) return null;
  const cuts = cutsOf(data, e);
  const d = draft(data);
  const remove = () => {
    d.data.entities = d.data.entities.filter((x) => x.id !== e.id);
    return cleanup(d.data, data);
  };
  const tc = paramOf(data, e, click);

  if (e.kind === 'circle') {
    if (cuts.length < 2) return cuts.length === 0 ? remove() : null;
    const t = norm(tc);
    let i = cuts.findIndex((c) => c.t > t);
    if (i < 0) i = 0;
    const after = cuts[i]!;
    const before = cuts[(i - 1 + cuts.length) % cuts.length]!;
    // The removed piece runs ccw from `before` to `after`; the arc keeps the rest.
    const start = cutPoint(d, after);
    const end = cutPoint(d, before);
    d.data.entities = d.data.entities.map((x) => (x.id === e.id ? { id: e.id, kind: 'arc', center: e.center, start, end, radius: e.radius, ...(e.construction ? { construction: true } : {}) } : x));
    return d.data;
  }

  const lower = [...cuts].reverse().find((c) => c.t < tc) ?? null;
  const upper = cuts.find((c) => c.t > tc) ?? null;
  if (!lower && !upper) return remove();
  const last = e.kind === 'line' ? e.p2 : e.end;
  const set = (id: string, patch: Partial<Line> | Partial<Arc>) => {
    d.data.entities = d.data.entities.map((x) => (x.id === id ? ({ ...x, ...patch } as Entity) : x));
  };
  const endKey = e.kind === 'line' ? (['p1', 'p2'] as const) : (['start', 'end'] as const);
  if (!lower) set(e.id, { [endKey[0]]: cutPoint(d, upper!) });
  else if (!upper) set(e.id, { [endKey[1]]: cutPoint(d, lower) });
  else {
    // Middle piece: split into two, the second one new.
    const a = cutPoint(d, lower);
    const b = cutPoint(d, upper);
    set(e.id, { [endKey[1]]: a });
    const copy = e.kind === 'line' ? d.entity({ kind: 'line', p1: b, p2: last, construction: e.construction }) : d.entity({ kind: 'arc', center: e.center, start: b, end: last, radius: e.radius, construction: e.construction });
    d.constraint(e.kind === 'line' ? { kind: 'collinear', a: e.id, b: copy } : { kind: 'equal', a: e.id, b: copy });
  }
  return cleanup(d.data, data);
}

/** Extend: moves the line end nearest to `click` to the next curve in that direction. */
export function extend(data: SketchData, entityId: string, click: P2): SketchData | null {
  const e = data.entities.find((x) => x.id === entityId);
  if (e?.kind !== 'line') return null;
  const a = pos(data, e.p1);
  const b = pos(data, e.p2);
  const atEnd = dist(click, b) < dist(click, a);
  const endId = atEnd ? e.p2 : e.p1;
  // A shared end (connected to other geometry) stays where it is.
  if (data.entities.some((x) => x.id !== e.id && entityPoints(x).includes(endId))) return null;
  const line: Carrier = { kind: 'line', a, b };
  let best: { t: number; at: P2; by: string } | null = null;
  for (const other of data.entities) {
    if (other.id === e.id) continue;
    for (const p of intersect(line, carrier(data, other))) {
      if (distToEntity(data, other, p) > 1e-6) continue;
      const t = paramOf(data, e, p);
      const beyond = atEnd ? t > 1 + 1e-9 : t < -1e-9;
      const distance = atEnd ? t - 1 : -t;
      if (beyond && (!best || distance < best.t)) best = { t: distance, at: p, by: other.id };
    }
  }
  if (!best) return null;
  const d = draft(data);
  const existing = d.data.points.find((q) => dist([q.x, q.y], best.at) < 1e-6);
  if (existing) {
    d.data = renamePoints(d.data, (id) => (id === endId ? existing.id : id));
    return cleanup(d.data, data);
  }
  const point = d.data.points.find((q) => q.id === endId)!;
  point.x = best.at[0];
  point.y = best.at[1];
  d.constraint({ kind: 'pointOnCurve', point: endId, curve: best.by });
  return d.data;
}

/** Corner of exactly two lines meeting at `pointId`. */
function corner(data: SketchData, pointId: string) {
  const users = data.entities.filter((e) => entityPoints(e).includes(pointId));
  if (users.length !== 2 || users.some((u) => u.kind !== 'line')) return null;
  const [l1, l2] = users as [Line, Line];
  const p = pos(data, pointId);
  const far = (l: Line) => (l.p1 === pointId ? l.p2 : l.p1);
  const u1 = unit(sub(pos(data, far(l1)), p));
  const u2 = unit(sub(pos(data, far(l2)), p));
  const theta = Math.acos(Math.max(-1, Math.min(1, dot(u1, u2))));
  if (theta < 1e-3 || Math.PI - theta < 1e-3) return null;
  return { l1, l2, p, u1, u2, theta, len1: dist(p, pos(data, far(l1))), len2: dist(p, pos(data, far(l2))) };
}

function replaceEnd(d: Draft, line: Line, from: string, to: string) {
  d.data.entities = d.data.entities.map((x) => (x.id === line.id ? { ...line, p1: line.p1 === from ? to : line.p1, p2: line.p2 === from ? to : line.p2 } : x));
}

/** 2D fillet: tangent arc of `radius` in the corner of two lines; adds a radius dimension. */
export function fillet(data: SketchData, pointId: string, radius: number): SketchData | null {
  const k = corner(data, pointId);
  if (!k || !(radius > 0)) return null;
  const t = radius / Math.tan(k.theta / 2);
  if (t >= k.len1 - 1e-6 || t >= k.len2 - 1e-6) return null;
  const d = draft(data);
  const t1 = add(k.p, scale(k.u1, t));
  const t2 = add(k.p, scale(k.u2, t));
  const center = add(k.p, scale(unit(add(k.u1, k.u2)), radius / Math.sin(k.theta / 2)));
  const a = d.point(t1);
  const b = d.point(t2);
  const c = d.point(center);
  replaceEnd(d, k.l1, pointId, a);
  replaceEnd(d, k.l2, pointId, b);
  const ccw = cross(sub(t1, center), sub(t2, center)) > 0;
  const arc = d.entity({ kind: 'arc', center: c, start: ccw ? a : b, end: ccw ? b : a, radius });
  d.constraint({ kind: 'tangent', a: k.l1.id, b: arc });
  d.constraint({ kind: 'tangent', a: k.l2.id, b: arc });
  const dir = unit(sub(k.p, center));
  d.dimension({ kind: 'radius', curve: arc, value: radius, offset: scale(dir, radius * 1.6) });
  return cleanup(d.data, data);
}

/** 2D chamfer: equal distance `distance` along both lines from the corner. */
export function chamfer(data: SketchData, pointId: string, distance: number): SketchData | null {
  const k = corner(data, pointId);
  if (!k || !(distance > 0) || distance >= k.len1 - 1e-6 || distance >= k.len2 - 1e-6) return null;
  const d = draft(data);
  const a = d.point(add(k.p, scale(k.u1, distance)));
  const b = d.point(add(k.p, scale(k.u2, distance)));
  replaceEnd(d, k.l1, pointId, a);
  replaceEnd(d, k.l2, pointId, b);
  d.entity({ kind: 'line', p1: a, p2: b });
  return cleanup(d.data, data);
}

/** Regular polygon inscribed in a construction circle; `corner` is the first vertex. */
export function polygon(data: SketchData, center: { id: string | null; pos: P2 }, corner: P2, sides: number): SketchData | null {
  const r = dist(center.pos, corner);
  if (!(r > 0) || sides < 3 || sides > 120) return null;
  const d = draft(data);
  const c = center.id ?? d.point(center.pos);
  const circle = d.entity({ kind: 'circle', center: c, radius: r, construction: true });
  const a0 = angleOf(center.pos, corner);
  const pts = Array.from({ length: sides }, (_, i) => d.point(onCircle(center.pos, r, a0 + (i * TAU) / sides)));
  for (const p of pts) d.constraint({ kind: 'pointOnCurve', point: p, curve: circle });
  const lines = pts.map((p, i) => d.entity({ kind: 'line', p1: p, p2: pts[(i + 1) % sides]! }));
  // Chained (each side equals the next) so the symbols spread over the sides.
  for (let i = 1; i < sides; i++) d.constraint({ kind: 'equal', a: lines[i - 1]!, b: lines[i]! });
  return d.data;
}

/** Slot (centre to centre): two arcs, two tangent lines and a construction centre line. */
export function slot(data: SketchData, c1: { id: string | null; pos: P2 }, c2: { id: string | null; pos: P2 }, width: number): SketchData | null {
  const r = width / 2;
  const axis = sub(c2.pos, c1.pos);
  if (!(r > 0) || len(axis) < 1e-6) return null;
  const n = scale(left(unit(axis)), r);
  const d = draft(data);
  const a = c1.id ?? d.point(c1.pos);
  const b = c2.id ?? d.point(c2.pos);
  const s1 = d.point(add(c1.pos, n));
  const e1 = d.point(sub(c1.pos, n));
  const s2 = d.point(sub(c2.pos, n));
  const e2 = d.point(add(c2.pos, n));
  const arc1 = d.entity({ kind: 'arc', center: a, start: s1, end: e1, radius: r });
  const arc2 = d.entity({ kind: 'arc', center: b, start: s2, end: e2, radius: r });
  const top = d.entity({ kind: 'line', p1: s1, p2: e2 });
  const bottom = d.entity({ kind: 'line', p1: s2, p2: e1 });
  d.entity({ kind: 'line', p1: a, p2: b, construction: true });
  d.constraint({ kind: 'tangent', a: top, b: arc1 });
  d.constraint({ kind: 'tangent', a: top, b: arc2 });
  d.constraint({ kind: 'tangent', a: bottom, b: arc1 });
  d.constraint({ kind: 'tangent', a: bottom, b: arc2 });
  d.constraint({ kind: 'equal', a: arc1, b: arc2 });
  return d.data;
}

/** Rectangle from its centre and a corner, with construction diagonals through the centre. */
export function centerRectangle(data: SketchData, center: { id: string | null; pos: P2 }, corner: P2): SketchData | null {
  const [cx, cy] = center.pos;
  const dx = Math.abs(corner[0] - cx);
  const dy = Math.abs(corner[1] - cy);
  if (dx < 1e-6 || dy < 1e-6) return null;
  const d = draft(data);
  const c = center.id ?? d.point(center.pos);
  const p = [d.point([cx - dx, cy - dy]), d.point([cx + dx, cy - dy]), d.point([cx + dx, cy + dy]), d.point([cx - dx, cy + dy])] as const;
  const l = p.map((id, i) => d.entity({ kind: 'line', p1: id, p2: p[(i + 1) % 4]! }));
  d.constraint({ kind: 'horizontal', line: l[0]! });
  d.constraint({ kind: 'vertical', line: l[1]! });
  d.constraint({ kind: 'horizontal', line: l[2]! });
  d.constraint({ kind: 'vertical', line: l[3]! });
  const d1 = d.entity({ kind: 'line', p1: p[0], p2: p[2], construction: true });
  const d2 = d.entity({ kind: 'line', p1: p[1], p2: p[3], construction: true });
  d.constraint({ kind: 'pointOnCurve', point: c, curve: d1 });
  d.constraint({ kind: 'pointOnCurve', point: c, curve: d2 });
  return d.data;
}

/** Direction in which a curve leaves its end point `pointId` (for tangent arcs). */
export function tangentAt(data: SketchData, entityId: string, pointId: string): P2 | null {
  const e = data.entities.find((x) => x.id === entityId);
  if (!e) return null;
  if (e.kind === 'line') {
    if (e.p1 !== pointId && e.p2 !== pointId) return null;
    const other = e.p1 === pointId ? e.p2 : e.p1;
    return unit(sub(pos(data, pointId), pos(data, other)));
  }
  if (e.kind !== 'arc' || (e.start !== pointId && e.end !== pointId)) return null;
  const radial = unit(sub(pos(data, pointId), pos(data, e.center)));
  // Leaving the end of a ccw arc continues ccw; leaving its start continues cw.
  return pointId === e.end ? left(radial) : scale(left(radial), -1);
}

/** Arc from `start` tangent to `dir` through `end`; null if (nearly) straight. */
export function tangentArc(start: P2, dir: P2, end: P2): { center: P2; radius: number; ccw: boolean } | null {
  const chord = sub(end, start);
  const n = left(dir);
  const den = 2 * dot(chord, n);
  if (Math.abs(den) < 1e-9 * Math.max(1, dot(chord, chord))) return null;
  const k = dot(chord, chord) / den;
  return { center: add(start, scale(n, k)), radius: Math.abs(k), ccw: k > 0 };
}

/** Arc around `center` from `start` to `end`, ccw or cw. */
export function centerArc(data: SketchData, center: { id: string | null; pos: P2 }, start: { id: string | null; pos: P2 }, end: P2, ccw: boolean): SketchData | null {
  const r = dist(center.pos, start.pos);
  if (!(r > 0)) return null;
  const d = draft(data);
  const c = center.id ?? d.point(center.pos);
  const s = start.id ?? d.point(start.pos);
  const e = d.point(onCircle(center.pos, r, angleOf(center.pos, end)));
  d.entity({ kind: 'arc', center: c, start: ccw ? s : e, end: ccw ? e : s, radius: r });
  return d.data;
}

/** Points used by entities, in a stable order. */
function pointsOf(data: SketchData, entityIds: Set<string>): string[] {
  return [...new Set(data.entities.filter((e) => entityIds.has(e.id)).flatMap(entityPoints))];
}

/**
 * Copies entities with their internal constraints and dimensions, mapping every
 * point through `map`. Returns the id maps (old → new).
 */
function duplicate(d: Draft, source: SketchData, entityIds: Set<string>, map: (p: P2) => P2, mirror = false) {
  const points = new Map<string, string>();
  for (const id of pointsOf(source, entityIds)) points.set(id, d.point(map(pos(source, id))));
  const entities = new Map<string, string>();
  const P = (id: string) => points.get(id)!;
  for (const e of source.entities) {
    if (!entityIds.has(e.id)) continue;
    const base = e.construction ? { construction: true } : {};
    const id =
      e.kind === 'line'
        ? d.entity({ kind: 'line', p1: P(e.p1), p2: P(e.p2), ...base })
        : e.kind === 'circle'
          ? d.entity({ kind: 'circle', center: P(e.center), radius: e.radius, ...base })
          : mirror
            ? d.entity({ kind: 'arc', center: P(e.center), start: P(e.end), end: P(e.start), radius: e.radius, ...base })
            : d.entity({ kind: 'arc', center: P(e.center), start: P(e.start), end: P(e.end), radius: e.radius, ...base });
    entities.set(e.id, id);
  }
  return { points, entities };
}

/** Internal constraints and dimensions of a copy (rigid copies keep their shape). */
function copyConstraints(d: Draft, source: SketchData, maps: ReturnType<typeof duplicate>, rotated: boolean) {
  const E = (id: string) => maps.entities.get(id);
  const P = (id: string) => maps.points.get(id);
  for (const c of source.constraints) {
    if ((c.kind === 'horizontal' || c.kind === 'vertical') && E(c.line) && !rotated) d.constraint({ kind: c.kind, line: E(c.line)! });
    else if ((c.kind === 'parallel' || c.kind === 'perpendicular' || c.kind === 'equal' || c.kind === 'tangent' || c.kind === 'collinear' || c.kind === 'concentric') && E(c.a) && E(c.b)) d.constraint({ kind: c.kind, a: E(c.a)!, b: E(c.b)! });
    else if (c.kind === 'pointOnCurve' && P(c.point) && E(c.curve)) d.constraint({ kind: 'pointOnCurve', point: P(c.point)!, curve: E(c.curve)! });
  }
  for (const dim of source.dimensions) {
    if (dim.driven) continue;
    if ('curve' in dim) {
      if (E(dim.curve)) d.dimension({ ...dim, curve: E(dim.curve)! });
    } else if (dim.kind === 'distance' && P(dim.a) && P(dim.b)) d.dimension({ ...dim, a: P(dim.a)!, b: P(dim.b)! });
  }
}

const translate = (v: P2) => (p: P2) => add(p, v);
const rotateAbout = (c: P2, angle: number) => (p: P2) => {
  const q = sub(p, c);
  const [s, k] = [Math.sin(angle), Math.cos(angle)];
  return add(c, [q[0] * k - q[1] * s, q[0] * s + q[1] * k]);
};

/** Move (or rotate) the points of the selected entities. Fixed points refuse. */
export function transform(data: SketchData, entityIds: string[], map: (p: P2) => P2): SketchData | null {
  const ids = pointsOf(data, new Set(entityIds));
  if (ids.length === 0) return null;
  const fixed = new Set(data.constraints.flatMap((c) => (c.kind === 'fix' ? [c.point] : [])));
  if (ids.some((id) => fixed.has(id) || data.points.find((p) => p.id === id)?.fixed)) return null;
  const move = new Set(ids);
  return { ...data, points: data.points.map((p) => (move.has(p.id) ? { ...p, ...xy(map([p.x, p.y])) } : p)) };
}
const xy = (p: P2) => ({ x: p[0], y: p[1] });

export const move = (data: SketchData, ids: string[], v: P2) => transform(data, ids, translate(v));
export const rotate = (data: SketchData, ids: string[], center: P2, angle: number) => transform(data, ids, rotateAbout(center, angle));

/** Copies of the selection, each with its own internal constraints. */
function copies(data: SketchData, entityIds: string[], maps: { map: (p: P2) => P2; rotated: boolean }[]): SketchData | null {
  const ids = new Set(entityIds.filter((id) => data.entities.some((e) => e.id === id)));
  if (ids.size === 0 || maps.length === 0) return null;
  const d = draft(data);
  for (const { map, rotated } of maps) copyConstraints(d, data, duplicate(d, data, ids, map), rotated);
  return d.data;
}

export const copy = (data: SketchData, ids: string[], v: P2) => copies(data, ids, [{ map: translate(v), rotated: false }]);

/** Rectangular pattern along the sketch X and Y axes (copies, not associative). */
export function rectangularPattern(data: SketchData, ids: string[], o: { count1: number; spacing1: number; count2: number; spacing2: number }): SketchData | null {
  const maps: { map: (p: P2) => P2; rotated: boolean }[] = [];
  for (let i = 0; i < Math.max(1, o.count1); i++) {
    for (let j = 0; j < Math.max(1, o.count2); j++) {
      if (i === 0 && j === 0) continue;
      maps.push({ map: translate([i * o.spacing1, j * o.spacing2]), rotated: false });
    }
  }
  return copies(data, ids, maps);
}

/** Circular pattern around `center`: `count` instances over `angle` degrees (360 = full circle). */
export function circularPattern(data: SketchData, ids: string[], center: P2, count: number, angleDeg: number): SketchData | null {
  if (count < 2) return null;
  const full = Math.abs(Math.abs(angleDeg) - 360) < 1e-9;
  const step = ((angleDeg * Math.PI) / 180) / (full ? count : count - 1);
  return copies(
    data,
    ids,
    Array.from({ length: count - 1 }, (_, i) => ({ map: rotateAbout(center, step * (i + 1)), rotated: true })),
  );
}

/** Mirror across a line: mirrored copies tied with symmetry constraints (associative). */
export function mirror(data: SketchData, ids: string[], lineId: string): SketchData | null {
  const line = data.entities.find((e) => e.id === lineId);
  if (line?.kind !== 'line') return null;
  const selected = new Set(ids.filter((id) => id !== lineId && data.entities.some((e) => e.id === id)));
  if (selected.size === 0) return null;
  const a = pos(data, line.p1);
  const u = unit(sub(pos(data, line.p2), a));
  const reflect = (p: P2): P2 => {
    const q = sub(p, a);
    const along = scale(u, dot(q, u));
    return add(a, sub(scale(along, 2), q));
  };
  const onAxis = (id: string) => Math.abs(cross(u, sub(pos(data, id), a))) < 1e-6;
  const d = draft(data);
  const points = new Map<string, string>();
  for (const id of pointsOf(data, selected)) points.set(id, onAxis(id) ? id : d.point(reflect(pos(data, id))));
  const P = (id: string) => points.get(id)!;
  for (const e of data.entities) {
    if (!selected.has(e.id)) continue;
    const base = e.construction ? { construction: true } : {};
    if (e.kind === 'line') d.entity({ kind: 'line', p1: P(e.p1), p2: P(e.p2), ...base });
    else if (e.kind === 'arc') d.entity({ kind: 'arc', center: P(e.center), start: P(e.end), end: P(e.start), radius: e.radius, ...base });
    else {
      const c = d.entity({ kind: 'circle', center: P(e.center), radius: e.radius, ...base });
      d.constraint({ kind: 'equal', a: e.id, b: c });
    }
  }
  for (const [from, to] of points) if (from !== to) d.constraint({ kind: 'symmetric', a: from, b: to, line: lineId });
  for (const [from, to] of points) if (from === to) d.constraint({ kind: 'pointOnCurve', point: from, curve: lineId });
  return d.data;
}

/** Orders connected entities into a chain; null if they branch. */
function chain(data: SketchData, ids: string[]): { entity: Entity; forward: boolean }[] | null {
  const list = data.entities.filter((e) => ids.includes(e.id) && e.kind !== 'circle');
  if (list.length === 0) return null;
  const ends = (e: Entity): [string, string] => (e.kind === 'line' ? [e.p1, e.p2] : [(e as Arc).start, (e as Arc).end]);
  const degree = new Map<string, number>();
  for (const e of list) for (const p of ends(e)) degree.set(p, (degree.get(p) ?? 0) + 1);
  if ([...degree.values()].some((n) => n > 2)) return null;
  const startPoint = [...degree.entries()].find(([, n]) => n === 1)?.[0] ?? ends(list[0]!)[0];
  const out: { entity: Entity; forward: boolean }[] = [];
  const used = new Set<string>();
  let at = startPoint;
  for (;;) {
    const next = list.find((e) => !used.has(e.id) && ends(e).includes(at));
    if (!next) break;
    used.add(next.id);
    const forward = ends(next)[0] === at;
    out.push({ entity: next, forward });
    at = ends(next)[forward ? 1 : 0];
  }
  return out.length === list.length ? out : null;
}

/**
 * Offset: a parallel copy of a chain (or a concentric circle) through `click`.
 * Lines get a parallel constraint, arcs share the centre.
 */
export function offset(data: SketchData, ids: string[], click: P2): SketchData | null {
  const circles = data.entities.filter((e) => ids.includes(e.id) && e.kind === 'circle');
  if (circles.length === 1 && ids.length === 1) {
    const c = circles[0] as Extract<Entity, { kind: 'circle' }>;
    const r = dist(pos(data, c.center), click);
    if (Math.abs(r - c.radius) < 1e-6) return null;
    const d = draft(data);
    d.entity({ kind: 'circle', center: c.center, radius: r });
    return d.data;
  }
  const items = chain(data, ids);
  if (!items) return null;
  // Side and distance from the item nearest to the click.
  let nearest = items[0]!;
  for (const it of items) if (distToEntity(data, it.entity, click) < distToEntity(data, nearest.entity, click)) nearest = it;
  const distance = distToEntity(data, nearest.entity, click);
  if (distance < 1e-6) return null;
  const sideOf = (it: { entity: Entity; forward: boolean }): number => {
    const e = it.entity;
    if (e.kind === 'line') {
      const [a, b] = it.forward ? [pos(data, e.p1), pos(data, e.p2)] : [pos(data, e.p2), pos(data, e.p1)];
      return cross(sub(b, a), sub(click, a)) > 0 ? 1 : -1;
    }
    const inside = dist(click, pos(data, (e as Arc).center)) < (e as Arc).radius;
    // Travelling ccw, the left side is the inside.
    return inside === it.forward ? 1 : -1;
  };
  const off = sideOf(nearest) * distance; // > 0: to the left of the travel direction
  type Shifted = { kind: 'line'; a: P2; b: P2 } | { kind: 'arc'; c: P2; r: number };
  const shifted: Shifted[] = items.map(({ entity: e, forward }) => {
    if (e.kind === 'line') {
      const [a, b] = forward ? [pos(data, e.p1), pos(data, e.p2)] : [pos(data, e.p2), pos(data, e.p1)];
      const n = scale(left(unit(sub(b, a))), off);
      return { kind: 'line', a: add(a, n), b: add(b, n) };
    }
    const arc = e as Arc;
    return { kind: 'arc', c: pos(data, arc.center), r: forward ? arc.radius - off : arc.radius + off };
  });
  if (shifted.some((s) => s.kind === 'arc' && s.r <= 1e-6)) return null;
  const ends = (i: number): [string, string] => {
    const { entity: e, forward } = items[i]!;
    const [s, t] = e.kind === 'line' ? [e.p1, e.p2] : [(e as Arc).start, (e as Arc).end];
    return forward ? [s, t] : [t, s];
  };
  const endPoint = (i: number, which: 0 | 1): P2 => {
    const s = shifted[i]!;
    if (s.kind === 'line') return which === 0 ? s.a : s.b;
    const original = pos(data, ends(i)[which]);
    return add(s.c, scale(unit(sub(original, s.c)), s.r));
  };
  const closed = items.length > 1 && ends(items.length - 1)[1] === ends(0)[0];
  const joint = (i: number): P2 => {
    // Vertex between item i-1 and item i.
    const prev = shifted[i - 1]!;
    const cur = shifted[i]!;
    if (prev.kind === 'line' && cur.kind === 'line') {
      const hit = intersect(prev, cur)[0];
      if (hit) return hit;
    }
    return endPoint(i, 0);
  };
  const d = draft(data);
  const vertex: string[] = [];
  const n = items.length;
  vertex.push(d.point(closed ? joint2(n - 1, 0) : endPoint(0, 0)));
  for (let i = 1; i < n; i++) vertex.push(d.point(joint(i)));
  const last = closed ? vertex[0]! : d.point(endPoint(n - 1, 1));
  function joint2(i: number, j: number): P2 {
    const prev = shifted[i]!;
    const cur = shifted[j]!;
    if (prev.kind === 'line' && cur.kind === 'line') {
      const hit = intersect(prev, cur)[0];
      if (hit) return hit;
    }
    return endPoint(j, 0);
  }
  items.forEach(({ entity: e, forward }, i) => {
    const a = vertex[i]!;
    const b = i + 1 < n ? vertex[i + 1]! : last;
    const base = e.construction ? { construction: true } : {};
    if (e.kind === 'line') {
      const id = d.entity({ kind: 'line', p1: forward ? a : b, p2: forward ? b : a, ...base });
      d.constraint({ kind: 'parallel', a: e.id, b: id });
    } else {
      const arc = e as Arc;
      const s = shifted[i] as { r: number };
      d.entity({ kind: 'arc', center: arc.center, start: forward ? a : b, end: forward ? b : a, radius: s.r, ...base });
    }
  });
  return d.data;
}

/**
 * Projected geometry from a body edge polyline (already in sketch coordinates):
 * a line, an arc or a full circle if the points fit one, otherwise a polyline.
 * All points are fixed, so projected geometry is fully defined (as in Inventor).
 */
export function project(data: SketchData, pts: P2[], tolerance = 1e-3): SketchData | null {
  const clean = pts.filter((p, i) => i === 0 || dist(p, pts[i - 1]!) > 1e-9);
  if (clean.length < 2) return null;
  const d = draft(data);
  const fixedPoint = (p: P2) => {
    const existing = d.data.points.find((q) => q.fixed && dist([q.x, q.y], p) < tolerance);
    return existing?.id ?? d.point(p, true);
  };
  const first = clean[0]!;
  const lastP = clean[clean.length - 1]!;
  const closed = clean.length > 3 && dist(first, lastP) < tolerance;
  const straight = !closed && clean.every((p) => Math.abs(cross(unit(sub(lastP, first)), sub(p, first))) < tolerance);
  if (straight) {
    d.entity({ kind: 'line', p1: fixedPoint(first), p2: fixedPoint(lastP) });
    return d.data;
  }
  const through = circleThrough(first, clean[Math.floor(clean.length / 3)]!, clean[Math.floor((2 * clean.length) / 3)]!);
  if (through && clean.every((p) => Math.abs(dist(p, through.center) - through.radius) < tolerance * 10)) {
    const c = fixedPoint(through.center);
    if (closed) {
      const circle = d.entity({ kind: 'circle', center: c, radius: through.radius });
      d.constraint({ kind: 'pointOnCurve', point: fixedPoint(first), curve: circle });
      return d.data;
    }
    // Orientation from the turning direction of the polyline.
    const turn = cross(sub(clean[1]!, first), sub(lastP, first));
    const [s, e] = turn > 0 ? [first, lastP] : [lastP, first];
    d.entity({ kind: 'arc', center: c, start: fixedPoint(s), end: fixedPoint(e), radius: through.radius });
    return d.data;
  }
  const ids = (closed ? clean.slice(0, -1) : clean).map(fixedPoint);
  for (let i = 0; i + 1 < ids.length; i++) d.entity({ kind: 'line', p1: ids[i]!, p2: ids[i + 1]! });
  if (closed) d.entity({ kind: 'line', p1: ids[ids.length - 1]!, p2: ids[0]! });
  return d.data;
}

export { pointAt, paramOf };
