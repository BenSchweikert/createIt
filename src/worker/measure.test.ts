/** Measuring with the real OpenCascade kernel. */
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

describe('measure', () => {
  // Box 20 × 10 × 5 (z 0…5) with a Ø 4 hole at x = 5.
  const part = [
    feat('b', 'feature-primitives.box', { length: 20, width: 10, height: 5, x: 0, y: 0, z: 0, operation: 'newBody' }),
    feat('h', 'feature-primitives.cylinder', { diameter: 4, height: 5, x: 5, y: 0, z: 0, operation: 'cut' }),
  ];
  const faceWhere = (test: (c: number[]) => boolean) => {
    const body = engine.regenerate(part, display).bodies[0]!;
    return { bodyId: body.id, index: body.faces.findIndex((f) => test(f.center)) };
  };

  it('body volume, area and size', () => {
    const body = engine.regenerate(part, display).bodies[0]!;
    const result = engine.measure([{ kind: 'body', bodyId: body.id }]);
    expect(result.elements[0]!.volume).toBeCloseTo(1000 - Math.PI * 4 * 5, 3);
    expect(result.elements[0]!.size!.map((v) => Math.round(v * 1000) / 1000)).toEqual([20, 10, 5]);
  });

  it('distance and angle between two faces', () => {
    const top = faceWhere((c) => Math.abs(c[2]! - 5) < 1e-6);
    const bottom = faceWhere((c) => Math.abs(c[2]!) < 1e-6);
    const side = faceWhere((c) => Math.abs(c[0]! - 10) < 1e-6);
    const parallel = engine.measure([{ kind: 'face', ...top }, { kind: 'face', ...bottom }]);
    expect(parallel.distance!.value).toBeCloseTo(5, 6);
    expect(parallel.angle).toBeCloseTo(0, 6);
    expect(parallel.elements[0]!.area).toBeCloseTo(200 - Math.PI * 4, 3);
    expect(engine.measure([{ kind: 'face', ...top }, { kind: 'face', ...side }]).angle).toBeCloseTo(90, 6);
  });

  it('radius of the hole and the distance of its axis to a side face', () => {
    const hole = faceWhere((c) => Math.abs(c[0]! - 5) < 0.5 && Math.abs(c[1]!) < 2.5 && Math.abs(c[2]! - 2.5) < 1e-6);
    const side = faceWhere((c) => Math.abs(c[0]! - 10) < 1e-6);
    const result = engine.measure([{ kind: 'face', ...hole }, { kind: 'face', ...side }]);
    expect(result.elements[0]!.radius).toBeCloseTo(2, 6);
    expect(result.distance!.value).toBeCloseTo(3, 6); // wall between hole and side
  });

  it('length of an edge', () => {
    const body = engine.regenerate(part, display).bodies[0]!;
    const index = body.edgeGroups.findIndex((e) => Math.abs(e.mid[0]) < 1e-6 && Math.abs(e.mid[1] - 5) < 1e-6 && Math.abs(e.mid[2] - 5) < 1e-6);
    expect(engine.measure([{ kind: 'edge', bodyId: body.id, index }]).elements[0]!.length).toBeCloseTo(20, 6);
  });
});

describe('STEP export', () => {
  it('writes an AP214 file with the body in the chosen unit', () => {
    engine.regenerate([feat('b', 'feature-primitives.box', { length: 20, width: 10, height: 5, x: 0, y: 0, z: 0, operation: 'newBody' })], display);
    const result = engine.export({ exporterId: 'export-step.step', name: 'Teil', unit: 'mm', tessellation: display });
    const text = new TextDecoder().decode(result.data);
    expect(text.startsWith('ISO-10303-21;')).toBe(true);
    expect(text).toContain('AUTOMOTIVE_DESIGN');
    expect(text).toContain('MANIFOLD_SOLID_BREP');
    expect(text).toMatch(/LENGTH_UNIT[^;]*MILLI/);
    expect(result.exactVolume).toBeCloseTo(1000, 6);
    const inch = new TextDecoder().decode(engine.export({ exporterId: 'export-step.step', name: 'Teil', unit: 'in', tessellation: display }).data);
    expect(inch).toMatch(/INCH/i);
  });
});
