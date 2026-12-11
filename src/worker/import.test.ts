/** Importing STEP and STL files with the real OpenCascade kernel (round trip through the exporters). */
import { beforeAll, describe, expect, it } from 'vitest';
import type { FeatureInstance, TessellationOptions } from '../core/geometry';
import { createOcctKernel } from '../kernel/occt/OcctKernel';
import { pack } from '../modules/import-file/codec';
import { GeometryEngine } from './engine';
import { workerModules } from './modules';

const display: TessellationOptions = { chordTolerance: 0.05, angularTolerance: 10 };
let engine: GeometryEngine;
beforeAll(async () => {
  engine = new GeometryEngine(await createOcctKernel(), workerModules);
});
const feat = (id: string, type: string, params: Record<string, unknown>): FeatureInstance => ({ id, type, version: 1, name: id, params });
const box = feat('b', 'feature-primitives.box', { length: 20, width: 10, height: 5, x: 0, y: 0, z: 0, operation: 'newBody' });
const fileOf = (exporterId: string, unit: 'mm' | 'in' = 'mm') => {
  engine.regenerate([box], display);
  return engine.export({ exporterId, name: 't', unit, tessellation: display }).data;
};

describe('import', () => {
  it('a STEP file becomes an exact body that further features can cut', () => {
    const data = pack(fileOf('export-step.step', 'in')); // STEP in inches is converted back to mm
    const imported = feat('i', 'import-file.body', { fileName: 't.stp', format: 'step', data, unit: 'mm', operation: 'newBody' });
    const hole = feat('h', 'feature-primitives.cylinder', { diameter: 4, height: 5, x: 0, y: 0, z: 0, operation: 'cut' });
    const result = engine.regenerate([imported, hole], display);
    expect(result.errors).toEqual([]);
    expect(result.bodies[0]!.volume).toBeCloseTo(1000 - Math.PI * 4 * 5, 2);
  });

  it('an STL file becomes a solid in the chosen unit', () => {
    const data = pack(fileOf('export-stl.stl'));
    const mm = engine.regenerate([feat('i', 'import-file.body', { fileName: 't.stl', format: 'stl', data, unit: 'mm', operation: 'newBody' })], display);
    expect(mm.errors).toEqual([]);
    expect(mm.bodies[0]!.volume).toBeCloseTo(1000, 2);
    const cm = engine.regenerate([feat('i', 'import-file.body', { fileName: 't.stl', format: 'stl', data, unit: 'cm', operation: 'newBody' })], display);
    expect(cm.bodies[0]!.volume).toBeCloseTo(1_000_000, -1);
  });

  it('reports a broken file', () => {
    const data = pack(new TextEncoder().encode('not a step file'));
    const result = engine.regenerate([feat('i', 'import-file.body', { fileName: 'x.stp', format: 'step', data, unit: 'mm', operation: 'newBody' })], display);
    expect(result.errors[0]?.message).toMatch(/could not be read/);
  });
});
