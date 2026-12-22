import { describe, expect, it } from 'vitest';
import {
  facetedStep,
  measureMeshElement,
  meshEdges,
  meshFromStl,
  meshTessellation,
  meshVolume,
  mirroring,
  projectMeshes,
  rotation,
  transformMesh,
  translation,
  weldMesh,
} from './meshBody';

/** Triangle soup of an axis-aligned box from (0,0,0) to `s` (12 triangles, outward). */
function boxSoup(s: [number, number, number]): number[] {
  const c = (i: number) => [i & 1 ? s[0] : 0, i & 2 ? s[1] : 0, i & 4 ? s[2] : 0];
  const quads = [
    [0, 2, 3, 1],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
    [0, 4, 6, 2],
    [1, 3, 7, 5],
  ];
  return quads.flatMap(([a, b, d, e]) => [...c(a!), ...c(b!), ...c(d!), ...c(a!), ...c(d!), ...c(e!)]);
}

const box = () => {
  const soup = boxSoup([10, 20, 5]);
  return weldMesh(soup, Array.from({ length: soup.length / 3 }, (_, i) => i));
};

function asciiStl(soup: number[]): Uint8Array {
  let text = 'solid t\n';
  for (let i = 0; i < soup.length; i += 9) {
    text += 'facet normal 0 0 0\nouter loop\n';
    for (let k = 0; k < 9; k += 3) text += `vertex ${soup[i + k]} ${soup[i + k + 1]} ${soup[i + k + 2]}\n`;
    text += 'endloop\nendfacet\n';
  }
  return new TextEncoder().encode(`${text}endsolid t\n`);
}

describe('mesh bodies', () => {
  it('welds shared corners and finds the faces and edges of a box', () => {
    const body = box();
    expect(body.positions.length / 3).toBe(8);
    expect(meshVolume(body)).toBeCloseTo(1000, 6);
    const { faces, edges } = body.analysis;
    expect(faces).toHaveLength(6);
    expect(faces.every((f) => f.planar)).toBe(true);
    expect(faces.map((f) => f.area).reduce((a, b) => a + b)).toBeCloseTo(2 * (200 + 50 + 100), 6);
    expect(edges).toHaveLength(12);
    expect(edges.map((e) => e.length).reduce((a, b) => a + b)).toBeCloseTo(4 * (10 + 20 + 5), 6);
    const top = faces.find((f) => f.normal[2] > 0.99)!;
    top.center.forEach((v, k) => expect(v).toBeCloseTo([5, 10, 5][k]!, 9));
  });

  it('reads ASCII STL in a unit', () => {
    const body = meshFromStl(asciiStl(boxSoup([1, 2, 3])), 10);
    expect(meshVolume(body)).toBeCloseTo(6000, 6);
  });

  it('display mesh: triangles grouped by face, flat normals on planar faces', () => {
    const mesh = meshTessellation(box());
    expect(mesh.faceGroups).toHaveLength(6);
    expect(mesh.indices.length).toBe(36);
    expect(mesh.positions.length / 3).toBe(24); // 4 corners per face
    for (let i = 0; i < mesh.normals.length; i += 3) expect(Math.hypot(mesh.normals[i]!, mesh.normals[i + 1]!, mesh.normals[i + 2]!)).toBeCloseTo(1, 6);
    expect(meshEdges(box()).groups).toHaveLength(12);
  });

  it('transforms keep the volume positive, also mirroring', () => {
    const body = box();
    expect(meshVolume(transformMesh(body, translation([5, 5, 5])))).toBeCloseTo(1000, 6);
    const turned = transformMesh(body, rotation(90, [0, 0, 0], [0, 0, 1]));
    expect(meshVolume(turned)).toBeCloseTo(1000, 6);
    // x ∈ [0, 10], y ∈ [0, 20] turn into x ∈ [−20, 0], y ∈ [0, 10].
    expect(Math.min(...Array.from(turned.positions).filter((_, i) => i % 3 === 0))).toBeCloseTo(-20, 9);
    const mirrored = transformMesh(body, mirroring([0, 0, 0], [1, 0, 0]));
    expect(meshVolume(mirrored)).toBeCloseTo(1000, 6);
    expect(Math.min(...Array.from(mirrored.positions).filter((_, i) => i % 3 === 0))).toBeCloseTo(-10, 9);
  });

  it('measures faces, edges and the body', () => {
    const body = box();
    expect(measureMeshElement(body, 'body')).toMatchObject({ volume: expect.closeTo(1000, 6), size: [10, 20, 5] });
    expect(measureMeshElement(body, 'face', 0).area).toBeGreaterThan(0);
    expect(() => measureMeshElement(body, 'edge', 99)).toThrow(/no longer exists/);
  });

  it('hidden-line view: edges behind the body are hidden', () => {
    const d = 1 / Math.sqrt(3);
    const { visible, hidden } = projectMeshes([box()], { direction: [d, d, d], xDir: [Math.SQRT1_2, -Math.SQRT1_2, 0] });
    // Seen from the (+,+,+) corner: the three edges at the origin corner are hidden, nine are visible.
    expect(hidden.length / 4).toBe(3);
    expect(visible.length / 4).toBe(9);
  });

  it('faceted STEP: one point per vertex, one face per triangle, one plane per flat face', () => {
    const body = box();
    const text = new TextDecoder().decode(facetedStep([{ name: "Box 'A'", body }], 'MILLI', 1));
    expect(text.match(/CARTESIAN_POINT\(''/g)).toHaveLength(8 + 1); // + the placement origin
    expect(text.match(/=FACE_SURFACE\(/g)).toHaveLength(12);
    expect(text.match(/=PLANE\(/g)).toHaveLength(6);
    expect(text).toContain("FACETED_BREP('Box ''A'''");
    expect(text).toMatch(/END-ISO-10303-21;\n$/);
  });
});
