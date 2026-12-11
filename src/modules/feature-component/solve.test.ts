import { describe, expect, it } from 'vitest';
import type { ConstraintParams } from './params';
import { constraintProblem, sideFromWorld, solve, type SolverComponent } from './solve';
import { applyDirection, applyPoint, dot, eulerFromMatrix, rotationMatrix, sub, type V3 } from './transform';

const close = (a: V3, b: V3, digits = 6) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, digits));

describe('placement maths', () => {
  it('turns Euler angles into a matrix and back', () => {
    for (const r of [[20, 30, 40], [-170, 10, 95], [0, 90, 30], [180, 0, 0]] as V3[]) {
      const back = eulerFromMatrix(rotationMatrix(r));
      const m1 = rotationMatrix(r);
      const m2 = rotationMatrix(back);
      m1.forEach((row, i) => close(row, m2[i]!));
    }
    // X first, then Z: the X axis stays on X after the X turn and then goes to Y.
    close(applyDirection({ position: [0, 0, 0], rotation: [90, 0, 90] }, [1, 0, 0]), [0, 1, 0]);
  });
});

describe('assembly solver', () => {
  // A 10 mm cube component: bottom face at z = 0 (normal −Z), top at z = 10, a hole along Z at (5, 5).
  const bottom = { type: 'plane' as const, point: [5, 5, 0] as V3, normal: [0, 0, -1] as V3 };
  const side = { type: 'plane' as const, point: [0, 5, 5] as V3, normal: [-1, 0, 0] as V3 };
  const hole = { type: 'axis' as const, point: [5, 5, 5] as V3, dir: [0, 0, 1] as V3 };
  const cube = (placement: SolverComponent['placement'], grounded = false): SolverComponent => ({ id: 'c', placement, grounded });
  const constraint = (over: Partial<ConstraintParams>): ConstraintParams => ({
    kind: 'mate',
    a: { component: null, geometry: { type: 'plane', point: [0, 0, 10], normal: [0, 0, 1] } },
    b: { component: 'c', geometry: bottom },
    offset: 0,
    angle: 90,
    ...over,
  });

  it('mates a face onto a plane from any start, even pointing the wrong way', () => {
    for (const rotation of [[20, 30, 40], [0, 0, 0], [180, 0, 0], [90, 0, 0]] as V3[]) {
      const result = solve([cube({ position: [30, 5, 7], rotation })], [constraint({})]);
      expect(result.ok).toBe(true);
      const p = result.placements.get('c')!;
      close(applyDirection(p, bottom.normal), [0, 0, -1]);
      expect(applyPoint(p, bottom.point)[2]).toBeCloseTo(10, 6);
    }
  });

  it('keeps an offset and supports flush', () => {
    const mate = solve([cube({ position: [0, 0, 0], rotation: [0, 0, 0] })], [constraint({ offset: 2 })]).placements.get('c')!;
    expect(applyPoint(mate, bottom.point)[2]).toBeCloseTo(12, 6);
    const flush = solve([cube({ position: [0, 0, 0], rotation: [0, 0, 0] })], [constraint({ kind: 'flush', b: { component: 'c', geometry: { ...bottom, normal: [0, 0, -1] } } })]);
    expect(flush.ok).toBe(true);
    close(applyDirection(flush.placements.get('c')!, bottom.normal), [0, 0, 1]);
  });

  it('puts a peg in a hole and fixes all six degrees of freedom with three constraints', () => {
    const constraints: ConstraintParams[] = [
      constraint({}),
      constraint({ a: { component: null, geometry: { type: 'axis', point: [40, 20, 0], dir: [0, 0, 1] } }, b: { component: 'c', geometry: hole } }),
      constraint({ kind: 'flush', a: { component: null, geometry: { type: 'plane', point: [35, 0, 0], normal: [-1, 0, 0] } }, b: { component: 'c', geometry: side } }),
    ];
    const result = solve([cube({ position: [3, -8, 2], rotation: [10, -20, 35] })], constraints);
    expect(result.ok).toBe(true);
    const p = result.placements.get('c')!;
    close(applyPoint(p, hole.point), [40, 20, 15], 5);
    close(applyPoint(p, [0, 0, 0]), [35, 15, 10], 5);
    close(p.rotation, [0, 0, 0], 5);
  });

  it('sets an angle, moves nothing grounded, and reports what cannot work', () => {
    const angled = solve([cube({ position: [0, 0, 0], rotation: [0, 0, 0] })], [constraint({ kind: 'angle', angle: 30, b: { component: 'c', geometry: { ...bottom, normal: [0, 0, 1] } } })]);
    expect(angled.ok).toBe(true);
    expect(dot(applyDirection(angled.placements.get('c')!, [0, 0, 1]), [0, 0, 1])).toBeCloseTo(Math.cos(Math.PI / 6), 6);
    const grounded = solve([cube({ position: [1, 2, 3], rotation: [0, 0, 0] }, true)], [constraint({})]);
    expect(grounded.placements.get('c')).toEqual({ position: [1, 2, 3], rotation: [0, 0, 0] });
    expect(grounded.ok).toBe(false);
    expect(constraintProblem(constraint({ b: { component: 'c', geometry: hole } }))).toBe('mixed-geometry');
    expect(constraintProblem(constraint({ a: { component: 'c', geometry: bottom } }))).toBe('same-component');
  });

  it('moves two free components that are mated to each other', () => {
    const two: SolverComponent[] = [
      { id: 'a', placement: { position: [0, 0, 0], rotation: [0, 0, 0] }, grounded: true },
      { id: 'b', placement: { position: [50, 50, 50], rotation: [45, 45, 0] }, grounded: false },
    ];
    const top = { type: 'plane' as const, point: [5, 5, 10] as V3, normal: [0, 0, 1] as V3 };
    const result = solve(two, [constraint({ a: { component: 'a', geometry: top }, b: { component: 'b', geometry: bottom } })]);
    expect(result.ok).toBe(true);
    expect(applyPoint(result.placements.get('b')!, bottom.point)[2]).toBeCloseTo(10, 6);
  });

  it('stores picked world geometry in component coordinates', () => {
    const placement = { position: [10, 0, 0] as V3, rotation: [0, 0, 90] as V3 };
    const s = sideFromWorld({ id: 'c', placement }, { type: 'plane', point: applyPoint(placement, [1, 2, 3]), normal: applyDirection(placement, [0, 1, 0]) });
    expect(s.geometry.type).toBe('plane');
    close(s.geometry.point, [1, 2, 3]);
    close((s.geometry as { normal: V3 }).normal, [0, 1, 0]);
    close(sub(applyPoint(placement, [0, 0, 0]), [10, 0, 0]), [0, 0, 0]);
  });
});
