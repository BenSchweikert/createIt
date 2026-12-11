import { describe, expect, it } from 'vitest';
import manifest from './index';
import { formatOf, pack, unpack } from './codec';

describe('import-file', () => {
  it('contributes its command', () => {
    expect(manifest.contributes.commands?.map((c) => c.id)).toContain('import-file.import');
  });

  it('packs files losslessly and smaller', () => {
    const bytes = new TextEncoder().encode('ISO-10303-21;\n' + '#1 = CARTESIAN_POINT(\'\',(0.,0.,0.));\n'.repeat(5000));
    const text = pack(bytes);
    expect(text.length).toBeLessThan(bytes.length / 10);
    expect(unpack(text)).toEqual(bytes);
  });

  it('knows the formats by extension', () => {
    expect(formatOf('Teil.STEP')).toBe('step');
    expect(formatOf('a.stp')).toBe('step');
    expect(formatOf('b.stl')).toBe('stl');
    expect(formatOf('c.obj')).toBeNull();
  });
});
