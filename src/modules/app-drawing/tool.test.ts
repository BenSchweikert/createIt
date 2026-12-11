import { describe, expect, it } from 'vitest';
import type { ProjectionResult } from '@core/api';
import { layoutSheet, type LayoutOptions, type P2 } from './sheet';
import { advance, dimensionAt, hitAt } from './tool';

/** Front view: 60 × 40 plate with a 45° chamfer at the top right (10 mm), a Ø10 hole and an R5 arc centre. */
function plate(): ProjectionResult {
  const pts: P2[] = [
    [0, 0],
    [60, 0],
    [60, 30],
    [50, 40],
    [0, 40],
  ];
  const seg: number[] = [];
  pts.forEach((p, i) => seg.push(...p, ...pts[(i + 1) % pts.length]!));
  // The hole outline as 32 segments: its points are no corners.
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * 2 * Math.PI;
    const b = ((i + 1) / 32) * 2 * Math.PI;
    seg.push(20 + 5 * Math.cos(a), 20 + 5 * Math.sin(a), 20 + 5 * Math.cos(b), 20 + 5 * Math.sin(b));
  }
  return {
    views: [
      {
        id: 'front',
        visible: new Float32Array(seg),
        hidden: new Float32Array(),
        min: [0, 0],
        max: [60, 40],
        circles: [{ center: [20, 20], radius: 5, sweep: 360, full: true }],
        axes: [],
      },
    ],
  };
}

const options: LayoutOptions = {
  format: 'A4',
  scale: 1,
  views: ['front'],
  hidden: true,
  dimensions: false,
  holeDimensions: false,
  centerLines: false,
  formatLength: (mm) => String(Math.round(mm * 100) / 100),
  titleBlock: { title: 'T', material: '', date: '', labels: { title: '', scale: '', material: '', date: '', format: '', createdWith: '' } },
};

describe('dimension tool', () => {
  const sheet = layoutSheet(plate(), options);
  const front = sheet.views[0]!;
  const at = (x: number, y: number): P2 => [front.min[0] + x, front.min[1] + y];

  it('hits corners before circles before edges, and not the points of curves', () => {
    expect(hitAt(sheet, at(0.5, 0.5))).toMatchObject({ type: 'point', model: [0, 0] });
    expect(hitAt(sheet, at(20, 20.5))).toMatchObject({ type: 'point', model: [20, 20] });
    expect(hitAt(sheet, at(25.5, 20))).toMatchObject({ type: 'circle', radius: 5 });
    expect(hitAt(sheet, at(30, 0.5))).toMatchObject({ type: 'edge', model: [[0, 0], [60, 0]] });
    expect(hitAt(sheet, at(30, 20))).toBeNull();
  });

  it('turns picks into linear, diameter, length and angle dimensions', () => {
    // Two points.
    let state = advance(sheet, [], at(0, 0));
    state = advance(sheet, state.steps, at(20, 20));
    expect(state.steps).toHaveLength(2);
    expect(advance(sheet, state.steps, at(10, -8)).dimension).toMatchObject({ a: [0, 0], b: [20, 20], orientation: 'horizontal' });
    // A circle: diameter.
    state = advance(sheet, [], at(25.5, 20));
    expect(advance(sheet, state.steps, at(35, 30)).dimension).toMatchObject({ kind: 'diameter', radius: 5 });
    // One edge then empty space: its length (aligned for the chamfer).
    state = advance(sheet, [], at(55, 35));
    expect(state.steps[0]).toMatchObject({ type: 'edge' });
    const chamfer = advance(sheet, state.steps, at(62, 42)).dimension!;
    expect(chamfer).toMatchObject({ orientation: 'aligned' });
    // Edge, then the top edge: 135° inside, 45° on the outside sector.
    state = advance(sheet, state.steps, at(30, 40.5));
    expect(state.steps).toHaveLength(2);
    const inside = dimensionAt(sheet, state.steps, at(48, 36))!;
    const laid = layoutSheet(plate(), { ...options, manualDimensions: [inside] });
    expect(laid.texts.map((t) => t.text)).toContain('135°');
    const outside = dimensionAt(sheet, state.steps, at(58, 36))!;
    expect(layoutSheet(plate(), { ...options, manualDimensions: [outside] }).texts.map((t) => t.text)).toContain('45°');
    // Parallel edges give no angle: the second pick is ignored.
    const bottom = advance(sheet, [], at(30, 0.5));
    expect(advance(sheet, bottom.steps, at(30, 40.5)).steps).toHaveLength(1);
  });

  it('draws radii of arcs and drops dimensions to circles that are gone', () => {
    const r = { kind: 'radius' as const, view: 'front' as const, center: [20, 20] as P2, radius: 5, angle: 45, distance: 5 };
    const laid = layoutSheet(plate(), { ...options, manualDimensions: [r, { ...r, radius: 6 }] });
    expect(laid.texts.map((t) => t.text)).toContain('R5');
    expect(laid.manual.map((m) => m !== null)).toEqual([true, false]);
  });
});
