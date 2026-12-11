/**
 * Closed regions (profiles) of a 2D sketch, as Inventor offers them for
 * extrusion: curves are split at their intersections, the resulting planar graph
 * is walked face by face, and separate islands inside a face become its holes.
 * Pure math; used by the UI (picking, highlighting) and the worker (extrusion).
 */
import type { P2, SketchData } from '../core/sketch';

export type Curve2D =
  | { kind: 'line'; a: P2; b: P2 }
  /** Counter-clockwise from angle a0 to a1 (a0 < a1 ≤ a0 + 2π). */
  | { kind: 'arc'; c: P2; r: number; a0: number; a1: number }
  | { kind: 'circle'; c: P2; r: number };

export type Edge2D =
  | { kind: 'line'; from: P2; to: P2 }
  /** Arc piece; `mid` lies on the arc between `from` and `to` (for three-point arcs). */
  | { kind: 'arc'; c: P2; r: number; from: P2; to: P2; mid: P2 }
  /** A full circle forming a loop on its own. */
  | { kind: 'circle'; c: P2; r: number };

export type Loop2D = Edge2D[];

export interface Region2D {
  outer: Loop2D;
  holes: Loop2D[];
  /** Area in mm² (outer minus holes). */
  area: number;
  /** A point inside the region; used to identify it across edits. */
  sample: P2;
}

const TAU = Math.PI * 2;
const EPS = 1e-7;
const KEY_EPS = 1e-5;

const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const cross = (a: P2, b: P2) => a[0] * b[1] - a[1] * b[0];
const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const onCircle = (c: P2, r: number, angle: number): P2 => [c[0] + r * Math.cos(angle), c[1] + r * Math.sin(angle)];
/** Angle normalised into [from, from + 2π). */
const normAngle = (angle: number, from: number) => {
  let a = angle;
  while (a < from - EPS) a += TAU;
  while (a >= from + TAU - EPS) a -= TAU;
  return a;
};

/** The non-construction curves of a solved sketch. */
export function curvesFromSketch(sketch: SketchData): Curve2D[] {
  const points = new Map(sketch.points.map((p) => [p.id, [p.x, p.y] as P2]));
  const curves: Curve2D[] = [];
  for (const e of sketch.entities) {
    if (e.construction) continue;
    if (e.kind === 'line') {
      const a = points.get(e.p1);
      const b = points.get(e.p2);
      if (a && b && dist(a, b) > EPS) curves.push({ kind: 'line', a, b });
    } else if (e.kind === 'circle') {
      const c = points.get(e.center);
      if (c && e.radius > EPS) curves.push({ kind: 'circle', c, r: e.radius });
    } else {
      const c = points.get(e.center);
      const s = points.get(e.start);
      const t = points.get(e.end);
      if (!c || !s || !t || e.radius <= EPS) continue;
      const a0 = Math.atan2(s[1] - c[1], s[0] - c[0]);
      let a1 = Math.atan2(t[1] - c[1], t[0] - c[0]);
      while (a1 <= a0 + EPS) a1 += TAU;
      curves.push({ kind: 'arc', c, r: e.radius, a0, a1 });
    }
  }
  return curves;
}

// ---- Intersections -------------------------------------------------------

