/** Importing STEP and STL files with the real OpenCascade kernel (round trip through the exporters). */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { FeatureInstance, TessellationOptions } from '../core/geometry';
import { createOcctKernel } from '../kernel/occt/OcctKernel';
import type { GeometryKernel } from '../kernel/types';
import { pack } from '../modules/import-file/codec';
import { GeometryEngine } from './engine';
import { workerModules } from './modules';

const display: TessellationOptions = { chordTolerance: 0.05, angularTolerance: 10 };
let engine: GeometryEngine;
let kernel: GeometryKernel;
beforeAll(async () => {
  kernel = await createOcctKernel();
  engine = new GeometryEngine(kernel, workerModules);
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

  it('reads a file once: later rebuilds reuse the imported solid', () => {
    const data = pack(fileOf('export-step.step'));
    const imported = feat('i', 'import-file.body', { fileName: 'c.stp', format: 'step', data, unit: 'mm', operation: 'newBody' });
    const spy = vi.spyOn(kernel, 'importFile');
    try {
      engine.regenerate([imported], display);
      const hole = feat('h', 'feature-primitives.cylinder', { diameter: 4, height: 5, x: 0, y: 0, z: 0, operation: 'cut' });
      const result = engine.regenerate([imported, hole], display);
      expect(result.bodies[0]!.volume).toBeCloseTo(1000 - Math.PI * 4 * 5, 2);
      expect(spy).toHaveBeenCalledTimes(1);
      // The cached solid was not changed by the cut.
      expect(engine.regenerate([imported], display).bodies[0]!.volume).toBeCloseTo(1000, 2);
    } finally {
      spy.mockRestore();
    }
  });

  it('a mesh with thousands of faces imports and displays in seconds (not minutes)', () => {
    const data = pack(sphereStl(50)); // 9,800 triangles
    const result = engine.regenerate([feat('i', 'import-file.body', { fileName: 's.stl', format: 'stl', data, unit: 'mm', operation: 'newBody' })], display);
    expect(result.errors).toEqual([]);
    expect(result.bodies[0]!.faces.length).toBeGreaterThan(9000); // a few coplanar triangles get merged
    expect(result.bodies[0]!.volume).toBeCloseTo((4 / 3) * Math.PI * 20 ** 3, -3);
  });

  it('refuses STL meshes too dense for a solid body before they exhaust the kernel', () => {
    const header = new Uint8Array(84);
    new DataView(header.buffer).setUint32(80, 70_000, true);
    const bytes = new Uint8Array(84 + 70_000 * 50);
    bytes.set(header);
    const data = pack(bytes);
    const result = engine.regenerate([feat('i', 'import-file.body', { fileName: 'd.stl', format: 'stl', data, unit: 'mm', operation: 'newBody' })], display);
    expect(result.errors[0]?.message).toMatch(/70000 triangles/);
  });
});

/** Binary STL of a closed UV sphere (radius 20 mm) with 4n² − 2n triangles. */
function sphereStl(n: number): Uint8Array {
  const at = (i: number, j: number) => {
    const t = (Math.PI * i) / n;
    const p = (Math.PI * j) / n;
    return [20 * Math.sin(t) * Math.cos(p), 20 * Math.sin(t) * Math.sin(p), 20 * Math.cos(t)];
  };
  const triangles: number[][] = [];
  for (let i = 0; i < n; i++)
    for (let j = 0; j < 2 * n; j++) {
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      if (i !== n - 1) triangles.push([...a!, ...b!, ...c!]);
      if (i !== 0) triangles.push([...a!, ...c!, ...d!]);
    }
  const view = new DataView(new ArrayBuffer(84 + triangles.length * 50));
  view.setUint32(80, triangles.length, true);
  triangles.forEach((t, k) => t.forEach((x, q) => view.setFloat32(84 + k * 50 + 12 + q * 4, x, true)));
  return new Uint8Array(view.buffer);
}
