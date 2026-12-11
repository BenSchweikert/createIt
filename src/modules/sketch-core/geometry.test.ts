import { describe, expect, it } from 'vitest';
import { emptySketch } from '@core/api';
import { arcThrough, circleThrough, hitTest, measure, nextId } from './geometry';

describe('sketch geometry helpers', () => {
  it('finds the circle through three points', () => {
    const c = circleThrough([10, 0], [0, 10], [-10, 0])!;
    expect(c.center[0]).toBeCloseTo(0);
    expect(c.center[1]).toBeCloseTo(0);
    expect(c.radius).toBeCloseTo(10);
    expect(circleThrough([0, 0], [1, 1], [2, 2])).toBeNull();
  });

  it('tells the arc direction from the point it passes through', () => {
    expect(arcThrough([10, 0], [-10, 0], [0, 10])!.ccw).toBe(true);
    expect(arcThrough([10, 0], [-10, 0], [0, -10])!.ccw).toBe(false);
  });

  it('prefers points over curves and respects the tolerance', () => {
    const s = emptySketch('xy');
    s.points.push({ id: 'p1', x: 10, y: 0 });
    s.entities.push({ id: 'e1', kind: 'line', p1: 'o', p2: 'p1' });
    expect(hitTest(s, [9.6, 0.2], 1)).toEqual({ kind: 'point', id: 'p1' });
    expect(hitTest(s, [5, 0.5], 1)).toEqual({ kind: 'entity', id: 'e1' });
    expect(hitTest(s, [5, 3], 1)).toBeNull();
    expect(hitTest(s, [9.6, 0.2], 1, (h) => h.kind === 'entity')).toEqual({ kind: 'entity', id: 'e1' });
  });

  it('measures signed horizontal distances and diameters', () => {
    const s = emptySketch('xy');
    s.points.push({ id: 'p1', x: -4, y: 3 });
    s.entities.push({ id: 'k', kind: 'circle', center: 'p1', radius: 2.5 });
    expect(measure(s, { id: 'd0', kind: 'horizontal', a: 'o', b: 'p1', value: 0, offset: [0, 0] })).toBe(-4);
    expect(measure(s, { id: 'd1', kind: 'distance', a: 'o', b: 'p1', value: 0, offset: [0, 0] })).toBe(5);
    expect(measure(s, { id: 'd2', kind: 'diameter', curve: 'k', value: 0, offset: [0, 0] })).toBe(5);
  });

  it('numbers new ids after the highest existing one', () => {
    expect(nextId(['p1', 'p3', 'o', 'x9'], 'p')).toBe('p4');
    expect(nextId([], 'd', 0)).toBe('d0');
  });
});
