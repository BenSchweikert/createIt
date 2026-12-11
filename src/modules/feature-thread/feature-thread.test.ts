import { describe, expect, it } from 'vitest';
import manifest from './index';
import { findCylinder, threadTool } from './geometry';
import { isoSizeFor, minorDiameter } from './sizes';

describe('feature-thread', () => {
  it('contributes its command', () => {
    expect(manifest.contributes.commands?.map((c) => c.id)).toContain('feature-thread.thread');
  });

  it('suggests the ISO size: shafts by nominal, bores by core diameter', () => {
    expect(isoSizeFor(8, false)).toEqual({ nominal: 8, pitch: 1.25 });
    expect(isoSizeFor(7.9, false)).toEqual({ nominal: 8, pitch: 1.25 });
    expect(isoSizeFor(6.8, true)).toEqual({ nominal: 8, pitch: 1.25 });
    expect(isoSizeFor(2.5, true)).toEqual({ nominal: 3, pitch: 0.5 });
    expect(minorDiameter(8, 1.25)).toBeCloseTo(6.647, 3);
  });

  const shaft = { origin: [0, 0, 10] as [number, number, number], axis: [0, 0, 1] as [number, number, number], radius: 4, convex: true, span: [-10, 10] as [number, number] };
  const spec = { flip: false, fullLength: true, length: 10, offset: 0, nominal: 8, pitch: 1.25, rotation: 'right' as const, clearance: 0.1 };

  it('the groove profile stays narrower than the pitch and runs out past the free end', () => {
    const tool = threadTool(shaft, spec);
    const ys = tool.region.outer.map((e) => (e.kind === 'line' ? e.from[1] : 0));
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(1.25);
    expect(tool.axis.origin[2]).toBeCloseTo(-1.25, 6);
    expect(tool.axis.dir).toEqual([0, 0, 1]);
    const flipped = threadTool(shaft, { ...spec, flip: true });
    expect(flipped.axis.origin[2]).toBeCloseTo(21.25, 6);
    expect(flipped.axis.dir[2]).toBe(-1);
  });

  it('rejects a clearance that leaves no tooth', () => {
    expect(() => threadTool(shaft, { ...spec, clearance: 0.9 })).toThrow(/clearance/);
  });

  it('finds the face again on a stepped shaft and converts its extent', () => {
    const faces = [
      { origin: [0, 0, 30] as [number, number, number], axis: [0, 0, -1] as [number, number, number], radius: 6, convex: true, span: [-5, 5] as [number, number] },
      { origin: [0, 0, 12] as [number, number, number], axis: [0, 0, -1] as [number, number, number], radius: 4.5, convex: true, span: [-12, 12] as [number, number] },
    ];
    const found = findCylinder(shaft, faces)!;
    expect(found.radius).toBe(4.5);
    expect(found.span).toEqual([-10, 14]); // z 0…24 seen from z = 10
  });
});
