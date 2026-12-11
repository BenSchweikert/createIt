import { beforeAll, describe, expect, it } from 'vitest';
import { curvesFromSketch, findRegions } from '@kernel/api';
import { emptySketch, type P2, type SketchData } from '@core/api';
import {
  centerArc,
  centerRectangle,
  chamfer,
  circularPattern,
  copy,
  extend,
  fillet,
  mirror,
  move,
  offset,
  polygon,
  project,
  rectangularPattern,
  rotate,
  slot,
  tangentArc,
  tangentAt,
  trim,
} from './ops';
import { arcAngles } from './geometry';
import { loadSolver, type Solver } from './solver';

let solver: Solver;
beforeAll(async () => {
  solver = await loadSolver();
});

const at = (data: SketchData, id: string): P2 => {
  const p = data.points.find((q) => q.id === id)!;
  return [p.x, p.y];
};
const free = (c: P2) => ({ id: null, pos: c });
const area = (data: SketchData) => findRegions(curvesFromSketch(data)).reduce((s, r) => s + r.area, 0);
function solved(data: SketchData | null) {
  expect(data).not.toBeNull();
  const result = solver.solve(data!);
  expect(result.ok, `conflicting: ${result.conflicting.join(',')}`).toBe(true);
  return result;
}

/** Axis-aligned rectangle 0..40 × 0..20 with H/V constraints. */
function rect(): SketchData {
  const s = emptySketch('xy');
  s.points.push({ id: 'p1', x: 0, y: 0 }, { id: 'p2', x: 40, y: 0 }, { id: 'p3', x: 40, y: 20 }, { id: 'p4', x: 0, y: 20 });
  s.entities.push(
    { id: 'l1', kind: 'line', p1: 'p1', p2: 'p2' },
    { id: 'l2', kind: 'line', p1: 'p2', p2: 'p3' },
    { id: 'l3', kind: 'line', p1: 'p3', p2: 'p4' },
    { id: 'l4', kind: 'line', p1: 'p4', p2: 'p1' },
  );
  s.constraints.push(
    { id: 'c1', kind: 'horizontal', line: 'l1' },
    { id: 'c2', kind: 'vertical', line: 'l2' },
    { id: 'c3', kind: 'horizontal', line: 'l3' },
    { id: 'c4', kind: 'vertical', line: 'l4' },
  );
  return s;
}

describe('creation tools', () => {
  it('centre rectangle is symmetric about its centre and keeps 4 DOF', () => {
    const result = solved(centerRectangle(emptySketch('xy'), free([10, 5]), [16, 9]));
    expect(result.dof).toBe(4);
    expect(area(result.data)).toBeCloseTo(12 * 8, 6);
  });

  it('polygon: regular hexagon inscribed in a construction circle', () => {
    const result = solved(polygon(emptySketch('xy'), { id: 'o', pos: [0, 0] }, [10, 0], 6));
    expect(result.dof).toBe(2); // radius and rotation (centre on the origin)
    expect(area(result.data)).toBeCloseTo(((3 * Math.sqrt(3)) / 2) * 100, 6);
  });

  it('slot: two tangent arcs and lines, 5 DOF', () => {
    const result = solved(slot(emptySketch('xy'), free([0, 0]), free([30, 0]), 10));
    expect(result.dof).toBe(5);
    expect(area(result.data)).toBeCloseTo(30 * 10 + Math.PI * 25, 4);
  });

  it('tangent arc continues a line smoothly', () => {
    const arc = tangentArc([10, 0], [1, 0], [10, 20])!;
    expect(arc.center[0]).toBeCloseTo(10);
    expect(arc.center[1]).toBeCloseTo(10);
    expect(arc.radius).toBeCloseTo(10);
    expect(arc.ccw).toBe(true);
    expect(tangentArc([0, 0], [1, 0], [5, 0])).toBeNull();
  });

  it('tangent direction at line and arc ends', () => {
    const s = rect();
    expect(tangentAt(s, 'l1', 'p2')).toEqual([1, 0]);
    expect(tangentAt(s, 'l1', 'p1')).toEqual([-1, 0]);
  });

  it('centre arc in both directions', () => {
    const ccw = centerArc(emptySketch('xy'), free([0, 0]), free([10, 0]), [0, 10], true)!;
    const cw = centerArc(emptySketch('xy'), free([0, 0]), free([10, 0]), [0, 10], false)!;
    const arcOf = (s: SketchData) => s.entities.find((e) => e.kind === 'arc')!;
    expect(at(ccw, (arcOf(ccw) as { start: string }).start)).toEqual([10, 0]);
    expect(at(cw, (arcOf(cw) as { end: string }).end)).toEqual([10, 0]);
  });
});

