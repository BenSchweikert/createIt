import { describe, expect, it } from 'vitest';
import manifest from './index';
import { refsOf } from './MeasurePanel';

describe('tool-measure', () => {
  it('contributes its command', () => {
    expect(manifest.contributes.commands?.map((c) => c.id)).toContain('tool-measure.measure');
  });

  it('measures the last two picks', () => {
    const face = (n: number) => ({ kind: 'face' as const, bodyId: 'b', face: n, center: [0, 0, 0] as [number, number, number], plane: null });
    const edge = { kind: 'edge' as const, bodyId: 'b', edge: 7, mid: [0, 0, 0] as [number, number, number] };
    expect(refsOf([face(1), face(2), edge])).toEqual([
      { kind: 'face', bodyId: 'b', index: 2 },
      { kind: 'edge', bodyId: 'b', index: 7 },
    ]);
  });
});