/** Parameters where curve i is cut: t in [0,1] for lines, angles for arcs/circles. */
function intersections(curves: Curve2D[]): number[][] {
  const cuts = curves.map(() => [] as number[]);
  const lineParam = (a: P2, b: P2, p: P2) => {
    const d = sub(b, a);
    return ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] * d[0] + d[1] * d[1]);
  };
  const onCurve = (curve: Curve2D, p: P2): number | null => {
    if (curve.kind === 'line') {
      const t = lineParam(curve.a, curve.b, p);
      return t >= -1e-9 && t <= 1 + 1e-9 ? Math.min(1, Math.max(0, t)) : null;
    }
    const angle = Math.atan2(p[1] - curve.c[1], p[0] - curve.c[0]);
    if (curve.kind === 'circle') return normAngle(angle, 0);
    const a = normAngle(angle, curve.a0);
    const tol = 1e-9 / Math.max(curve.r, 1e-9);
    if (a <= curve.a1 + tol) return Math.min(a, curve.a1);
    if (a >= curve.a0 + TAU - tol) return curve.a0; // just below the start
    return null;
  };
  const points = (A: Curve2D, B: Curve2D): P2[] => {
    if (A.kind === 'line' && B.kind === 'line') {
      const r = sub(A.b, A.a);
      const s = sub(B.b, B.a);
      const denom = cross(r, s);
      const scale = Math.hypot(...r) * Math.hypot(...s);
      if (Math.abs(denom) < 1e-12 * scale) {
        // Parallel: only touching endpoints count (collinear overlaps are not supported).
        return [A.a, A.b, B.a, B.b].filter(
          (p, i) => (i < 2 ? onCurve(B, p) : onCurve(A, p)) !== null && Math.abs(cross(sub(p, i < 2 ? B.a : A.a), i < 2 ? s : r)) < 1e-9 * scale,
        );
      }
      const qp = sub(B.a, A.a);
      const t = cross(qp, s) / denom;
      return [[A.a[0] + t * r[0], A.a[1] + t * r[1]]];
    }
    if (A.kind === 'line' || B.kind === 'line') {
      const [L, C] = (A.kind === 'line' ? [A, B] : [B, A]) as [Extract<Curve2D, { kind: 'line' }>, Exclude<Curve2D, { kind: 'line' }>];
      const d = sub(L.b, L.a);
      const f = sub(L.a, C.c);
      const a = d[0] * d[0] + d[1] * d[1];
      const b = 2 * (f[0] * d[0] + f[1] * d[1]);
      const c = f[0] * f[0] + f[1] * f[1] - C.r * C.r;
      let disc = b * b - 4 * a * c;
      if (disc < -1e-9 * a * C.r * C.r) return [];
      disc = Math.max(0, disc);
      const roots = disc === 0 ? [-b / (2 * a)] : [(-b - Math.sqrt(disc)) / (2 * a), (-b + Math.sqrt(disc)) / (2 * a)];
      return roots.map((t) => [L.a[0] + t * d[0], L.a[1] + t * d[1]] as P2);
    }
    const C1 = A as Exclude<Curve2D, { kind: 'line' }>;
    const C2 = B as Exclude<Curve2D, { kind: 'line' }>;
    const d = dist(C1.c, C2.c);
    if (d < EPS || d > C1.r + C2.r + EPS || d < Math.abs(C1.r - C2.r) - EPS) return [];
    const a = (C1.r * C1.r - C2.r * C2.r + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, C1.r * C1.r - a * a));
    const m: P2 = [C1.c[0] + (a * (C2.c[0] - C1.c[0])) / d, C1.c[1] + (a * (C2.c[1] - C1.c[1])) / d];
    const off: P2 = [(-h * (C2.c[1] - C1.c[1])) / d, (h * (C2.c[0] - C1.c[0])) / d];
    return h < EPS ? [m] : [
      [m[0] + off[0], m[1] + off[1]],
      [m[0] - off[0], m[1] - off[1]],
    ];
  };

  for (let i = 0; i < curves.length; i++) {
    for (let j = i + 1; j < curves.length; j++) {
      for (const p of points(curves[i]!, curves[j]!)) {
        const ti = onCurve(curves[i]!, p);
        const tj = onCurve(curves[j]!, p);
        if (ti !== null && tj !== null) {
          cuts[i]!.push(ti);
          cuts[j]!.push(tj);
        }
      }
    }
  }
  return cuts;
}

// ---- Planar graph ---------------------------------------------------------

type Piece = { kind: 'line'; a: P2; b: P2 } | { kind: 'arc'; c: P2; r: number; a0: number; a1: number };

function pieceStart(p: Piece): P2 {
  return p.kind === 'line' ? p.a : onCircle(p.c, p.r, p.a0);
}
function pieceEnd(p: Piece): P2 {
  return p.kind === 'line' ? p.b : onCircle(p.c, p.r, p.a1);
}

function uniqueSorted(values: number[], tol: number): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.filter((v, i) => i === 0 || v - sorted[i - 1]! > tol);
}

function splitCurves(curves: Curve2D[]): { pieces: Piece[]; circles: Extract<Curve2D, { kind: 'circle' }>[] } {
  const cuts = intersections(curves);
  const pieces: Piece[] = [];
  const circles: Extract<Curve2D, { kind: 'circle' }>[] = [];
  curves.forEach((curve, i) => {
    const params = cuts[i]!;
    if (curve.kind === 'line') {
      const ts = uniqueSorted([0, 1, ...params], 1e-9);
      for (let k = 0; k < ts.length - 1; k++) {
        const lerp = (t: number): P2 => [curve.a[0] + t * (curve.b[0] - curve.a[0]), curve.a[1] + t * (curve.b[1] - curve.a[1])];
        const a = lerp(ts[k]!);
        const b = lerp(ts[k + 1]!);
        if (dist(a, b) > KEY_EPS) pieces.push({ kind: 'line', a, b });
      }
    } else if (curve.kind === 'arc') {
      const angles = uniqueSorted([curve.a0, curve.a1, ...params], 1e-9);
      for (let k = 0; k < angles.length - 1; k++) {
        if ((angles[k + 1]! - angles[k]!) * curve.r > KEY_EPS) {
          pieces.push({ kind: 'arc', c: curve.c, r: curve.r, a0: angles[k]!, a1: angles[k + 1]! });
        }
      }
    } else {
      const angles = uniqueSorted(params, 1e-9 / curve.r);
      if (angles.length < 2) {
        circles.push(curve);
        return;
      }
      for (let k = 0; k < angles.length; k++) {
        const a0 = angles[k]!;
        const a1 = k + 1 < angles.length ? angles[k + 1]! : angles[0]! + TAU;
        pieces.push({ kind: 'arc', c: curve.c, r: curve.r, a0, a1 });
      }
    }
  });
  return { pieces, circles };
}

