/** Sweep and loft with the real OpenCascade kernel. */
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
const circleSketch = (id: string, plane: unknown, r: number) =>
  feat(id, 'sketch-core.sketch', {
    plane,
    points: [{ id: 'o', x: 0, y: 0, fixed: true }, { id: 'c', x: 0, y: 0 }],
    entities: [{ id: 'k', kind: 'circle', center: 'c', radius: r }],
    constraints: [],
    dimensions: [],
  });

describe('sweep', () => {
  // Path on the XZ plane (sketch x = X, sketch y = −Z): up 30 along Z from the origin, then a quarter arc to +X.
  const path = feat('path', 'sketch-core.sketch', {
    plane: 'xz',
    points: [
      { id: 'o', x: 0, y: 0, fixed: true },
      { id: 'a', x: 0, y: -30 },
      { id: 'm', x: 20, y: -30 },
      { id: 'b', x: 20, y: -50 },
    ],
    entities: [
      { id: 'l', kind: 'line', p1: 'o', p2: 'a' },
      { id: 'arc', kind: 'arc', center: 'm', start: 'a', end: 'b', radius: 20 },
    ],
    constraints: [],
    dimensions: [],
  });

  it('sweeps a circle along a line and an arc (a bent pipe)', () => {
    const profile = circleSketch('prof', 'xy', 5);
    const sweep = feat('sw', 'feature-sweep.sweep', { sketchId: 'prof', profiles: [[0, 0]], pathSketchId: 'path', operation: 'newBody' });
    const result = engine.regenerate([profile, path, sweep], display);
    expect(result.errors).toEqual([]);
    // Pappus: straight 30 plus quarter torus with centre radius 20.
    expect(result.bodies[0]!.volume).toBeCloseTo(Math.PI * 25 * (30 + (Math.PI / 2) * 20), 0);
  });

  it('starts the path at the end near the profile, however the sketch lists it', () => {
    const entities = [...(path.params.entities as unknown[])].reverse();
    const listedBackwards = { ...path, params: { ...path.params, entities } };
    const sweep = feat('sw', 'feature-sweep.sweep', { sketchId: 'prof', profiles: [[0, 0]], pathSketchId: 'path', operation: 'newBody' });
    const result = engine.regenerate([circleSketch('prof', 'xy', 5), listedBackwards, sweep], display);
    expect(result.errors).toEqual([]);
    expect(result.bodies[0]!.volume).toBeCloseTo(Math.PI * 25 * (30 + (Math.PI / 2) * 20), 0);
  });

  it('reports a branching path', () => {
    const branched = { ...path, params: { ...path.params, entities: [...(path.params.entities as unknown[]), { id: 'x', kind: 'line', p1: 'a', p2: 'o2' }], points: [...(path.params.points as unknown[]), { id: 'o2', x: -10, y: -30 }] } };
    const sweep = feat('sw', 'feature-sweep.sweep', { sketchId: 'prof', profiles: [[0, 0]], pathSketchId: 'path', operation: 'newBody' });
    expect(engine.regenerate([circleSketch('prof', 'xy', 5), branched, sweep], display).errors[0]?.message).toMatch(/branches/);
  });
});

describe('loft', () => {
  it('lofts a circle into a smaller one above it (a truncated cone)', () => {
    const top = { origin: [0, 0, 20], xDir: [1, 0, 0], yDir: [0, 1, 0], normal: [0, 0, 1] };
    const loft = feat('lo', 'feature-loft.loft', {
      sections: [
        { sketchId: 'bottom', profile: [0, 0] },
        { sketchId: 'top', profile: [0, 0] },
      ],
      ruled: true,
      operation: 'newBody',
    });
    const result = engine.regenerate([circleSketch('bottom', 'xy', 10), circleSketch('top', top, 5), loft], display);
    expect(result.errors).toEqual([]);
    expect(result.bodies[0]!.volume).toBeCloseTo((Math.PI * 20 * (100 + 50 + 25)) / 3, 0);
  });
});
