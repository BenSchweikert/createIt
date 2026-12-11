import { describe, expect, it } from 'vitest';
import { freePoints } from './EmbossDialog';
import manifest from './index';
import { embossParams } from './params';

describe('feature-emboss', () => {
  it('contributes its command and feature', () => {
    expect(manifest.contributes.commands?.map((c) => c.id)).toContain('feature-emboss.emboss');
    expect(manifest.contributes.features?.map((f) => f.id)).toContain('feature-emboss.emboss');
  });

  it('places text at free sketch points only', () => {
    const sketch = {
      plane: 'xy' as const,
      points: [
        { id: 'o', x: 0, y: 0, fixed: true },
        { id: 'a', x: 0, y: 0 },
        { id: 'b', x: 5, y: 0 },
        { id: 'free', x: 3, y: 3 },
      ],
      entities: [{ id: 'l', kind: 'line' as const, p1: 'a', p2: 'b' }],
      constraints: [],
      dimensions: [],
    };
    expect(freePoints(sketch)).toEqual(['free']);
  });

  it('rejects empty text', () => {
    const base = { sketchId: 's', points: [], font: 'bold', height: 5, align: 'center', angle: 0, mode: 'raised', depth: 1, flip: false };
    expect(embossParams.safeParse({ ...base, text: 'A' }).success).toBe(true);
    expect(embossParams.safeParse({ ...base, text: '  ' }).success).toBe(false);
  });
});
