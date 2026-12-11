/** Hidden-line projection for drawings with the real OpenCascade kernel. */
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

const length = (segments: Float32Array) => {
  let sum = 0;
  for (let i = 0; i < segments.length; i += 4) sum += Math.hypot(segments[i + 2]! - segments[i]!, segments[i + 3]! - segments[i + 1]!);
  return sum;
};

describe('projection', () => {
  it('draws a blind hole visible from its side and hidden from the other', () => {
    // 60 × 40 block, z 0…15, hole Ø12 from z = 7 up through the top.
    engine.regenerate(
      [
        feat('b', 'feature-primitives.box', { length: 60, width: 40, height: 15, x: 0, y: 0, z: 0, operation: 'join' }),
        feat('h', 'feature-primitives.cylinder', { diameter: 12, height: 8, x: 0, y: 0, z: 7, operation: 'cut' }),
      ],
      display,
    );
    const result = engine.project({
      tolerance: 0.01,
      views: [
        { id: 'fromTop', direction: [0, 0, 1], xDir: [1, 0, 0] },
        { id: 'fromBottom', direction: [0, 0, -1], xDir: [1, 0, 0] },
        { id: 'side', direction: [0, 1, 0], xDir: [1, 0, 0] },
      ],
    });
    const [top, bottom, side] = result.views;
    const circle = Math.PI * 12;
    expect(top!.min).toEqual([-30, -20]);
    expect(top!.max).toEqual([30, 20]);
    // Outline 200 mm plus the hole circle (and its bottom edge, coincident in projection).
    expect(length(top!.visible)).toBeGreaterThan(200 + circle * 0.99);
    expect(length(bottom!.visible)).toBeCloseTo(200, 3);
    expect(length(bottom!.hidden)).toBeGreaterThan(circle * 0.99);
    // From the side: z runs downwards on the sheet (up = −Z), the hole is hidden.
    expect(side!.min[1]).toBeCloseTo(-15, 6);
    expect(side!.max[1]).toBeCloseTo(0, 6);
    expect(length(side!.hidden)).toBeGreaterThan(2 * 8);
  });

  it('draws only the chosen bodies', () => {
    const r = engine.regenerate(
      [
        feat('a', 'feature-primitives.box', { length: 10, width: 10, height: 10, x: 0, y: 0, z: 0, operation: 'join' }),
        feat('c', 'feature-primitives.box', { length: 10, width: 10, height: 10, x: 50, y: 0, z: 0, operation: 'newBody' }),
      ],
      display,
    );
    const view = { id: 'f', direction: [0, 0, 1] as [number, number, number], xDir: [1, 0, 0] as [number, number, number] };
    expect(engine.project({ tolerance: 0.01, views: [view] }).views[0]!.max[0]).toBeCloseTo(55, 6);
    expect(engine.project({ tolerance: 0.01, views: [view], bodyIds: [r.bodies[0]!.id] }).views[0]!.max[0]).toBeCloseTo(5, 6);
    expect(engine.project({ tolerance: 0.01, views: [view], bodyIds: [] }).views[0]!.visible.length).toBe(0);
  });

  it('finds holes as circles and centre lines, skips fillets, and cuts a section', () => {
    const block = feat('b', 'feature-primitives.box', { length: 60, width: 40, height: 15, x: 0, y: 0, z: 0, operation: 'join' });
    const r = engine.regenerate(
      [
        block,
        feat('h', 'feature-primitives.cylinder', { diameter: 12, height: 8, x: 0, y: 0, z: 7, operation: 'cut' }),
        feat('t', 'feature-primitives.cylinder', { diameter: 5, height: 15, x: 20, y: 0, z: 0, operation: 'cut' }),
        feat('r', 'feature-fillet.fillet', { body: 'b', edges: [[30, 20, 7.5]], radius: 3 }),
      ],
      display,
    );
    expect(r.errors).toEqual([]);
    const result = engine.project({
      tolerance: 0.01,
      views: [
        { id: 'front', direction: [0, 0, 1], xDir: [1, 0, 0] },
        { id: 'top', direction: [0, 1, 0], xDir: [1, 0, 0] },
        { id: 'section', direction: [-1, 0, 0], xDir: [0, 0, 1], section: true },
      ],
    });
    const [front, top, section] = result.views;
    const radii = front!.circles.filter((c) => c.full).map((c) => c.radius).sort();
    expect(radii).toEqual([2.5, 6]);
    // The fillet on the vertical edge is a quarter circle in the front view.
    const fillet = front!.circles.filter((c) => !c.full);
    expect(fillet).toHaveLength(1);
    expect(fillet[0]!.radius).toBeCloseTo(3, 6);
    expect(fillet[0]!.sweep).toBeCloseTo(90, 3);
    // From above both holes lie across the view: one centre line each (z 7…15 and 0…15).
    expect(top!.axes).toHaveLength(2);
    expect(top!.circles).toEqual([]);
    // Moving the cutting plane to x = 20 cuts through the Ø5 hole; the Ø12 one is on the removed side.
    const moved = engine.project({ tolerance: 0.01, views: [{ id: 's', direction: [-1, 0, 0], xDir: [0, 0, 1], section: true, sectionOffset: 20 }] });
    expect(moved.views[0]!.sectionOrigin![0]).toBeCloseTo(20, 6);
    expect(moved.views[0]!.axes).toHaveLength(1);
    expect(moved.views[0]!.max[0] - moved.views[0]!.min[0]).toBeCloseTo(15, 3);
    // Section through x = 0 (middle of the block): it cuts the Ø12 hole, the Ø5 hole lies in front.
    expect(section!.sectionOrigin![0]).toBeCloseTo(0, 6);
    expect(section!.hatch!.length).toBeGreaterThan(0);
    expect(section!.axes).toHaveLength(1);
    let hatchLength = 0;
    const h = section!.hatch!;
    for (let i = 0; i < h.length; i += 4) hatchLength += Math.hypot(h[i + 2]! - h[i]!, h[i + 3]! - h[i + 1]!);
    // Outline of the cut: 2 × (40 + 15) plus the hole's walls (2 × 8) and bottom (12), less the hole mouth (12).
    expect(hatchLength).toBeGreaterThan(2 * 55 + 16 - 1);
  });
});