interface HalfEdge {
  from: number;
  to: number;
  piece: Piece;
  reversed: boolean;
  /** Direction of travel when leaving `from`. */
  angle: number;
  twin: number;
  visited: boolean;
}

/** Start angle and signed sweep of an arc edge (positive = counter-clockwise). */
function arcSweep(edge: Extract<Edge2D, { kind: 'arc' }>): { a0: number; span: number } {
  const a0 = Math.atan2(edge.from[1] - edge.c[1], edge.from[0] - edge.c[0]);
  const am = normAngle(Math.atan2(edge.mid[1] - edge.c[1], edge.mid[0] - edge.c[0]), a0);
  const a1 = normAngle(Math.atan2(edge.to[1] - edge.c[1], edge.to[0] - edge.c[0]), a0);
  // Counter-clockwise if the mid point comes before the end, else clockwise.
  return am < a1 ? { a0, span: a1 - a0 } : { a0, span: -(TAU - (a1 - a0)) };
}

function polygonOfEdge(edge: Edge2D, out: P2[]): void {
  if (edge.kind === 'line') {
    out.push(edge.from);
    return;
  }
  if (edge.kind === 'circle') {
    for (let k = 0; k < 96; k++) out.push(onCircle(edge.c, edge.r, (k / 96) * TAU));
    return;
  }
  const { a0, span } = arcSweep(edge);
  const steps = Math.max(4, Math.ceil((Math.abs(span) / TAU) * 96));
  for (let k = 0; k < steps; k++) out.push(onCircle(edge.c, edge.r, a0 + (span * k) / steps));
}

/** Exact signed area of a loop (Green's theorem; arcs integrated analytically). */
export function loopArea(loop: Loop2D): number {
  let twice = 0;
  for (const edge of loop) {
    if (edge.kind === 'line') twice += cross(edge.from, edge.to);
    else if (edge.kind === 'circle') twice += TAU * edge.r * edge.r;
    else {
      const { a0, span } = arcSweep(edge);
      const a1 = a0 + span;
      const [cx, cy] = edge.c;
      twice += edge.r * edge.r * span + edge.r * cx * (Math.sin(a1) - Math.sin(a0)) - edge.r * cy * (Math.cos(a1) - Math.cos(a0));
    }
  }
  return twice / 2;
}

/** Polygon approximation of a loop (for areas, hit tests and highlighting). */
export function loopPolygon(loop: Loop2D): P2[] {
  const out: P2[] = [];
  for (const edge of loop) polygonOfEdge(edge, out);
  return out;
}

function insidePolygon(p: P2, polygon: P2[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]!;
    const b = polygon[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}

/** A point inside the outer polygon and outside all holes. */
function interiorPoint(outer: P2[], holes: P2[][]): P2 {
  const ys = outer.map((p) => p[1]);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const all = [outer, ...holes];
  let best: { width: number; point: P2 } | null = null;
  for (const f of [0.5, 0.37, 0.63, 0.23, 0.77, 0.11, 0.89, 0.05, 0.95]) {
    const y = minY + (maxY - minY) * f + 1.234e-7;
    const xs: number[] = [];
    for (const poly of all) {
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i]!;
        const b = poly[j]!;
        if (a[1] > y !== b[1] > y) xs.push(a[0] + ((y - a[1]) * (b[0] - a[0])) / (b[1] - a[1]));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const width = xs[k + 1]! - xs[k]!;
      if (!best || width > best.width) best = { width, point: [(xs[k]! + xs[k + 1]!) / 2, y] };
    }
    if (best && best.width > (maxY - minY) * 0.05) break;
  }
  return best?.point ?? outer[0]!;
}

