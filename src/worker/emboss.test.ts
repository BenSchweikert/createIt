/** Emboss (text) with the real OpenCascade kernel and the bundled fonts. */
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
const plate = feat('box', 'feature-primitives.box', { length: 60, width: 30, height: 10, x: 0, y: 0, z: 0, operation: 'join' });
/** Sketch on the top face (z = 10) with one free point at (5, 2). */
const top = feat('sk', 'sketch-core.sketch', {
  plane: { origin: [0, 0, 10], xDir: [1, 0, 0], yDir: [0, 1, 0], normal: [0, 0, 1] },
  points: [
    { id: 'o', x: 0, y: 0, fixed: true },
    { id: 'p', x: 5, y: 2 },
  ],
  entities: [],
  constraints: [],
  dimensions: [],
});
const emboss = (over: Record<string, unknown> = {}) =>
  feat('em', 'feature-emboss.emboss', {
    sketchId: 'sk',
    points: [],
    text: 'AB8',
    font: 'regular',
    height: 8,
    align: 'center',
    angle: 0,
    mode: 'raised',
    depth: 1,
    flip: false,
    ...over,
  });

function bbox(positions: Float32Array) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    min[i % 3] = Math.min(min[i % 3]!, positions[i]!);
    max[i % 3] = Math.max(max[i % 3]!, positions[i]!);
  }
  return { min, max };
}

describe('emboss', () => {
  it('raises text 1 mm on the face, capitals 8 mm high, centred on the origin', () => {
    const result = engine.regenerate([plate, top, emboss()], display);
    expect(result.errors).toEqual([]);
    expect(result.bodies).toHaveLength(1);
    const added = result.bodies[0]!.volume - 60 * 30 * 10;
    expect(added).toBeGreaterThan(20);
    const box = bbox(result.bodies[0]!.positions);
    expect(box.max[2]).toBeCloseTo(11, 4);
    // Text alone: cut the plate away by a box ending at the face.
    const text = engine.regenerate([top, emboss({ mode: 'raised' })], display).bodies[0]!;
    const t = bbox(text.positions);
    expect(t.max[1]! - t.min[1]!).toBeCloseTo(8, 0);
    expect((t.max[0]! + t.min[0]!) / 2).toBeCloseTo(0, 0);
    expect((t.max[1]! + t.min[1]!) / 2).toBeCloseTo(0, 0);
    expect(text.volume).toBeCloseTo(added, 3);
  });

  it('engraves the same text into the face; holes of A, B and 8 stay', () => {
    const raised = engine.regenerate([top, emboss()], display).bodies[0]!.volume;
    const result = engine.regenerate([plate, top, emboss({ mode: 'engraved' })], display);
    expect(result.errors).toEqual([]);
    expect(60 * 30 * 10 - result.bodies[0]!.volume).toBeCloseTo(raised, 3);
    // "B" and "8" have two counters, "A" one: filled letters would be much larger.
    const filled = engine.regenerate([top, emboss({ text: 'I' })], display).bodies[0]!.volume;
    expect(raised).toBeGreaterThan(filled);
  });

  it('places one copy per sketch point, turned and left aligned', () => {
    const one = engine.regenerate([top, emboss({ text: 'I' })], display).bodies[0]!.volume;
    const result = engine.regenerate([top, emboss({ text: 'I', points: ['p'], align: 'left', angle: 90 })], display);
    expect(result.errors).toEqual([]);
    expect(result.bodies[0]!.volume).toBeCloseTo(one, 4);
    const b = bbox(result.bodies[0]!.positions);
    // Turned by 90°: the letter's height runs along −X from the point, its width along +Y.
    expect(b.max[0]! - b.min[0]!).toBeCloseTo(8, 0);
    expect(b.min[1]!).toBeGreaterThanOrEqual(2 - 1e-6);
  });

  it('two lines of text, bold', () => {
    const result = engine.regenerate([top, emboss({ text: 'AB\n12', font: 'bold' })], display);
    expect(result.errors).toEqual([]);
    const b = bbox(result.bodies[0]!.positions);
    expect(b.max[1]! - b.min[1]!).toBeGreaterThan(8 * 2.4);
  });

  it('reports text without visible characters', () => {
    const result = engine.regenerate([top, emboss({ text: '   ' })], display);
    expect(result.errors[0]?.featureId).toBe('em');
  });
});

describe('emboss wrapped onto a cylinder', () => {
  const shaft = feat('shaft', 'feature-primitives.cylinder', { diameter: 20, height: 30, x: 0, y: 0, z: 0, operation: 'join' });
  /** Plane tangent to the shaft at +X, text running around (sketch x = world Y), up = +Z. */
  const tangent = feat('tsk', 'sketch-core.sketch', {
    plane: { origin: [10, 0, 15], xDir: [0, 1, 0], yDir: [0, 0, 1], normal: [1, 0, 0] },
    points: [{ id: 'o', x: 0, y: 0, fixed: true }],
    entities: [],
    constraints: [],
    dimensions: [],
  });
  const wrapped = (over: Record<string, unknown> = {}) =>
    emboss({ sketchId: 'tsk', text: 'HELLO', height: 5, depth: 1, wrap: { origin: [0, 0, 0], axis: [0, 0, 1], radius: 10 }, ...over });
  const shaftVolume = Math.PI * 100 * 30;

  /** Radii and angles of the vertices outside the shaft. */
  function outside(positions: Float32Array) {
    const radii: number[] = [];
    const angles: number[] = [];
    for (let i = 0; i < positions.length; i += 3) {
      const r = Math.hypot(positions[i]!, positions[i + 1]!);
      if (r > 10.01) radii.push(r), angles.push(Math.atan2(positions[i + 1]!, positions[i]!));
    }
    return { radii, angles };
  }

  it('raises the letters 1 mm above the surface all around their width', () => {
    const result = engine.regenerate([shaft, tangent, wrapped()], display);
    expect(result.errors).toEqual([]);
    expect(result.bodies).toHaveLength(1);
    expect(result.bodies[0]!.volume).toBeGreaterThan(shaftVolume + 10);
    const { radii } = outside(result.bodies[0]!.positions);
    expect(Math.max(...radii)).toBeLessThan(11 + 1e-3);
    expect(Math.min(...radii)).toBeGreaterThan(10);
  });

  it('keeps the text length along the circumference: a long text goes more than halfway round', () => {
    const text = 'WRAPPED AROUND';
    const result = engine.regenerate([shaft, tangent, wrapped({ text })], display);
    expect(result.errors).toEqual([]);
    const { angles } = outside(result.bodies[0]!.positions);
    // Angles around +X (0): the text is centred there.
    const span = Math.max(...angles) - Math.min(...angles);
    expect(span).toBeGreaterThan(Math.PI * 0.75);
    expect(Math.abs(Math.max(...angles) + Math.min(...angles))).toBeLessThan(0.2);
  });

  it('engraves into the shaft', () => {
    const raised = engine.regenerate([shaft, tangent, wrapped()], display).bodies[0]!.volume - shaftVolume;
    const result = engine.regenerate([shaft, tangent, wrapped({ mode: 'engraved' })], display);
    expect(result.errors).toEqual([]);
    const removed = shaftVolume - result.bodies[0]!.volume;
    // Parallel prisms: about the same volume inside and outside the surface.
    expect(removed / raised).toBeCloseTo(1, 1);
  });

  it('needs a sketch plane parallel to the axis', () => {
    const result = engine.regenerate([shaft, top, wrapped({ sketchId: 'sk' })], display);
    expect(result.errors[0]?.message).toMatch(/parallel to the cylinder axis/);
  });
});
