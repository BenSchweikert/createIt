/** Coil with the real OpenCascade kernel. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { FeatureInstance, TessellationOptions } from '../core/geometry';
import { createOcctKernel } from '../kernel/occt/OcctKernel';
import { GeometryEngine } from './engine';
import { workerModules } from './modules';

const display: TessellationOptions = { chordTolerance: 0.05, angularTolerance: 10 };
let engine: GeometryEngine;
beforeAll(async () => {
  engine = new GeometryEngine(await createOcctKernel(), workerModules);
});

const feat = (id: string, type: string, params: Record<string, unknown>): FeatureInstance => ({ id, type, version: 1, name: id, params });

/** XZ sketch (sketch x = X, sketch y = −Z): axis along the sketch y axis, a 2×2 square at x 9..11 or a circle r 1 at x 10. */
const profileSketch = (shape: 'square' | 'circle') =>
  feat('sk', 'sketch-core.sketch', {
    plane: 'xz',
    points: [
      { id: 'o', x: 0, y: 0, fixed: true },
      { id: 'a1', x: 0, y: 0 },
      { id: 'a2', x: 0, y: -20 },
      ...(shape === 'square'
        ? [
            { id: 'p1', x: 9, y: -1 },
            { id: 'p2', x: 11, y: -1 },
            { id: 'p3', x: 11, y: 1 },
            { id: 'p4', x: 9, y: 1 },
          ]
        : [{ id: 'c', x: 10, y: 0 }]),
    ],
    entities: [
      { id: 'axis', kind: 'line', p1: 'a1', p2: 'a2', construction: true },
      ...(shape === 'square'
        ? [
            { id: 'l1', kind: 'line', p1: 'p1', p2: 'p2' },
            { id: 'l2', kind: 'line', p1: 'p2', p2: 'p3' },
            { id: 'l3', kind: 'line', p1: 'p3', p2: 'p4' },
            { id: 'l4', kind: 'line', p1: 'p4', p2: 'p1' },
          ]
        : [{ id: 'k', kind: 'circle', center: 'c', radius: 1 }]),
    ],
    constraints: [],
    dimensions: [],
  });

function bbox(positions: Float32Array) {
  const min: number[] = [Infinity, Infinity, Infinity];
  const max: number[] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    min[i % 3] = Math.min(min[i % 3]!, positions[i]!);
    max[i % 3] = Math.max(max[i % 3]!, positions[i]!);
  }
  return { min: min as [number, number, number], max: max as [number, number, number] };
}

const coil = (over: Record<string, unknown> = {}) =>
  feat('coil', 'feature-coil.coil', {
    sketchId: 'sk',
    profiles: [[10, 0]],
    axis: 'axis',
    flip: false,
    method: 'pitchRevolution',
    pitch: 4,
    revolutions: 3,
    height: 12,
    rotation: 'right',
    operation: 'newBody',
    ...over,
  });

describe('coil', () => {
  it('turns a circle into a spring; volume = area × path of the centre (screw motion)', () => {
    const result = engine.regenerate([profileSketch('circle'), coil()], display);
    expect(result.errors).toEqual([]);
    expect(result.bodies[0]!.volume).toBeCloseTo(Math.PI * 1 * 2 * Math.PI * 10 * 3, -1);
    const box = bbox(result.bodies[0]!.positions);
    // Axis along +Z (sketch y = −Z, line from 0 to −20 → +Z); 3 turns × 4 mm plus the profile.
    expect(box.max[2] - box.min[2]).toBeCloseTo(12 + 2, 0);
    expect(box.max[0]).toBeCloseTo(11, 0);
  });

  it('a square profile, revolutions and height', () => {
    const result = engine.regenerate([profileSketch('square'), coil({ method: 'revolutionHeight', revolutions: 2, height: 6 })], display);
    expect(result.errors).toEqual([]);
    expect(result.bodies[0]!.volume).toBeCloseTo(4 * 2 * Math.PI * 10 * 2, -1);
  });

  it('flip moves the other way along the axis', () => {
    const result = engine.regenerate([profileSketch('circle'), coil({ flip: true })], display);
    expect(result.errors).toEqual([]);
    const box = bbox(result.bodies[0]!.positions);
    expect(box.max[2]).toBeCloseTo(1, 0);
    expect(box.min[2]).toBeCloseTo(-13, 0);
  });

  it('left-handed has the same volume', () => {
    const result = engine.regenerate([profileSketch('circle'), coil({ rotation: 'left' })], display);
    expect(result.errors).toEqual([]);
    expect(result.bodies[0]!.volume).toBeCloseTo(Math.PI * 2 * Math.PI * 10 * 3, -1);
  });

  it('reports a pitch smaller than the profile', () => {
    const result = engine.regenerate([profileSketch('circle'), coil({ pitch: 1.5 })], display);
    expect(result.errors[0]?.message).toMatch(/overlap/);
  });
});
