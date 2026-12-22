import { describe, expect, it } from 'vitest';
import manifest from './index';
import { MAX_STL_TRIANGLES, formatOf, importProblem, importsAsMesh, pack, stlTriangleCount, unpack } from './codec';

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

  it('counts the triangles of binary and ASCII STL files', () => {
    const binary = new Uint8Array(84 + 3 * 50);
    new DataView(binary.buffer).setUint32(80, 3, true);
    expect(stlTriangleCount(binary)).toBe(3);
    const facet = 'facet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\n';
    expect(stlTriangleCount(new TextEncoder().encode(`solid s\n${facet.repeat(4)}endsolid s\n`))).toBe(4);
  });

  it('accepts files up to 100 MB; dense STL meshes become mesh bodies', () => {
    expect(importProblem(new Uint8Array(5_000_000))).toBeNull();
    expect(importProblem(new Uint8Array(101 * 1024 * 1024))).toEqual({ key: 'import-file.tooLarge', values: { max: 100 } });
    const dense = new Uint8Array(84 + (MAX_STL_TRIANGLES + 1) * 50);
    new DataView(dense.buffer).setUint32(80, MAX_STL_TRIANGLES + 1, true);
    expect(importsAsMesh('stl', dense)).toBe(true);
    const sparse = new Uint8Array(84 + MAX_STL_TRIANGLES * 50);
    new DataView(sparse.buffer).setUint32(80, MAX_STL_TRIANGLES, true);
    expect(importsAsMesh('stl', sparse)).toBe(false);
    expect(importsAsMesh('step', dense)).toBe(false);
  });
});
