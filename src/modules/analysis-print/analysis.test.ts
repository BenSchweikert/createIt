import { describe, expect, it } from 'vitest';
import type { BodyMesh } from '@core/api';
import { bedLevel, classAreas, extent, OVERHANG, overhangClasses, THICKNESS, thicknessClasses, wallThickness } from './analysis';

type V = [number, number, number];

/** Mesh from triangles (each with its own vertices); normals from the given winding (ccw = outward). */
function mesh(triangles: [V, V, V][], id = 'b'): BodyMesh {
  const positions: number[] = [];
  const normals: number[] = [];
  for (const [a, b, c] of triangles) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!];
    const l = Math.hypot(...n);
    for (const p of [a, b, c]) {
      positions.push(...p);
      normals.push(n[0]! / l, n[1]! / l, n[2]! / l);
    }
  }
  return {
    id,
    name: id,
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: Uint32Array.from(positions.map((_, i) => i).slice(0, positions.length / 3)),
    edges: new Float32Array(),
    edgeGroups: [],
    volume: 0,
    faces: [],
  };
}

/** Axis-aligned box as 12 outward-wound triangles (order: -z, +z, -y, +y, -x, +x). */
function box(min: V, max: V): [V, V, V][] {
  const [x0, y0, z0] = min;
  const [x1, y1, z1] = max;
  const quad = (a: V, b: V, c: V, d: V): [V, V, V][] => [
    [a, b, c],
    [a, c, d],
  ];
  return [
    ...quad([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]),
    ...quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]),
    ...quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]),
    ...quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]),
    ...quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]),
    ...quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]),
  ];
}

describe('overhang', () => {
  it('marks the bed face and the underside of a floating block', () => {
    const body = mesh([...box([0, 0, 0], [10, 10, 10]), ...box([20, 0, 5], [30, 10, 8])]);
    const classes = overhangClasses(body, 45, bedLevel([body]));
    expect([...classes.slice(0, 2)]).toEqual([OVERHANG.bed, OVERHANG.bed]);
    expect([...classes.slice(2, 12)].every((c) => c === OVERHANG.fine)).toBe(true);
    expect([...classes.slice(12, 14)]).toEqual([OVERHANG.overhang, OVERHANG.overhang]);
    const areas = classAreas(body, classes, 3);
    expect(areas[OVERHANG.bed]).toBeCloseTo(100);
    expect(areas[OVERHANG.overhang]).toBeCloseTo(100);
  });

  it('uses the angle from vertical: a face 30° from vertical is fine at 45°, an overhang at 20°', () => {
    // Plane through the x axis tilted 30° from vertical, facing down: normal (0, 0.87, -0.5).
    const c = Math.cos(Math.PI / 6);
    const body = mesh([
      [
        [0, 0, 0],
        [0, 5, 10 * c],
        [10, 0, 0],
      ],
    ]);
    expect(overhangClasses(body, 45, -100)[0]).toBe(OVERHANG.fine);
    expect(overhangClasses(body, 20, -100)[0]).toBe(OVERHANG.overhang);
  });
});

describe('wall thickness', () => {
  it('measures the plate thickness on the large faces and the length across the edges', () => {
    const body = mesh(box([0, 0, 0], [20, 10, 0.5]));
    const d = wallThickness(body);
    expect(d[0]).toBeCloseTo(0.5, 5); // bottom
    expect(d[2]).toBeCloseTo(0.5, 5); // top
    expect(d[4]).toBeCloseTo(10, 5); // -y side: across the plate
    expect(d[8]).toBeCloseTo(20, 5); // -x side
    const classes = thicknessClasses(d, 0.8, 0.4);
    expect(classes[0]).toBe(THICKNESS.thin);
    expect(classes[8]).toBe(THICKNESS.fine);
    expect(thicknessClasses(Float32Array.of(0.3, 0.6, 1), 0.8, 0.4)).toEqual(Uint8Array.of(2, 1, 0));
  });

  it('measures the wall of a hollow box, not the cavity', () => {
    // Outer 20³ box with an inner cavity 1 mm from each side (inner faces point inwards).
    const outer = box([0, 0, 0], [20, 20, 20]);
    const inner = box([1, 1, 1], [19, 19, 19]).map(([a, b, c]) => [a, c, b] as [V, V, V]);
    const d = wallThickness(mesh([...outer, ...inner]));
    for (const v of d) expect(v).toBeCloseTo(1, 5);
  });
});

it('extent of all bodies', () => {
  expect(extent([mesh(box([-5, 0, 2], [5, 3, 4]))])).toEqual([10, 3, 2]);
  expect(extent([])).toBeNull();
});