describe('modify tools', () => {
  it('2D fillet rounds a rectangle corner tangentially with a radius dimension', () => {
    const result = solved(fillet(rect(), 'p2', 5));
    expect(result.data.entities.filter((e) => e.kind === 'arc')).toHaveLength(1);
    expect(result.data.points.some((p) => p.id === 'p2')).toBe(false);
    expect(result.data.dimensions.at(-1)).toMatchObject({ kind: 'radius', value: 5 });
    expect(area(result.data)).toBeCloseTo(800 - (25 - (Math.PI * 25) / 4), 6);
    expect(fillet(rect(), 'p2', 30)).toBeNull(); // larger than the short side
  });

  it('2D fillet on all four corners stays tangent everywhere', () => {
    let s: SketchData | null = rect();
    for (const corner of ['p1', 'p2', 'p3', 'p4']) s = solved(fillet(s!, corner, 4)).data;
    expect(area(s!)).toBeCloseTo(800 - 4 * (16 - (Math.PI * 16) / 4), 6);
    // Changing the radius dimensions keeps the arcs tangent: every arc still spans exactly 90°
    // (the rectangle itself has no dimensions and may change size).
    let resized = s!;
    for (const id of resized.dimensions.map((d) => d.id)) {
      resized = solved({ ...resized, dimensions: resized.dimensions.map((d) => (d.id === id ? { ...d, value: 6 } : d)) }).data;
    }
    for (const e of resized.entities) {
      if (e.kind !== 'arc') continue;
      const { a0, a1 } = arcAngles(resized, e);
      expect(a1 - a0).toBeCloseTo(Math.PI / 2, 6);
      expect(e.radius).toBeCloseTo(6, 6);
    }
  });

  it('2D chamfer cuts a corner', () => {
    const result = solved(chamfer(rect(), 'p3', 4));
    expect(area(result.data)).toBeCloseTo(800 - 8, 6);
  });

  it('trim removes the end of a line beyond a crossing line', () => {
    const s = rect();
    // Vertical line x = 30 from y = -10 to 30 crossing top and bottom.
    s.points.push({ id: 'p5', x: 30, y: -10 }, { id: 'p6', x: 30, y: 30 });
    s.entities.push({ id: 'l5', kind: 'line', p1: 'p5', p2: 'p6' });
    const t1 = solved(trim(s, 'l5', [30, 25])).data; // remove the piece above the rectangle
    const t2 = solved(trim(t1, 'l5', [30, -5])).data; // and below
    const l5 = t2.entities.find((e) => e.id === 'l5')!;
    expect(l5.kind).toBe('line');
    const ends = [at(t2, (l5 as { p1: string }).p1), at(t2, (l5 as { p2: string }).p2)].map((p) => p[1]).sort((a, b) => a - b);
    expect(ends).toEqual([0, 20]);
    // Trimming the rectangle's right part of the top edge splits nothing: it ends at x = 30.
    const t3 = solved(trim(t2, 'l3', [35, 20])).data;
    expect(t3.entities.find((e) => e.id === 'l3')).toBeDefined();
  });

  it('trim in the middle of a line splits it into two collinear lines', () => {
    const s = rect();
    s.points.push({ id: 'p5', x: 10, y: -5 }, { id: 'p6', x: 10, y: 5 }, { id: 'p7', x: 20, y: -5 }, { id: 'p8', x: 20, y: 5 });
    s.entities.push({ id: 'l5', kind: 'line', p1: 'p5', p2: 'p6' }, { id: 'l6', kind: 'line', p1: 'p7', p2: 'p8' });
    const result = solved(trim(s, 'l1', [15, 0])).data;
    expect(result.entities).toHaveLength(7);
    expect(result.constraints.some((c) => c.kind === 'collinear')).toBe(true);
  });

  it('trim a circle cut by a line leaves an arc', () => {
    const s = emptySketch('xy');
    s.points.push({ id: 'p1', x: 0, y: 0 }, { id: 'p2', x: -20, y: 5 }, { id: 'p3', x: 20, y: 5 });
    s.entities.push({ id: 'e1', kind: 'circle', center: 'p1', radius: 10 }, { id: 'e2', kind: 'line', p1: 'p2', p2: 'p3' });
    const result = solved(trim(s, 'e1', [0, 10])).data;
    expect(result.entities.find((e) => e.id === 'e1')!.kind).toBe('arc');
  });

  it('trim without cuts deletes the curve', () => {
    const s = rect();
    s.points.push({ id: 'p5', x: 100, y: 100 });
    s.entities.push({ id: 'e9', kind: 'circle', center: 'p5', radius: 3 });
    expect(trim(s, 'e9', [103, 100])!.entities.some((e) => e.id === 'e9')).toBe(false);
  });

  it('extend a line to the next curve', () => {
    const s = rect();
    s.points.push({ id: 'p5', x: 10, y: 5 }, { id: 'p6', x: 10, y: 15 });
    s.entities.push({ id: 'l5', kind: 'line', p1: 'p5', p2: 'p6' });
    const result = solved(extend(s, 'l5', [10, 14])).data;
    expect(at(result, 'p6')[1]).toBeCloseTo(20);
    expect(extend(rect(), 'l1', [39, 0])).toBeNull(); // connected end
  });

  it('offset a closed rectangle outwards', () => {
    const s = rect();
    const result = solved(offset(s, ['l1', 'l2', 'l3', 'l4'], [45, 10])).data;
    expect(area(result)).toBeCloseTo(50 * 30, 6); // ring 700 + inner rectangle 800
    expect(result.constraints.filter((c) => c.kind === 'parallel')).toHaveLength(4);
  });

  it('offset a circle', () => {
    const s = emptySketch('xy');
    s.entities.push({ id: 'e1', kind: 'circle', center: 'o', radius: 10 });
    const result = offset(s, ['e1'], [0, 7])!;
    expect(result.entities.at(-1)).toMatchObject({ kind: 'circle', center: 'o', radius: 7 });
  });

  it('offset of a filleted corner keeps it tangent', () => {
    const s = fillet(rect(), 'p2', 5)!;
    const ids = s.entities.map((e) => e.id);
    const result = solved(offset(s, ids, [20, 2])).data; // 2 mm inwards
    const arcs = result.entities.filter((e) => e.kind === 'arc');
    expect(arcs).toHaveLength(2);
    expect(arcs.map((a) => (a as { radius: number }).radius).sort()).toEqual([3, 5]);
    expect(offset(s, ids, [20, 10])).toBeNull(); // r = 5 − 10 < 0
  });

  it('move, copy, rotate', () => {
    const s = emptySketch('xy');
    s.points.push({ id: 'p1', x: 10, y: 0 });
    s.entities.push({ id: 'e1', kind: 'circle', center: 'p1', radius: 2 });
    expect(at(move(s, ['e1'], [5, 5])!, 'p1')).toEqual([15, 5]);
    const r = rotate(s, ['e1'], [0, 0], Math.PI / 2)!;
    expect(at(r, 'p1')[0]).toBeCloseTo(0);
    expect(at(r, 'p1')[1]).toBeCloseTo(10);
    expect(copy(s, ['e1'], [0, 10])!.entities).toHaveLength(2);
  });

  it('copy keeps internal constraints', () => {
    const result = solved(copy(rect(), ['l1', 'l2', 'l3', 'l4'], [100, 0]));
    expect(result.data.constraints).toHaveLength(8);
    expect(area(result.data)).toBeCloseTo(1600, 6);
  });

  it('rectangular and circular patterns', () => {
    const s = emptySketch('xy');
    s.points.push({ id: 'p1', x: 10, y: 0 });
    s.entities.push({ id: 'e1', kind: 'circle', center: 'p1', radius: 2 });
    expect(rectangularPattern(s, ['e1'], { count1: 3, spacing1: 10, count2: 2, spacing2: 10 })!.entities).toHaveLength(6);
    const polar = circularPattern(s, ['e1'], [0, 0], 4, 360)!;
    expect(polar.entities).toHaveLength(4);
    const centres = polar.points.filter((p) => p.id !== 'o').map((p) => [Math.round(p.x) + 0, Math.round(p.y) + 0]);
    expect(centres).toEqual(expect.arrayContaining([[10, 0], [0, 10], [-10, 0], [0, -10]]));
  });

  it('mirror is associative through symmetry constraints', () => {
    const s = rect();
    s.points.push({ id: 'm1', x: 50, y: -10 }, { id: 'm2', x: 50, y: 30 });
    s.entities.push({ id: 'ax', kind: 'line', p1: 'm1', p2: 'm2', construction: true });
    s.constraints.push({ id: 'c9', kind: 'vertical', line: 'ax' });
    const result = solved(mirror(s, ['l1', 'l2', 'l3', 'l4'], 'ax'));
    expect(result.data.constraints.filter((c) => c.kind === 'symmetric')).toHaveLength(4);
    expect(area(result.data)).toBeCloseTo(1600, 6);
    // Moving the original drags the mirror image along.
    const dragged = solver.solve(result.data, { point: 'p1', x: -5, y: 0 });
    expect(dragged.ok).toBe(true);
  });

  it('projects edges as fixed lines, arcs and circles', () => {
    const line = solved(project(emptySketch('xy'), [[0, 0], [5, 0], [10, 0]]));
    expect(line.data.entities).toEqual([expect.objectContaining({ kind: 'line' })]);
    const ring = Array.from({ length: 33 }, (_, i): P2 => [5 + 4 * Math.cos((i * Math.PI) / 16), 4 * Math.sin((i * Math.PI) / 16)]);
    const circle = solved(project(emptySketch('xy'), ring));
    expect(circle.data.entities).toEqual([expect.objectContaining({ kind: 'circle', radius: expect.closeTo(4, 6) })]);
    expect(circle.dof).toBe(0);
    const half = ring.slice(0, 17);
    const arc = solved(project(emptySketch('xy'), half));
    expect(arc.data.entities[0]!.kind).toBe('arc');
    expect(arc.dof).toBe(0);
  });
});
