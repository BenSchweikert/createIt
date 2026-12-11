/** Components (placed parts rebuilt from their features) and interference with the real kernel. */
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

/** A 20 × 10 × 5 plate with a Ø4 hole, as another part file would hold it. */
const plate = [
  feat('p1', 'feature-primitives.box', { length: 20, width: 10, height: 5, x: 0, y: 0, z: 0, operation: 'join' }),
  feat('p2', 'feature-primitives.cylinder', { diameter: 4, height: 5, x: 5, y: 0, z: 0, operation: 'cut' }),
];
const component = (id: string, position: number[], rotation: number[]) =>
  feat(id, 'feature-component.component', { part: 'Platte', features: plate, position, rotation, grounded: false });

describe('assembly in the worker', () => {
  it('builds a placed part as its own body, turned and moved', () => {
    const r = engine.regenerate([component('c1', [100, 0, 0], [0, 0, 90])], display);
    expect(r.errors).toEqual([]);
    expect(r.bodies).toHaveLength(1);
    expect(r.bodies[0]!.id).toBe('c1');
    expect(r.bodies[0]!.volume).toBeCloseTo(20 * 10 * 5 - Math.PI * 4 * 5, 1);
    // Turned 90° about Z: 10 wide in X, 20 in Y, then moved to x = 100.
    const p = r.bodies[0]!.positions;
    const xs = [] as number[];
    const ys = [] as number[];
    for (let i = 0; i < p.length; i += 3) xs.push(p[i]!), ys.push(p[i + 1]!);
    expect(Math.min(...xs)).toBeCloseTo(95, 3);
    expect(Math.max(...xs)).toBeCloseTo(105, 3);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(20, 3);
    // The hole (at x = 5 in the part) is now at y = 5.
    const hole = r.bodies[0]!.faces.find((f) => f.cylinder);
    expect(hole!.cylinder!.origin[0]).toBeCloseTo(100, 3);
    expect(hole!.cylinder!.origin[1]).toBeCloseTo(5, 3);
  });

  it('reports errors of the placed part and finds overlapping bodies', () => {
    const broken = feat('c9', 'feature-component.component', { part: 'X', features: [feat('q', 'no-such.feature', {})], position: [0, 0, 0], rotation: [0, 0, 0], grounded: false });
    const r = engine.regenerate(
      [
        feat('base', 'feature-primitives.box', { length: 40, width: 40, height: 10, x: 0, y: 0, z: 0, operation: 'join' }),
        component('c1', [0, 0, 8], [0, 0, 0]),
        component('c2', [0, 0, 30], [0, 0, 0]),
        broken,
      ],
      display,
    );
    expect(r.errors.map((e) => e.featureId)).toEqual(['c9']);
    expect(r.bodies.map((b) => b.id)).toEqual(['base', 'c1', 'c2']);
    const { pairs } = engine.interference(null);
    // c1 sinks 2 mm into the base: 20 × 10 × 2 less the hole.
    expect(pairs).toHaveLength(1);
    expect(pairs[0]).toMatchObject({ a: 'base', b: 'c1' });
    expect(pairs[0]!.volume).toBeCloseTo(400 - Math.PI * 4 * 2, 1);
    // Resting exactly on top is no interference.
    engine.regenerate([feat('base', 'feature-primitives.box', { length: 40, width: 40, height: 10, x: 0, y: 0, z: 0, operation: 'join' }), component('c1', [0, 0, 10], [0, 0, 0])], display);
    expect(engine.interference(null).pairs).toEqual([]);
  });
});
