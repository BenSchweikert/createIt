/** Modelled threads with the real OpenCascade kernel. */
import { beforeAll, describe, expect, it } from 'vitest';
import type { CylinderData, FeatureInstance, TessellationOptions } from '../core/geometry';
import { createOcctKernel } from '../kernel/occt/OcctKernel';
import { GeometryEngine } from './engine';
import { workerModules } from './modules';

const display: TessellationOptions = { chordTolerance: 0.05, angularTolerance: 10 };
let engine: GeometryEngine;
beforeAll(async () => {
  engine = new GeometryEngine(await createOcctKernel(), workerModules);
});

const feat = (id: string, type: string, params: Record<string, unknown>): FeatureInstance => ({ id, type, version: 1, name: id, params });
const thread = (cylinder: CylinderData, over: Record<string, unknown> = {}) =>
  feat('t', 'feature-thread.thread', {
    cylinder: { origin: cylinder.origin, axis: cylinder.axis, radius: cylinder.radius, convex: cylinder.convex },
    flip: false,
    fullLength: true,
    length: 10,
    offset: 0,
    nominal: 8,
    pitch: 1.25,
    rotation: 'right',
    clearance: 0.1,
    ...over,
  });
const roundFace = (features: FeatureInstance[], convex: boolean) =>
  engine.regenerate(features, display).bodies[0]!.faces.find((f) => f.cylinder?.convex === convex)!.cylinder!;

describe('thread', () => {
  const bolt = [feat('c', 'feature-primitives.cylinder', { diameter: 8, height: 20, x: 0, y: 0, z: 0, operation: 'newBody' })];

  it('round faces know their extent along the axis', () => {
    const face = roundFace(bolt, true);
    expect(face.span![1] - face.span![0]).toBeCloseTo(20, 3);
  });

  it('cuts an M8 thread into a shaft', () => {
    const before = engine.regenerate(bolt, display).bodies[0]!.volume;
    const result = engine.regenerate([...bolt, thread(roundFace(bolt, true))], display);
    expect(result.errors).toEqual([]);
    const after = result.bodies[0]!.volume;
    const minor = 8 - 2 * (5 / 8) * (Math.sqrt(3) / 2) * 1.25;
    expect(after).toBeLessThan(before * 0.9);
    expect(after).toBeGreaterThan(Math.PI * (minor / 2) ** 2 * 20);
    expect(result.bodies[0]!.faces.length).toBeGreaterThan(3);
  });

  it('a partial thread with an offset leaves the ends round', () => {
    const result = engine.regenerate([...bolt, thread(roundFace(bolt, true), { fullLength: false, length: 8, offset: 5 })], display);
    expect(result.errors).toEqual([]);
    const before = engine.regenerate(bolt, display).bodies[0]!.volume;
    const full = engine.regenerate([...bolt, thread(roundFace(bolt, true))], display).bodies[0]!.volume;
    const removed = before - result.bodies[0]!.volume;
    expect(removed).toBeGreaterThan(0);
    expect(removed).toBeLessThan((before - full) * 0.6);
  });

  it('cuts a nut thread into a 6.8 mm core hole', () => {
    const nut = [
      feat('b', 'feature-primitives.box', { length: 16, width: 16, height: 8, x: 0, y: 0, z: 0, operation: 'newBody' }),
      feat('h', 'feature-primitives.cylinder', { diameter: 6.8, height: 8, x: 0, y: 0, z: 0, operation: 'cut' }),
    ];
    const before = engine.regenerate(nut, display).bodies[0]!.volume;
    const result = engine.regenerate([...nut, thread(roundFace(nut, false))], display);
    expect(result.errors).toEqual([]);
    const removed = before - result.bodies[0]!.volume;
    expect(removed).toBeGreaterThan(0);
    expect(removed).toBeLessThan(Math.PI * (4.2 ** 2 - 3.4 ** 2) * 8);
  });

  it('follows a diameter change of the shaft', () => {
    const face = roundFace(bolt, true);
    const thicker = [feat('c', 'feature-primitives.cylinder', { diameter: 10, height: 20, x: 0, y: 0, z: 0, operation: 'newBody' })];
    const result = engine.regenerate([...thicker, thread(face, { nominal: 10, pitch: 1.5 })], display);
    expect(result.errors).toEqual([]);
  });
});

describe('thread robustness', () => {
  const sizes = [
    { nominal: 3, pitch: 0.5 },
    { nominal: 5, pitch: 0.8 },
    { nominal: 10, pitch: 1.5 },
    { nominal: 12, pitch: 1.75 },
  ];
  for (const size of sizes)
    for (const variant of [{}, { rotation: 'left' }, { flip: true }])
      it(`M${size.nominal} ${JSON.stringify(variant)} on a shaft and in a core hole`, () => {
        const shaft = [feat('c', 'feature-primitives.cylinder', { diameter: size.nominal, height: 12, x: 0, y: 0, z: 0, operation: 'newBody' })];
        const outer = engine.regenerate([...shaft, thread(roundFace(shaft, true), { ...size, ...variant })], display);
        expect(outer.errors).toEqual([]);
        const core = size.nominal - 2 * (5 / 8) * (Math.sqrt(3) / 2) * size.pitch;
        const nut = [
          feat('b', 'feature-primitives.box', { length: size.nominal * 2, width: size.nominal * 2, height: 6, x: 0, y: 0, z: 0, operation: 'newBody' }),
          feat('h', 'feature-primitives.cylinder', { diameter: core, height: 6, x: 0, y: 0, z: 0, operation: 'cut' }),
        ];
        const inner = engine.regenerate([...nut, thread(roundFace(nut, false), { ...size, ...variant })], display);
        expect(inner.errors).toEqual([]);
      }, 30_000);
});