/** All closed regions of the given curves. */
export function findRegions(curves: Curve2D[]): Region2D[] {
  const { pieces, circles } = splitCurves(curves);

  // Vertices, merged by position.
  const keyOf = (p: P2) => `${Math.round(p[0] / KEY_EPS)},${Math.round(p[1] / KEY_EPS)}`;
  const vertexIndex = new Map<string, number>();
  const vertices: P2[] = [];
  const vertexOf = (p: P2) => {
    const key = keyOf(p);
    let index = vertexIndex.get(key);
    if (index === undefined) {
      index = vertices.length;
      vertexIndex.set(key, index);
      vertices.push(p);
    }
    return index;
  };

  // Drop dangling pieces (open chains cannot bound a region).
  let alive = pieces.map((p) => ({ piece: p, from: vertexOf(pieceStart(p)), to: vertexOf(pieceEnd(p)) })).filter((p) => p.from !== p.to);
  for (;;) {
    const degree = new Map<number, number>();
    for (const p of alive) {
      degree.set(p.from, (degree.get(p.from) ?? 0) + 1);
      degree.set(p.to, (degree.get(p.to) ?? 0) + 1);
    }
    const next = alive.filter((p) => degree.get(p.from)! > 1 && degree.get(p.to)! > 1);
    if (next.length === alive.length) break;
    alive = next;
  }

  // Half-edges with the outgoing direction at their start.
  const halfEdges: HalfEdge[] = [];
  for (const { piece, from, to } of alive) {
    const forward = piece.kind === 'line' ? Math.atan2(piece.b[1] - piece.a[1], piece.b[0] - piece.a[0]) : piece.a0 + Math.PI / 2;
    const backward = piece.kind === 'line' ? forward + Math.PI : piece.a1 - Math.PI / 2;
    const i = halfEdges.length;
    halfEdges.push({ from, to, piece, reversed: false, angle: normAngle(forward, 0), twin: i + 1, visited: false });
    halfEdges.push({ from: to, to: from, piece, reversed: true, angle: normAngle(backward, 0), twin: i, visited: false });
  }
  const outgoing = new Map<number, number[]>();
  halfEdges.forEach((h, i) => outgoing.set(h.from, [...(outgoing.get(h.from) ?? []), i]));
  for (const list of outgoing.values()) list.sort((a, b) => halfEdges[a]!.angle - halfEdges[b]!.angle);

  // Connected components (to tell islands from the faces that contain them).
  const parent = vertices.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (const { from, to } of alive) parent[find(from)] = find(to);

  const edgeOf = (h: HalfEdge): Edge2D => {
    const p = h.piece;
    if (p.kind === 'line') return h.reversed ? { kind: 'line', from: p.b, to: p.a } : { kind: 'line', from: p.a, to: p.b };
    const start = onCircle(p.c, p.r, p.a0);
    const end = onCircle(p.c, p.r, p.a1);
    const mid = onCircle(p.c, p.r, (p.a0 + p.a1) / 2);
    return h.reversed ? { kind: 'arc', c: p.c, r: p.r, from: end, to: start, mid } : { kind: 'arc', c: p.c, r: p.r, from: start, to: end, mid };
  };

  interface Face {
    loop: Loop2D;
    polygon: P2[];
    area: number;
    component: number;
  }
  const bounded: Face[] = [];
  const boundaries: Face[] = [];
  halfEdges.forEach((start, startIndex) => {
    if (start.visited) return;
    const loop: Loop2D = [];
    let index = startIndex;
    for (let guard = 0; guard <= halfEdges.length; guard++) {
      const h = halfEdges[index]!;
      if (h.visited) break;
      h.visited = true;
      loop.push(edgeOf(h));
      // Next edge: the one just clockwise from the way back, keeping the face on the left.
      const around = outgoing.get(h.to)!;
      const back = around.indexOf(h.twin);
      index = around[(back - 1 + around.length) % around.length]!;
    }
    const polygon = loopPolygon(loop);
    const area = loopArea(loop);
    const face = { loop, polygon, area, component: find(start.from) };
    if (area > 1e-9) bounded.push(face);
    else if (area < -1e-9) boundaries.push(face);
  });

  circles.forEach((c, k) => {
    const loop: Loop2D = [{ kind: 'circle', c: c.c, r: c.r }];
    const polygon = loopPolygon(loop);
    const face = { loop, polygon, area: Math.PI * c.r * c.r, component: -1 - k };
    bounded.push(face);
    boundaries.push({ ...face, area: -face.area });
  });

  // Each island (outer boundary of a component) becomes a hole of the smallest face around it.
  const holes = bounded.map(() => [] as Face[]);
  for (const boundary of boundaries) {
    const probe = boundary.polygon[0]!;
    let best = -1;
    bounded.forEach((face, i) => {
      if (face.component === boundary.component) return;
      if (!insidePolygon(probe, face.polygon)) return;
      if (best < 0 || face.area < bounded[best]!.area) best = i;
    });
    if (best >= 0) holes[best]!.push(boundary);
  }

  return bounded.map((face, i) => {
    const faceHoles = holes[i]!;
    return {
      outer: face.loop,
      holes: faceHoles.map((h) => h.loop),
      area: face.area - faceHoles.reduce((sum, h) => sum + Math.abs(h.area), 0),
      sample: interiorPoint(
        face.polygon,
        faceHoles.map((h) => h.polygon),
      ),
    };
  });
}

