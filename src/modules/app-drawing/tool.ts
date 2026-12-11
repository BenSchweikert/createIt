/**
 * Dimension tool on the drawing sheet (pure): what the pointer hits and how picks turn into a
 * dimension, as Inventor's general dimension: two points → linear, a circle → diameter (radius
 * for arcs), one edge → its length, two edges → their angle.
 */
import {
  angleOf,
  intersect,
  placeAngle,
  placeCircle,
  placeDimension,
  toSheet,
  type LaidOutSheet,
  type ManualDimension,
  type P2,
  type PlacedView,
} from './sheet';

/** Sheet distance (mm) within which the pointer snaps or picks. */
export const SNAP = 3;

export type Step =
  | { type: 'point'; view: PlacedView; model: P2; sheet: P2 }
  | { type: 'circle'; view: PlacedView; center: P2; radius: number; sweep: number }
  | { type: 'edge'; view: PlacedView; model: [P2, P2]; sheet: [P2, P2] };

const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function distanceToSegment(p: P2, a: P2, b: P2): number {
  const d: P2 = [b[0] - a[0], b[1] - a[1]];
  const len2 = d[0] * d[0] + d[1] * d[1] || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / len2));
  return dist(p, [a[0] + d[0] * t, a[1] + d[1] * t]);
}

/**
 * What lies under the pointer: the nearest corner/centre, circle rim or edge. Points get a 1 mm
 * head start, so a corner wins over the edges meeting there, but a small circle's rim still
 * wins over its centre.
 */
export function hitAt(sheet: LaidOutSheet, p: P2, only?: string): Step | null {
  const views = sheet.views.filter((v) => v.id !== 'iso' && (!only || v.id === only));
  let best: Step | null = null;
  let bestScore = Infinity;
  const consider = (step: Step, distance: number, limit: number, bonus = 0) => {
    if (distance < limit && distance - bonus < bestScore) (bestScore = distance - bonus), (best = step);
  };
  for (const view of views) {
    for (const model of view.snaps) {
      const at = toSheet(view, sheet.scale, model);
      consider({ type: 'point', view, model, sheet: at }, dist(at, p), SNAP, 1);
    }
    for (const c of view.circles) {
      const d = Math.abs(dist(toSheet(view, sheet.scale, c.center), p) - c.radius * sheet.scale);
      consider({ type: 'circle', view, center: c.center, radius: c.radius, sweep: c.sweep }, d, SNAP / 1.5);
    }
    for (const edge of view.edges) {
      const at = edge.map((q) => toSheet(view, sheet.scale, q)) as [P2, P2];
      consider({ type: 'edge', view, model: edge, sheet: at }, distanceToSegment(p, at[0], at[1]), SNAP / 1.5);
    }
  }
  return best;
}

const sameStep = (a: Step, b: Step) => JSON.stringify({ ...a, view: a.view.id }) === JSON.stringify({ ...b, view: b.view.id });
const viewId = (s: Step) => s.view.id as 'front' | 'top' | 'left';

/** The dimension the current picks would give when placed at `p` (null: more picks needed). */
export function dimensionAt(sheet: LaidOutSheet, steps: Step[], p: P2): ManualDimension | null {
  const [first, second] = steps;
  if (!first) return null;
  if (first.type === 'point' && second?.type === 'point') {
    return { view: viewId(first), a: first.model, b: second.model, ...placeDimension(first.sheet, second.sheet, p) };
  }
  if (first.type === 'circle' && !second) {
    const placement = placeCircle(toSheet(first.view, sheet.scale, first.center), first.radius * sheet.scale, p);
    return { kind: first.sweep >= 179 ? 'diameter' : 'radius', view: viewId(first), center: first.center, radius: first.radius, ...placement };
  }
  if (first.type === 'edge' && !second) {
    return { view: viewId(first), a: first.model[0], b: first.model[1], ...placeDimension(first.sheet[0], first.sheet[1], p) };
  }
  if (first.type === 'edge' && second?.type === 'edge') {
    const placement = placeAngle([first.sheet, second.sheet], p);
    if (!placement) return null;
    const d: ManualDimension = { kind: 'angle', view: viewId(first), lines: [first.model, second.model], ...placement };
    return angleOf(d) === null ? null : d;
  }
  return null;
}

/**
 * Next state after a click at `p`: either more picks or a finished dimension. A click that
 * fits neither keeps the state.
 */
export function advance(sheet: LaidOutSheet, steps: Step[], p: P2): { steps: Step[]; dimension?: ManualDimension } {
  const [first, second] = steps;
  const hit = hitAt(sheet, p, first?.view.id);
  if (!first) return { steps: hit ? [hit] : [] };
  if (first.type === 'point' && !second) {
    return hit?.type === 'point' && !sameStep(hit, first) ? { steps: [first, hit] } : { steps };
  }
  if (first.type === 'edge' && !second && hit) {
    // A second edge that is not parallel gives an angle; anything else under the pointer is ignored.
    if (hit.type === 'edge' && !sameStep(hit, first) && intersect(first.model, hit.model)) return { steps: [first, hit] };
    return { steps };
  }
  const dimension = dimensionAt(sheet, steps, p);
  return dimension ? { steps: [], dimension } : { steps };
}
