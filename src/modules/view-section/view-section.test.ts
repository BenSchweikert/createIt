import { describe, expect, it } from 'vitest';
import manifest from './index';
import { sectionOf } from './SectionDialog';

describe('view-section', () => {
  it('contributes its commands', () => {
    expect(manifest.contributes.commands?.map((c) => c.id)).toEqual(['view-section.half', 'view-section.end']);
  });

  it('moves the plane by the offset and keeps the side behind it unless flipped', () => {
    const plane = { origin: [0, 0, 0] as [number, number, number], normal: [0, 0, 1] as [number, number, number] };
    expect(sectionOf(plane, 5, false)).toEqual({ origin: [0, 0, 5], normal: [-0, -0, -1] });
    expect(sectionOf(plane, 5, true).normal).toEqual([0, 0, 1]);
  });
});
