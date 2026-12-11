import { describe, expect, it } from 'vitest';
import manifest from './index';
import { coilSize } from './params';

describe('feature-coil', () => {
  it('contributes its command', () => {
    expect(manifest.contributes.commands?.map((c) => c.id)).toContain('feature-coil.coil');
  });

  it('derives pitch and turns from the chosen pair', () => {
    expect(coilSize({ method: 'pitchRevolution', pitch: 2, revolutions: 5, height: 99 })).toEqual({ pitch: 2, turns: 5 });
    expect(coilSize({ method: 'revolutionHeight', pitch: 99, revolutions: 4, height: 10 })).toEqual({ pitch: 2.5, turns: 4 });
    expect(coilSize({ method: 'pitchHeight', pitch: 2, revolutions: 99, height: 7 })).toEqual({ pitch: 2, turns: 3.5 });
  });
});