/** Whether a point lies inside a region (inside the outer loop, outside the holes). */
export function regionContains(region: Region2D, p: P2): boolean {
  if (!insidePolygon(p, loopPolygon(region.outer))) return false;
  return !region.holes.some((h) => insidePolygon(p, loopPolygon(h)));
}

/** The region containing a point, the smallest if several do. */
export function regionAt(regions: Region2D[], p: P2): Region2D | null {
  let best: Region2D | null = null;
  for (const r of regions) if (regionContains(r, p) && (!best || r.area < best.area)) best = r;
  return best;
}

/**
 * The regions picked by a feature, identified by points inside them. Throws if a
 * point no longer lies in a closed region (the sketch was changed too much).
 */
export function profilesOf(sketch: SketchData, samples: P2[]): Region2D[] {
  const regions = findRegions(curvesFromSketch(sketch));
  const chosen: Region2D[] = [];
  for (const sample of samples) {
    const region = regionAt(regions, sample);
    if (!region) throw new Error('A selected profile no longer exists in the sketch');
    if (!chosen.includes(region)) chosen.push(region);
  }
  return chosen;
}

/**
 * The sweep path of a sketch: its lines and arcs (no construction geometry, no full
 * circles) as one connected chain, ordered from one end to the other. Closed chains start
 * anywhere. Throws when the curves branch or fall apart into several chains.
 */
export function pathFromSketch(sketch: SketchData): Edge2D[] {
  const points = new Map(sketch.points.map((p) => [p.id, [p.x, p.y] as P2]));
  type Piece = { ends: [string, string]; edge: (from: string) => Edge2D };
  const pieces: Piece[] = [];
  for (const e of sketch.entities) {
    if (e.construction) continue;
    if (e.kind === 'line') {
      const a = points.get(e.p1)!;
      const b = points.get(e.p2)!;
      pieces.push({ ends: [e.p1, e.p2], edge: (from) => (from === e.p1 ? { kind: 'line', from: a, to: b } : { kind: 'line', from: b, to: a }) });
    } else if (e.kind === 'arc') {
      const c = points.get(e.center)!;
      const s = points.get(e.start)!;
      const t = points.get(e.end)!;
      const a0 = Math.atan2(s[1] - c[1], s[0] - c[0]);
      let a1 = Math.atan2(t[1] - c[1], t[0] - c[0]);
      while (a1 <= a0 + EPS) a1 += TAU;
      const m = (a0 + a1) / 2;
      const mid: P2 = [c[0] + e.radius * Math.cos(m), c[1] + e.radius * Math.sin(m)];
      pieces.push({
        ends: [e.start, e.end],
        edge: (from) => (from === e.start ? { kind: 'arc', c, r: e.radius, from: s, to: t, mid } : { kind: 'arc', c, r: e.radius, from: t, to: s, mid }),
      });
    }
  }
  if (pieces.length === 0) throw new Error('The path sketch has no lines or arcs');
  const degree = new Map<string, number>();
  for (const p of pieces) for (const id of p.ends) degree.set(id, (degree.get(id) ?? 0) + 1);
  if ([...degree.values()].some((d) => d > 2)) throw new Error('The path branches; it must be a single chain');
  let at = [...degree].find(([, d]) => d === 1)?.[0] ?? pieces[0]!.ends[0];
  const left = new Set(pieces);
  const chain: Edge2D[] = [];
  for (;;) {
    const next = [...left].find((p) => p.ends.includes(at));
    if (!next) break;
    left.delete(next);
    chain.push(next.edge(at));
    at = next.ends[0] === at ? next.ends[1] : next.ends[0];
  }
  if (left.size > 0) throw new Error('The path falls apart into several pieces; it must be a single chain');
  return chain;
}

/** The same path walked from the other end. */
export function reversePath(path: Edge2D[]): Edge2D[] {
  return [...path].reverse().map((e) => (e.kind === 'circle' ? e : { ...e, from: e.to, to: e.from }));
}
