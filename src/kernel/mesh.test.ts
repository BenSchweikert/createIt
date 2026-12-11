import { describe, expect, it } from 'vitest';
import { checkMesh, concat, layFlat, weld } from './mesh';

// Unit cube as 12 outward-facing triangles over 8 shared vertices.
const cubePositions = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]);
const cubeIndices = new Uint32Array([
  0, 2, 1, 0, 3, 2, // bottom (z=0, normal -z)
  4, 5, 6, 4, 6, 7, // top
  0, 1, 5, 0, 5, 4, // front (y=0)
  1, 2, 6, 1, 6, 5, // right
  2, 3, 7, 2, 7, 6, // back
  3, 0, 4, 3, 4, 7, // left
]);
const cube = { positions: cubePositions, indices: cubeIndices };

describe('checkMesh', () => {
  it('accepts a closed, outward-oriented cube', () => {
    const r = checkMesh(cube);
    expect(r).toMatchObject({ triangles: 12, vertices: 8, watertight: true, boundaryEdges: 0, inconsistentEdges: 0 });
    expect(r.volume).toBeCloseTo(1);
    expect(r.area).toBeCloseTo(6);
    expect(r.bbox).toEqual({ min: [0, 0, 0], max: [1, 1, 1] });
  });

  it('finds a hole', () => {
    const r = checkMesh({ positions: cubePositions, indices: cubeIndices.slice(0, 33) });
    expect(r.watertight).toBe(false);
    expect(r.boundaryEdges).toBe(3);
  });

  it('finds a flipped triangle', () => {
    const indices = cubeIndices.slice();
    indices.set([0, 1, 2], 0);
    const r = checkMesh({ positions: cubePositions, indices });
    expect(r.watertight).toBe(false);
    expect(r.inconsistentEdges).toBeGreaterThan(0);
  });

  it('reports negative volume for an inside-out mesh', () => {
    const flipped = new Uint32Array(cubeIndices.length);
    for (let i = 0; i < cubeIndices.length; i += 3) flipped.set([cubeIndices[i]!, cubeIndices[i + 2]!, cubeIndices[i + 1]!], i);
    expect(checkMesh({ positions: cubePositions, indices: flipped }).volume).toBeCloseTo(-1);
  });

  it('counts degenerate triangles and non-manifold edges', () => {
    const indices = new Uint32Array([...cubeIndices, 0, 0, 1, 0, 1, 5]);
    const r = checkMesh({ positions: cubePositions, indices });
    expect(r.degenerateTriangles).toBe(1);
    expect(r.nonManifoldEdges).toBeGreaterThan(0);
  });
});

describe('weld and concat', () => {
  it('merges duplicate vertices per face into shared ones', () => {
    // Expand the cube to 36 separate vertices, as OpenCascade emits per face.
    const flat: number[] = [];
    for (const i of cubeIndices) flat.push(cubePositions[3 * i]!, cubePositions[3 * i + 1]!, cubePositions[3 * i + 2]!);
    const welded = weld(flat, Array.from({ length: 36 }, (_, i) => i));
    expect(welded.positions.length).toBe(24);
    expect(checkMesh(welded).watertight).toBe(true);
  });

  it('keeps two concatenated bodies separate and closed', () => {
    const r = checkMesh(concat([cube, cube]));
    expect(r.triangles).toBe(24);
    expect(r.watertight).toBe(true);
    expect(r.volume).toBeCloseTo(2);
  });
});

describe('layFlat', () => {
  // A point cloud of a 2 × 3 × 4 box from the origin.
  const box = new Float32Array([0, 0, 0, 2, 0, 0, 2, 3, 0, 0, 3, 0, 0, 0, 4, 2, 0, 4, 2, 3, 4, 0, 3, 4]);
  const extent = (p: Float32Array) => {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i++) {
      min[i % 3] = Math.min(min[i % 3]!, p[i]!);
      max[i % 3] = Math.max(max[i % 3]!, p[i]!);
    }
    return { min, max, size: max.map((v, k) => Math.round((v - min[k]!) * 1e4) / 1e4) };
  };

  it('puts the face with normal +X on the bed: the part is 2 mm high', () => {
    const [p] = layFlat([box], [1, 0, 0]);
    const e = extent(p!);
    expect(e.size[2]).toBe(2);
    expect(e.min[2]).toBeCloseTo(0, 6);
    // The points with x = 2 (on the chosen face) are now at the bottom.
    expect(p![5]).toBeCloseTo(0, 5);
    expect([...e.size].sort()).toEqual([2, 3, 4]);
  });

  it('the top face (+Z) turns upside down; the bottom face (−Z) changes nothing but the position', () => {
    expect(extent(layFlat([box], [0, 0, 1])[0]!).size).toEqual([2, 3, 4]);
    const [same] = layFlat([box], [0, 0, -1]);
    expect(same![14]).toBeCloseTo(4, 6);
    expect(same![0]).toBeCloseTo(-1, 6); // centred in X
  });

  it('a slanted face', () => {
    const [p] = layFlat([box], [0, Math.SQRT1_2, Math.SQRT1_2]);
    expect(extent(p!).min[2]).toBeCloseTo(0, 6);
  });
});
