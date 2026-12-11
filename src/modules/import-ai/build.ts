import { SKETCH_PLANES, emptySketch, type P2, type Parameter, type PlaneBasis, type SketchData, type SketchDimension } from '@core/api';
import type { Plan, PlanShape, PlanStep } from './plan';

/** One feature to add; `sketch` steps come first and are referenced by the next feature. */
export type BuildAction =
  | { kind: 'sketch'; data: SketchData }
  | { kind: 'feature'; type: string; name: string; params: (sketchId: string) => Record<string, unknown>; expressions: Record<string, string> };

/** Evaluates a length text ("40", "breite / 2") in mm; throws with a message when invalid. */
export type Evaluate = (text: string) => number;

type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;

const PLAIN_NUMBER = /^\s*-?\d+(?:[.,]\d+)?\s*(?:mm)?\s*$/;

/** Value and (for formulas) the formula text of a length field. */
function lengthOf(text: string, evaluate: Evaluate, what: string): { value: number; expr?: string } {
  let value: number;
  try {
    value = evaluate(text);
  } catch (error) {
    throw new Error(`${what}: ${(error as Error).message}`);
  }
  if (!(value > 0)) throw new Error(`${what}: ${text} is not a positive length`);
  return PLAIN_NUMBER.test(text) ? { value } : { value, expr: text.trim() };
}

function planeOfStep(step: PlanStep): SketchData['plane'] {
  const { base, offset } = step.plane;
  if (!offset) return base;
  const p = SKETCH_PLANES[base];
  const origin = p.normal.map((n) => n * offset) as PlaneBasis['origin'];
  return { ...p, origin };
}

/** A point inside a simple polygon: midpoint of the first span of a horizontal scan line. */
export function interiorPoint(points: P2[]): P2 {
  const ys = [...new Set(points.map((p) => p[1]))].sort((a, b) => a - b);
  // Scan between distinct vertex heights, widest gap first, so the line never hits a vertex.
  const gaps = ys.slice(1).map((y, i) => ({ y: (y + ys[i]!) / 2, size: y - ys[i]! }));
  gaps.sort((a, b) => b.size - a.size);
  for (const { y } of gaps) {
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i]!;
      const b = points[(i + 1) % points.length]!;
      if ((a[1] < y) !== (b[1] < y)) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((a, b) => a - b);
    if (xs.length >= 2 && xs[1]! - xs[0]! > 1e-6) return [(xs[0]! + xs[1]!) / 2, y];
  }
  throw new Error('The outline has no area');
}

/** Adds the shape to the sketch (with dimensions); returns a point inside its region. */
function addShape(sketch: SketchData, shape: PlanShape, evaluate: Evaluate, label: string): P2 {
  let n = 0;
  const id = (prefix: string) => `${prefix}${sketch.points.length + sketch.entities.length + sketch.dimensions.length + ++n}`;
  const point = (x: number, y: number) => {
    const p = { id: id('p'), x, y };
    sketch.points.push(p);
    return p.id;
  };
  const line = (p1: string, p2: string) => {
    const l = { id: id('l'), kind: 'line' as const, p1, p2 };
    sketch.entities.push(l);
    return l.id;
  };
  const dimension = (d: WithoutId<SketchDimension>, expr?: string) =>
    sketch.dimensions.push({ ...d, id: id('d'), ...(expr ? { expr } : {}) } as SketchDimension);

  switch (shape.kind) {
    case 'rectangle': {
      const w = lengthOf(shape.width, evaluate, `${label}, width`);
      const h = lengthOf(shape.height, evaluate, `${label}, height`);
      const { x: cx, y: cy } = shape.center;
      const c = [
        point(cx - w.value / 2, cy - h.value / 2),
        point(cx + w.value / 2, cy - h.value / 2),
        point(cx + w.value / 2, cy + h.value / 2),
        point(cx - w.value / 2, cy + h.value / 2),
      ];
      const lines = c.map((p, i) => line(p, c[(i + 1) % 4]!));
      lines.forEach((l, i) => sketch.constraints.push({ id: id('k'), kind: i % 2 === 0 ? 'horizontal' : 'vertical', line: l }));
      dimension({ kind: 'horizontal', a: c[0]!, b: c[1]!, value: w.value, offset: [0, -h.value / 2 - 6] }, w.expr);
      dimension({ kind: 'vertical', a: c[1]!, b: c[2]!, value: h.value, offset: [w.value / 2 + 6, 0] }, h.expr);
      return [cx, cy];
    }
    case 'circle': {
      const d = lengthOf(shape.diameter, evaluate, `${label}, diameter`);
      const center = point(shape.center.x, shape.center.y);
      const circle = { id: id('c'), kind: 'circle' as const, center, radius: d.value / 2 };
      sketch.entities.push(circle);
      dimension({ kind: 'diameter', curve: circle.id, value: d.value, offset: [d.value / 2 + 4, d.value / 2 + 4] }, d.expr);
      return [shape.center.x, shape.center.y];
    }
    case 'polygon': {
      if (shape.points.length < 3) throw new Error(`${label}: an outline needs at least 3 corners`);
      const corners = shape.points.map((p) => point(p.x, p.y));
      corners.forEach((p, i) => line(p, corners[(i + 1) % corners.length]!));
      return interiorPoint(shape.points.map((p) => [p.x, p.y]));
    }
  }
}

