import { beforeAll, describe, expect, it } from 'vitest';
import { emptySketch, type SketchData } from '@core/api';
import { loadSolver, type Solver } from './solver';

let solver: Solver;
beforeAll(async () => {
  solver = await loadSolver();
});

/** Rectangle with one corner on the origin, slightly skewed, with H/V constraints. */
function rectangle(): SketchData {
  const s = emptySketch('xy');
  s.points.push({ id: 'p2', x: 38, y: 1 }, { id: 'p3', x: 41, y: 22 }, { id: 'p4', x: 2, y: 19 });
  s.entities.push(
    { id: 'l1', kind: 'line', p1: 'o', p2: 'p2' },
    { id: 'l2', kind: 'line', p1: 'p2', p2: 'p3' },
    { id: 'l3', kind: 'line', p1: 'p3', p2: 'p4' },
    { id: 'l4', kind: 'line', p1: 'p4', p2: 'o' },
  );
  s.constraints.push(
    { id: 'c1', kind: 'horizontal', line: 'l1' },
    { id: 'c2', kind: 'vertical', line: 'l2' },
    { id: 'c3', kind: 'horizontal', line: 'l3' },
    { id: 'c4', kind: 'vertical', line: 'l4' },
  );
  return s;
}

const point = (data: SketchData, id: string) => {
  const p = data.points.find((q) => q.id === id)!;
  return [Math.round(p.x * 1e6) / 1e6, Math.round(p.y * 1e6) / 1e6];
};

describe('sketch solver', () => {
  it('straightens a rectangle and reports two open degrees of freedom', () => {
    const r = solver.solve(rectangle());
    expect(r.ok).toBe(true);
    expect(r.dof).toBe(2);
    const [x2, y2] = point(r.data, 'p2');
    expect(y2).toBeCloseTo(0);
    expect(point(r.data, 'p3')[0]).toBeCloseTo(x2!);
  });

  it('is fully constrained with width and height', () => {
    const s = rectangle();
    s.dimensions.push(
      { id: 'd0', kind: 'distance', a: 'o', b: 'p2', value: 40, offset: [0, -5] },
      { id: 'd1', kind: 'distance', a: 'p2', b: 'p3', value: 20, offset: [5, 0] },
    );
    const r = solver.solve(s);
    expect(r.ok).toBe(true);
    expect(r.dof).toBe(0);
    expect(point(r.data, 'p3')).toEqual([40, 20]);
  });

  it('reports a conflicting dimension', () => {
    const s = rectangle();
    s.dimensions.push(
      { id: 'd0', kind: 'distance', a: 'o', b: 'p2', value: 40, offset: [0, 0] },
      { id: 'd1', kind: 'distance', a: 'p4', b: 'p3', value: 30, offset: [0, 0] },
    );
    const r = solver.solve(s);
    expect(r.ok).toBe(false);
    expect(r.conflicting).toEqual(expect.arrayContaining(['d0', 'd1']));
  });

  it('treats a redundant dimension as over-constraining', () => {
    const s = rectangle();
    s.dimensions.push(
      { id: 'd0', kind: 'distance', a: 'o', b: 'p2', value: 40, offset: [0, 0] },
      { id: 'd1', kind: 'distance', a: 'p4', b: 'p3', value: 40, offset: [0, 0] },
    );
    expect(solver.solve(s).ok).toBe(false);
  });

  it('ignores driven dimensions', () => {
    const s = rectangle();
    s.dimensions.push({ id: 'd0', kind: 'distance', a: 'o', b: 'p2', value: 99, driven: true, offset: [0, 0] });
    const r = solver.solve(s);
    expect(r.ok).toBe(true);
    expect(r.dof).toBe(2);
  });

  it('solves circle diameters and horizontal distances', () => {
    const s = emptySketch('xy');
    s.points.push({ id: 'c', x: 12, y: 3 });
    s.entities.push({ id: 'k', kind: 'circle', center: 'c', radius: 4 });
    s.dimensions.push(
      { id: 'd0', kind: 'diameter', curve: 'k', value: 10, offset: [0, 0] },
      { id: 'd1', kind: 'horizontal', a: 'o', b: 'c', value: 15, offset: [0, 0] },
      { id: 'd2', kind: 'vertical', a: 'o', b: 'c', value: 5, offset: [0, 0] },
    );
    const r = solver.solve(s);
    expect(r.ok).toBe(true);
    expect(r.dof).toBe(0);
    expect(point(r.data, 'c')).toEqual([15, 5]);
    expect(r.data.entities[0]).toMatchObject({ radius: 5 });
  });

  it('keeps arc end points on the arc', () => {
    const s = emptySketch('xy');
    s.points.push({ id: 'c', x: 0, y: 0, fixed: true }, { id: 's', x: 10, y: 0 }, { id: 'e', x: 0, y: 9 });
    s.entities.push({ id: 'a', kind: 'arc', center: 'c', start: 's', end: 'e', radius: 10 });
    s.dimensions.push({ id: 'd0', kind: 'radius', curve: 'a', value: 8, offset: [0, 0] });
    const r = solver.solve(s);
    expect(r.ok).toBe(true);
    const [ex, ey] = point(r.data, 'e');
    expect(Math.hypot(ex!, ey!)).toBeCloseTo(8, 6);
  });

  it('drags an under-constrained point towards the cursor', () => {
    const r = solver.solve(rectangle(), { point: 'p3', x: 60, y: 30 });
    expect(r.ok).toBe(true);
    expect(point(r.data, 'p3')).toEqual([60, 30]);
    expect(point(r.data, 'p2')[1]).toBeCloseTo(0);
  });
});
