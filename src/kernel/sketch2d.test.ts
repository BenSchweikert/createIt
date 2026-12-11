import { describe, expect, it } from 'vitest';
import type { P2, SketchData } from '../core/sketch';
import { findRegions, pathFromSketch, regionAt, reversePath, type Curve2D } from './sketch2d';

const line = (a: P2, b: P2): Curve2D => ({ kind: 'line', a, b });
const circle = (c: P2, r: number): Curve2D => ({ kind: 'circle', c, r });
const rect = (x0: number, y0: number, x1: number, y1: number): Curve2D[] => [
  line([x0, y0], [x1, y0]),
  line([x1, y0], [x1, y1]),
  line([x1, y1], [x0, y1]),
  line([x0, y1], [x0, y0]),
];
const areas = (curves: Curve2D[]) =>
  findRegions(curves)
    .map((r) => Math.round(r.area * 100) / 100)
    .sort((a, b) => a - b);

describe('findRegions', () => {
  it('finds the inside of a rectangle', () => {
    const regions = findRegions(rect(0, 0, 40, 20));
    expect(regions).toHaveLength(1);
    expect(regions[0]!.area).toBeCloseTo(800);
    expect(regionAt(regions, regions[0]!.sample)).toBe(regions[0]);
  });

  it('treats a circle inside a rectangle as a hole, and the circle itself as a second region', () => {
    const regions = findRegions([...rect(0, 0, 40, 20), circle([10, 10], 5)]);
    expect(areas([...rect(0, 0, 40, 20), circle([10, 10], 5)])).toEqual([Math.round(Math.PI * 25 * 100) / 100, Math.round((800 - Math.PI * 25) * 100) / 100]);
    const plate = regions.find((r) => r.holes.length === 1)!;
    expect(regionAt(regions, [10, 10])!.area).toBeCloseTo(Math.PI * 25, 1);
    expect(regionAt(regions, [30, 10])).toBe(plate);
  });

  it('splits overlapping rectangles into three regions', () => {
    expect(areas([...rect(0, 0, 20, 20), ...rect(10, 10, 30, 30)])).toEqual([100, 300, 300]);
  });

  it('splits a rectangle at a T-junction line', () => {
    expect(areas([...rect(0, 0, 40, 20), line([10, 0], [10, 20])])).toEqual([200, 600]);
  });

  it('ignores dangling lines and open chains', () => {
    expect(areas([...rect(0, 0, 10, 10), line([10, 10], [20, 20]), line([30, 0], [40, 0])])).toEqual([100]);
    expect(findRegions([line([0, 0], [10, 0]), line([10, 0], [10, 10])])).toEqual([]);
  });

  it('cuts a rectangle with a crossing circle', () => {
    // Circle centred on the right edge: half inside, half outside.
    const result = areas([...rect(0, 0, 20, 20), circle([20, 10], 5)]);
    const half = (Math.PI * 25) / 2;
    expect(result).toEqual([half, half, 400 - half].map((v) => Math.round(v * 100) / 100).sort((a, b) => a - b));
  });

  it('builds a slot from lines and arcs', () => {
    const slot: Curve2D[] = [
      line([0, -5], [20, -5]),
      { kind: 'arc', c: [20, 0], r: 5, a0: -Math.PI / 2, a1: Math.PI / 2 },
      line([20, 5], [0, 5]),
      { kind: 'arc', c: [0, 0], r: 5, a0: Math.PI / 2, a1: (3 * Math.PI) / 2 },
    ];
    const regions = findRegions(slot);
    expect(regions).toHaveLength(1);
    expect(regions[0]!.area).toBeCloseTo(200 + Math.PI * 25, 1);
  });

  it('nests islands only in the smallest surrounding face', () => {
    const curves = [...rect(0, 0, 100, 100), ...rect(10, 10, 90, 90), circle([50, 50], 10)];
    const regions = findRegions(curves);
    expect(regions).toHaveLength(3);
    const frame = regionAt(regions, [5, 5])!;
    const inner = regionAt(regions, [20, 20])!;
    expect(frame.holes).toHaveLength(1);
    expect(inner.holes).toHaveLength(1);
    expect(frame.area).toBeCloseTo(10000 - 6400);
    expect(inner.area).toBeCloseTo(6400 - Math.PI * 100, 0);
  });

  it('places the sample point inside the region and outside its holes', () => {
    const regions = findRegions([circle([0, 0], 20), circle([0, 0], 10)]);
    const ring = regions.find((r) => r.holes.length === 1)!;
    expect(Math.hypot(...ring.sample)).toBeGreaterThan(10);
    expect(Math.hypot(...ring.sample)).toBeLessThan(20);
  });
});

describe('sweep path', () => {
  const sketch = (entities: SketchData['entities'], points: [string, number, number][]): SketchData => ({
    plane: 'xy',
    points: points.map(([id, x, y]) => ({ id, x, y })),
    entities,
    constraints: [],
    dimensions: [],
  });
  const pts: [string, number, number][] = [
    ['a', 0, 0],
    ['b', 10, 0],
    ['c', 10, 10],
    ['m', 0, 10],
  ];

  it('orders lines and arcs into one chain from an open end', () => {
    const chain = pathFromSketch(
      sketch(
        [
          { id: 'arc', kind: 'arc', center: 'm', start: 'a', end: 'c', radius: 10 },
          { id: 'l1', kind: 'line', p1: 'b', p2: 'a' },
          { id: 'k', kind: 'line', p1: 'a', p2: 'm', construction: true },
        ],
        pts,
      ),
    );
    // Starts at an open end (c), each edge begins where the previous one ended.
    const ends = (e: (typeof chain)[number]) => (e.kind === 'circle' ? [] : [e.from, e.to]);
    expect(chain.map((e) => e.kind)).toEqual(['arc', 'line']);
    expect(chain.map(ends)).toEqual([
      [[10, 10], [0, 0]],
      [[0, 0], [10, 0]],
    ]);
    expect(reversePath(chain).map(ends)).toEqual([
      [[10, 0], [0, 0]],
      [[0, 0], [10, 10]],
    ]);
  });

  it('rejects branches and separate pieces', () => {
    const lines = (pairs: [string, string][]) => pairs.map(([p1, p2], i) => ({ id: `l${i}`, kind: 'line' as const, p1, p2 }));
    expect(() => pathFromSketch(sketch(lines([['a', 'b'], ['a', 'c'], ['a', 'm']]), pts))).toThrow(/branches/);
    expect(() => pathFromSketch(sketch(lines([['a', 'b'], ['c', 'm']]), pts))).toThrow(/several pieces/);
    expect(() => pathFromSketch(sketch([], pts))).toThrow(/no lines/);
  });
});