/** Revolution axis: a construction line from the sketch origin along the chosen sketch axis. */
function addAxis(sketch: SketchData, axis: 'sketchX' | 'sketchY'): string {
  const end = { id: 'axisEnd', x: axis === 'sketchX' ? 50 : 0, y: axis === 'sketchY' ? 50 : 0 };
  sketch.points.push(end);
  sketch.entities.push({ id: 'axis', kind: 'line', p1: 'o', p2: end.id, construction: true });
  sketch.constraints.push({ id: 'axisDir', kind: axis === 'sketchX' ? 'horizontal' : 'vertical', line: 'axis' });
  return 'axis';
}

/** User parameters of the plan, valid names only (existing ones are kept by the caller). */
export function planParameters(plan: Plan): Parameter[] {
  return plan.parameters.map((p) => ({ name: p.name, unit: p.unit, expression: String(p.value), ...(p.comment ? { comment: p.comment } : {}) }));
}

/** Turns the plan's steps into sketch and feature actions (one sketch per step). */
export function buildActions(plan: Plan, evaluate: Evaluate): BuildAction[] {
  if (plan.steps.length === 0) throw new Error('The plan has no steps');
  return plan.steps.flatMap((step, i): BuildAction[] => {
    const label = `${i + 1}. ${step.name}`;
    const sketch = emptySketch(planeOfStep(step));
    if (step.type === 'extrude') {
      const sample = addShape(sketch, step.profile, evaluate, label);
      const distance = lengthOf(step.distance, evaluate, `${label}, distance`);
      return [
        { kind: 'sketch', data: sketch },
        {
          kind: 'feature',
          type: 'feature-extrude.extrude',
          name: step.name,
          params: (sketchId) => ({
            sketchId,
            profiles: [sample],
            distance: distance.value,
            extent: 'distance',
            direction: step.direction,
            operation: step.operation,
          }),
          expressions: distance.expr ? { distance: distance.expr } : {},
        },
      ];
    }
    const sample = addShape(sketch, step.profile, evaluate, label);
    const axis = addAxis(sketch, step.axis);
    if (!(step.angle > 0 && step.angle <= 360)) throw new Error(`${label}: angle must be between 0 and 360°`);
    return [
      { kind: 'sketch', data: sketch },
      {
        kind: 'feature',
        type: 'feature-revolve.revolve',
        name: step.name,
        params: (sketchId) => ({
          sketchId,
          profiles: [sample],
          axis,
          extent: step.angle >= 360 ? 'full' : 'angle',
          angle: Math.min(step.angle, 360),
          direction: 'normal',
          operation: step.operation,
        }),
        expressions: {},
      },
    ];
  });
}
