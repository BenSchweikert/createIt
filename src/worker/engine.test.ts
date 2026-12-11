/**
 * Engine tests with the real OpenCascade kernel and the real module worker parts.
 * Exported files are read back with independent parsers written here.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import type { FeatureInstance, TessellationOptions } from '../core/geometry';
import { checkMesh, weld } from '../kernel/mesh';
import { createOcctKernel } from '../kernel/occt/OcctKernel';
import { GeometryEngine } from './engine';
import { workerModules } from './modules';

const display: TessellationOptions = { chordTolerance: 0.05, angularTolerance: 10 };
const high: TessellationOptions = { chordTolerance: 0.01, angularTolerance: 5 };

let engine: GeometryEngine;
beforeAll(async () => {
  engine = new GeometryEngine(await createOcctKernel(), workerModules);
});

let n = 0;
function feature(type: string, params: Record<string, unknown>): FeatureInstance {
  return { id: `f${n++}`, type: `feature-primitives.${type}`, version: 1, name: type, params };
}
const box = (size: number, extra: Record<string, unknown> = {}) =>
  feature('box', { length: size, width: size, height: size, x: 0, y: 0, z: 0, operation: 'join', ...extra });
const cylinder = (diameter: number, height: number, extra: Record<string, unknown> = {}) =>
  feature('cylinder', { diameter, height, x: 0, y: 0, z: 0, operation: 'join', ...extra });

/** Independent binary STL reader: returns welded mesh in file units. */
function readBinaryStl(data: Uint8Array) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = view.getUint32(80, true);
  expect(data.byteLength).toBe(84 + 50 * count);
  const positions: number[] = [];
  for (let t = 0; t < count; t++) {
    const base = 84 + 50 * t + 12;
    for (let k = 0; k < 9; k++) positions.push(view.getFloat32(base + 4 * k, true));
  }
  return weld(positions, Array.from({ length: count * 3 }, (_, i) => i), 1e-4);
}

describe('acceptance: 20 mm cube', () => {
  it('has a volume of 8000 mm³ within 0.1 % in the exported STL', () => {
    const result = engine.regenerate([box(20)], display);
    expect(result.errors).toEqual([]);
    expect(result.bodies).toHaveLength(1);
    expect(result.bodies[0]!.volume).toBeCloseTo(8000, 6);

    const exported = engine.export({ exporterId: 'export-stl.stl', name: 'cube', unit: 'mm', tessellation: high });
    expect(exported.report.watertight).toBe(true);
    expect(exported.report.degenerateTriangles).toBe(0);

    const reread = checkMesh(readBinaryStl(exported.data));
    expect(reread.watertight).toBe(true);
    expect(Math.abs(reread.volume - 8000) / 8000).toBeLessThan(0.001);
    expect(reread.bbox.min).toEqual([-10, -10, 0]);
    expect(reread.bbox.max).toEqual([10, 10, 20]);
  });

  it('writes a valid 3MF package in millimetres', () => {
    engine.regenerate([box(20)], display);
    const exported = engine.export({ exporterId: 'export-3mf.3mf', name: 'cube & co', unit: 'mm', tessellation: high });
    const files = unzipSync(exported.data);
    expect(Object.keys(files).sort()).toEqual(['3D/3dmodel.model', '[Content_Types].xml', '_rels/.rels']);
    const xml = strFromU8(files['3D/3dmodel.model']!);
    expect(xml).toContain('unit="millimeter"');
    expect(xml).toContain('cube &amp; co');
    const vertices = [...xml.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)].flatMap((m) => [m[1], m[2], m[3]].map(Number));
    const triangles = [...xml.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"\/>/g)].flatMap((m) => [m[1], m[2], m[3]].map(Number));
    expect(vertices).toHaveLength(8 * 3);
    const report = checkMesh({ positions: new Float32Array(vertices), indices: new Uint32Array(triangles) });
    expect(report.watertight).toBe(true);
    expect(report.volume).toBeCloseTo(8000, 3);
  });
});

describe('units', () => {
  it('scales the exported coordinates to the chosen unit', () => {
    engine.regenerate([box(25.4)], display);
    const inch = checkMesh(readBinaryStl(engine.export({ exporterId: 'export-stl.stl', name: 'c', unit: 'in', tessellation: high }).data));
    expect(inch.volume).toBeCloseTo(1, 4);
    const cm = checkMesh(readBinaryStl(engine.export({ exporterId: 'export-stl.stl', name: 'c', unit: 'cm', tessellation: high }).data));
    expect(cm.volume).toBeCloseTo(2.54 ** 3, 3);
  });
});

describe('tessellation quality', () => {
  it('approximates a cylinder better with a finer chord tolerance', () => {
    engine.regenerate([cylinder(20, 10)], display);
    const exact = Math.PI * 10 * 10 * 10;
    const coarse = engine.export({ exporterId: 'export-stl.stl', name: 'c', unit: 'mm', tessellation: { chordTolerance: 0.5, angularTolerance: 30 } });
    const fine = engine.export({ exporterId: 'export-stl.stl', name: 'c', unit: 'mm', tessellation: high });
    expect(coarse.report.watertight && fine.report.watertight).toBe(true);
    expect(fine.report.triangles).toBeGreaterThan(coarse.report.triangles);
    const error = (v: number) => Math.abs(v - exact) / exact;
    expect(error(fine.report.volume)).toBeLessThan(error(coarse.report.volume));
    expect(error(fine.report.volume)).toBeLessThan(0.001);
  });
});

describe('feature operations', () => {
  it('cuts a hole and keeps the result watertight', () => {
    const result = engine.regenerate([box(20), cylinder(8, 20, { operation: 'cut' })], display);
    expect(result.errors).toEqual([]);
    expect(result.bodies[0]!.volume).toBeCloseTo(8000 - Math.PI * 16 * 20, 3);
    const exported = engine.export({ exporterId: 'export-stl.stl', name: 'c', unit: 'mm', tessellation: high });
    expect(exported.report.watertight).toBe(true);
  });

  it('joins overlapping solids and creates separate bodies on request', () => {
    const joined = engine.regenerate([box(20), box(20, { x: 10 })], display);
    expect(joined.bodies).toHaveLength(1);
    expect(joined.bodies[0]!.volume).toBeCloseTo(30 * 20 * 20, 3);
    const separate = engine.regenerate([box(20), box(10, { x: 40, operation: 'newBody' })], display);
    expect(separate.bodies).toHaveLength(2);
    const exported = engine.export({ exporterId: 'export-3mf.3mf', name: 'two', unit: 'mm', tessellation: high });
    expect(exported.bodies).toBe(2);
    expect(strFromU8(unzipSync(exported.data)['3D/3dmodel.model']!)).toContain('<item objectid="2"/>');
  });

  it('reports a failing feature and keeps the others', () => {
    const bad = box(20, { length: -5 });
    const result = engine.regenerate([box(20), bad, cylinder(5, 5, { operation: 'cut', x: 50 })], display);
    expect(result.errors.map((e) => e.featureId)).toEqual([bad.id]);
    expect(result.bodies).toHaveLength(1);
  });

  it('rejects a cut without a body and unknown feature types', () => {
    const cut = cylinder(5, 5, { operation: 'cut' });
    const unknown: FeatureInstance = { id: 'u', type: 'nope.feature', version: 1, name: 'x', params: {} };
    const result = engine.regenerate([cut, unknown], display);
    expect(result.errors.map((e) => e.featureId)).toEqual([cut.id, 'u']);
    expect(() => engine.export({ exporterId: 'export-stl.stl', name: 'x', unit: 'mm', tessellation: high })).toThrow(/no bodies/);
  });

  it('writes ASCII STL on request', () => {
    engine.regenerate([box(10)], display);
    const text = new TextDecoder().decode(
      engine.export({ exporterId: 'export-stl.stl', name: 'my part', unit: 'mm', tessellation: high, options: { ascii: true } }).data,
    );
    expect(text.startsWith('solid my_part\n')).toBe(true);
    expect(text.match(/facet normal/g)).toHaveLength(12);
    expect(text.trimEnd().endsWith('endsolid my_part')).toBe(true);
  });
});

describe('sketch + extrusion', () => {
  const sketch = (id: string, plane: 'xy' | 'xz' | 'yz', withHole = false): FeatureInstance => ({
    id,
    type: 'sketch-core.sketch',
    version: 1,
    name: id,
    params: {
      plane,
      points: [
        { id: 'o', x: 0, y: 0, fixed: true },
        { id: 'p2', x: 40, y: 0 },
        { id: 'p3', x: 40, y: 20 },
        { id: 'p4', x: 0, y: 20 },
        { id: 'c', x: 10, y: 10 },
      ],
      entities: [
        { id: 'e1', kind: 'line', p1: 'o', p2: 'p2' },
        { id: 'e2', kind: 'line', p1: 'p2', p2: 'p3' },
        { id: 'e3', kind: 'line', p1: 'p3', p2: 'p4' },
        { id: 'e4', kind: 'line', p1: 'p4', p2: 'o' },
        ...(withHole ? [{ id: 'e5', kind: 'circle', center: 'c', radius: 5 }] : []),
      ],
      constraints: [],
      dimensions: [],
    },
  });
  const extrude = (sketchId: string, extra: Record<string, unknown> = {}): FeatureInstance => ({
    id: `x${n++}`,
    type: 'feature-extrude.extrude',
    version: 1,
    name: 'Extrusion',
    params: { sketchId, profiles: [[30, 10]], distance: 10, direction: 'normal', operation: 'join', ...extra },
  });
  const bbox = () => engine.export({ exporterId: 'export-stl.stl', name: 'x', unit: 'mm', tessellation: high }).report.bbox;

  it('extrudes a rectangle with a hole; the sketch itself makes no body', () => {
    const result = engine.regenerate([sketch('s1', 'xy', true), extrude('s1')], display);
    expect(result.errors).toEqual([]);
    expect(result.bodies).toHaveLength(1);
    expect(result.bodies[0]!.volume).toBeCloseTo((800 - Math.PI * 25) * 10, 3);
    expect(bbox()).toEqual({ min: [0, 0, 0], max: [40, 20, 10] });
  });

  it('extrudes both profiles when the circle region is picked too', () => {
    const result = engine.regenerate([sketch('s1', 'xy', true), extrude('s1', { profiles: [[30, 10], [10, 10]] })], display);
    expect(result.bodies[0]!.volume).toBeCloseTo(8000, 3);
  });

  it('extrudes in direction 2 and symmetrically', () => {
    engine.regenerate([sketch('s1', 'xy'), extrude('s1', { direction: 'reversed' })], display);
    expect(bbox()).toEqual({ min: [0, 0, -10], max: [40, 20, 0] });
    engine.regenerate([sketch('s1', 'xy'), extrude('s1', { direction: 'symmetric' })], display);
    expect(bbox()).toEqual({ min: [0, 0, -5], max: [40, 20, 5] });
  });

  it('uses the Inventor sketch axes on the XZ and YZ planes', () => {
    engine.regenerate([sketch('s1', 'xz'), extrude('s1')], display);
    // XZ: sketch x = X, sketch y = -Z, extrusion along +Y.
    expect(bbox()).toEqual({ min: [0, 0, -20], max: [40, 10, 0] });
    engine.regenerate([sketch('s1', 'yz'), extrude('s1')], display);
    // YZ: sketch x = -Z, sketch y = Y, extrusion along +X.
    expect(bbox()).toEqual({ min: [0, 0, -40], max: [10, 20, 0] });
  });

  it('cuts with a second sketch', () => {
    const hole: FeatureInstance = {
      ...sketch('s2', 'xy'),
      params: {
        plane: 'xy',
        points: [{ id: 'o', x: 0, y: 0, fixed: true }, { id: 'c', x: 30, y: 10 }],
        entities: [{ id: 'k', kind: 'circle', center: 'c', radius: 4 }],
        constraints: [],
        dimensions: [],
      },
    };
    const result = engine.regenerate(
      [sketch('s1', 'xy'), extrude('s1'), hole, extrude('s2', { profiles: [[30, 10]], operation: 'cut', direction: 'symmetric', distance: 50 })],
      display,
    );
    expect(result.errors).toEqual([]);
    expect(result.bodies[0]!.volume).toBeCloseTo(8000 - Math.PI * 16 * 10, 3);
    expect(engine.export({ exporterId: 'export-stl.stl', name: 'x', unit: 'mm', tessellation: high }).report.watertight).toBe(true);
  });

  it('reports a profile that no longer exists and a missing sketch', () => {
    const lost = extrude('s1', { profiles: [[100, 100]] });
    const orphan = extrude('nope');
    const result = engine.regenerate([sketch('s1', 'xy'), lost, orphan], display);
    expect(result.errors.map((e) => e.featureId)).toEqual([lost.id, orphan.id]);
  });
});

describe('revolve, faces and sketches on faces', () => {
  /** Rectangle x 5..10, y 0..20 with an axis line on x = 0 (construction). */
  const profileSketch: FeatureInstance = {
    id: 'rs',
    type: 'sketch-core.sketch',
    version: 1,
    name: 'rs',
    params: {
      plane: 'xy',
      points: [
        { id: 'o', x: 0, y: 0, fixed: true },
        { id: 'a', x: 5, y: 0 },
        { id: 'b', x: 10, y: 0 },
        { id: 'c', x: 10, y: 20 },
        { id: 'd', x: 5, y: 20 },
        { id: 't', x: 0, y: 30 },
      ],
      entities: [
        { id: 'e1', kind: 'line', p1: 'a', p2: 'b' },
        { id: 'e2', kind: 'line', p1: 'b', p2: 'c' },
        { id: 'e3', kind: 'line', p1: 'c', p2: 'd' },
        { id: 'e4', kind: 'line', p1: 'd', p2: 'a' },
        { id: 'ax', kind: 'line', p1: 'o', p2: 't', construction: true },
      ],
      constraints: [],
      dimensions: [],
    },
  };
  const revolve = (extra: Record<string, unknown> = {}): FeatureInstance => ({
    id: `r${n++}`,
    type: 'feature-revolve.revolve',
    version: 1,
    name: 'Drehung',
    params: { sketchId: 'rs', profiles: [[7, 10]], axis: 'ax', extent: 'full', angle: 360, direction: 'normal', operation: 'join', ...extra },
  });

  it('revolves a profile around a construction line into a tube', () => {
    const result = engine.regenerate([profileSketch, revolve()], display);
    expect(result.errors).toEqual([]);
    expect(result.bodies[0]!.volume).toBeCloseTo(Math.PI * (100 - 25) * 20, 2);
    expect(engine.export({ exporterId: 'export-stl.stl', name: 'x', unit: 'mm', tessellation: high }).report.watertight).toBe(true);
  });

  it('revolves by an angle, also symmetric', () => {
    const quarter = Math.PI * 75 * 20 / 4;
    expect(engine.regenerate([profileSketch, revolve({ extent: 'angle', angle: 90 })], display).bodies[0]!.volume).toBeCloseTo(quarter, 2);
    expect(engine.regenerate([profileSketch, revolve({ extent: 'angle', angle: 90, direction: 'symmetric' })], display).bodies[0]!.volume).toBeCloseTo(quarter, 2);
  });

  it('reports a missing axis line', () => {
    const bad = revolve({ axis: 'nope' });
    expect(engine.regenerate([profileSketch, bad], display).errors.map((e) => e.featureId)).toEqual([bad.id]);
  });

  it('describes planar faces with sketch planes; the top face of a box faces +Z', () => {
    const result = engine.regenerate([box(20)], display);
    const faces = result.bodies[0]!.faces;
    expect(faces).toHaveLength(6);
    expect(faces.every((f) => f.plane)).toBe(true);
    expect(faces.reduce((sum, f) => sum + f.count, 0)).toBe(result.bodies[0]!.indices.length);
    const top = faces.find((f) => f.plane!.normal[2] > 0.99)!.plane!;
    expect(top.origin).toEqual([0, 0, 20]);
    expect(top.xDir.map((v) => Math.round(v * 1e9) / 1e9)).toEqual([1, 0, 0]);
    expect(top.yDir.map((v) => Math.round(v * 1e9) / 1e9)).toEqual([0, 1, 0]);
  });

  it('extrudes a sketch placed on a face (join on top of the box)', () => {
    const top = engine.regenerate([box(20)], display).bodies[0]!.faces.find((f) => f.plane!.normal[2] > 0.99)!.plane!;
    const onFace: FeatureInstance = {
      id: 'fs',
      type: 'sketch-core.sketch',
      version: 1,
      name: 'fs',
      params: {
        plane: top,
        points: [{ id: 'o', x: 0, y: 0, fixed: true }, { id: 'c', x: 0, y: 0 }],
        entities: [{ id: 'k', kind: 'circle', center: 'c', radius: 5 }],
        constraints: [],
        dimensions: [],
      },
    };
    const boss: FeatureInstance = {
      id: 'boss',
      type: 'feature-extrude.extrude',
      version: 1,
      name: 'E',
      params: { sketchId: 'fs', profiles: [[0, 0]], distance: 10, direction: 'normal', operation: 'join' },
    };
    const result = engine.regenerate([box(20), onFace, boss], display);
    expect(result.errors).toEqual([]);
    expect(result.bodies[0]!.volume).toBeCloseTo(8000 + Math.PI * 25 * 10, 2);
    const hole = { ...boss, id: 'hole', params: { ...boss.params, operation: 'cut', direction: 'reversed', extent: 'throughAll' } };
    expect(engine.regenerate([box(20), onFace, hole], display).bodies[0]!.volume).toBeCloseTo(8000 - Math.PI * 25 * 20, 2);
    const toNext = { ...hole, id: 'next', params: { ...hole.params, extent: 'toNext' } };
    expect(engine.regenerate([box(20), onFace, toNext], display).bodies[0]!.volume).toBeCloseTo(8000 - Math.PI * 25 * 20, 2);
  });
});

describe('work plane tangent to a round face', () => {
  const feat = (id: string, type: string, params: Record<string, unknown>): FeatureInstance => ({ id, type, version: 1, name: id, params });

  it('reports axis, radius and side of cylindrical faces (pipe: shaft outside, bore inside)', () => {
    const rod = cylinder(20, 60);
    const bore = cylinder(16, 60, { operation: 'cut' });
    const faces = engine.regenerate([rod, bore], display).bodies[0]!.faces.filter((f) => f.cylinder);
    expect(faces.map((f) => [f.cylinder!.radius, f.cylinder!.convex]).sort()).toEqual([
      [10, true],
      [8, false],
    ].sort());
    for (const f of faces) {
      expect(Math.abs(f.cylinder!.axis[2])).toBeCloseTo(1, 9);
      expect(f.cylinder!.origin.map((v) => Math.round(v * 1e6) / 1e6 + 0)).toEqual([0, 0, 30]);
    }
  });

  it('builds a branch on a rod, and the plane follows a changed diameter', () => {
    const rod = cylinder(20, 60);
    const cyl = engine.regenerate([rod], display).bodies[0]!.faces.find((f) => f.cylinder)!.cylinder!;
    const plane = feat('wp', 'feature-workplane.tangent', { bodyId: rod.id, cylinder: cyl, angle: 0, position: 0, offset: 15 });
    const sketch = (basis: unknown) =>
      feat('sk', 'sketch-core.sketch', {
        plane: basis,
        points: [{ id: 'o', x: 0, y: 0, fixed: true }, { id: 'c', x: 0, y: 0 }],
        entities: [{ id: 'k', kind: 'circle', center: 'c', radius: 5 }],
        constraints: [],
        dimensions: [],
      });
    const result = engine.regenerate([rod, plane], display);
    expect(result.errors).toEqual([]);
    const basis = result.workPlanes[0]!.plane;
    expect(basis.origin.map((v) => Math.round(v * 1e6) / 1e6 + 0)).toEqual([25, 0, 30]); // vertical axis: 0° = +X
    const branch = feat('br', 'feature-extrude.extrude', { sketchId: 'sk', profiles: [[0, 0]], distance: 25, direction: 'reversed', operation: 'join' });
    const built = engine.regenerate([rod, plane, sketch(basis), branch], display);
    expect(built.errors).toEqual([]);
    const rodVolume = Math.PI * 100 * 60;
    const volume = built.bodies[0]!.volume;
    expect(volume).toBeGreaterThan(rodVolume + Math.PI * 25 * 15);
    expect(volume).toBeLessThan(rodVolume + Math.PI * 25 * 25);
    // A sketch bound to the work plane (planeRef) follows it: offset 15 → 5 makes the branch shorter.
    const bound = { ...sketch(basis), params: { ...sketch(basis).params, planeRef: 'wp' } };
    const nearer = { ...plane, params: { ...plane.params, offset: 5 } };
    const moved = engine.regenerate([rod, nearer, bound, branch], display);
    expect(moved.errors).toEqual([]);
    expect(moved.bodies[0]!.volume).toBeLessThan(volume - Math.PI * 25 * 9);
    // "To next": the branch ends exactly at the round surface (no gap, nothing inside the rod).
    const toNext = { ...branch, id: 'tn', params: { ...branch.params, extent: 'toNext' } };
    const flush = engine.regenerate([rod, plane, sketch(basis), toNext], display);
    expect(flush.errors).toEqual([]);
    const outside = Math.PI * 25 * 15;
    expect(flush.bodies[0]!.volume).toBeGreaterThan(rodVolume + outside);
    expect(flush.bodies[0]!.volume).toBeLessThan(rodVolume + outside + Math.PI * 25 * (10 - Math.sqrt(75)));
    // Pointing away from the rod there is nothing to reach.
    const away = { ...toNext, id: 'away', params: { ...toNext.params, direction: 'normal' } };
    expect(engine.regenerate([rod, plane, sketch(basis), away], display).errors.map((e) => e.featureId)).toEqual(['away']);
    // diameter 20 → 30: the plane moves out with the surface
    const thicker = { ...rod, params: { ...rod.params, diameter: 30 } };
    expect(engine.regenerate([thicker, plane], display).workPlanes[0]!.plane.origin[0]).toBeCloseTo(30, 6);
  });
});

describe('phase 5 features', () => {
  const feat = (type: string, params: Record<string, unknown>): FeatureInstance => ({ id: `p${n++}`, type, version: 1, name: type, params });
  const cube = () => box(20); // x,y in -10..10, z 0..20, id from box()
  const bodyOf = (features: FeatureInstance[]) => features[0]!.id;
  const vol = (features: FeatureInstance[]) => {
    const r = engine.regenerate(features, display);
    expect(r.errors).toEqual([]);
    return r.bodies[0]!.volume;
  };

  it('reports edge midpoints and face centres for picking', () => {
    const r = engine.regenerate([cube()], display);
    const body = r.bodies[0]!;
    expect(body.edgeGroups).toHaveLength(12);
    expect(body.edgeGroups.reduce((s, g) => s + g.count, 0) * 6).toBe(body.edges.length);
    expect(body.edgeGroups.some((g) => g.mid.join() === '10,0,20')).toBe(true);
    expect(body.faces.map((f) => f.center.map(Math.round).join())).toContain('0,0,20');
  });

  it('fillets and chamfers referenced edges, and reports vanished edges', () => {
    const c = cube();
    expect(vol([c, feat('feature-fillet.fillet', { body: c.id, edges: [[10, 0, 20]], radius: 3 })])).toBeCloseTo(8000 - 20 * (9 - (Math.PI * 9) / 4), 2);
    expect(vol([c, feat('feature-fillet.chamfer', { body: c.id, edges: [[10, 0, 20], [-10, 0, 20]], distance: 2 })])).toBeCloseTo(8000 - 2 * 20 * 2, 2);
    const lost = feat('feature-fillet.fillet', { body: c.id, edges: [[50, 50, 50]], radius: 1 });
    expect(engine.regenerate([c, lost], display).errors[0]).toMatchObject({ featureId: lost.id, message: '1 selected edges no longer exist in the body' });
  });

  it('shells a box inwards with an open top', () => {
    const c = cube();
    expect(vol([c, feat('feature-shell.shell', { body: bodyOf([c]), faces: [[0, 0, 20]], thickness: 2 })])).toBeCloseTo(8000 - 16 * 16 * 18, 2);
  });

  it('drills simple, counterbored and countersunk holes from sketch points', () => {
    const c = cube();
    const top = engine.regenerate([c], display).bodies[0]!.faces.find((f) => f.plane?.normal[2] === 1)!.plane!;
    const points: FeatureInstance = {
      ...feat('sketch-core.sketch', {}),
      params: {
        plane: top,
        points: [{ id: 'o', x: 0, y: 0, fixed: true }, { id: 'h1', x: -5, y: 0 }, { id: 'h2', x: 5, y: 0 }],
        entities: [],
        constraints: [],
        dimensions: [],
      },
    };
    const hole = (extra: Record<string, unknown>) =>
      feat('feature-hole.hole', {
        sketchId: points.id,
        points: ['h1', 'h2'],
        kind: 'simple',
        diameter: 4,
        extent: 'distance',
        depth: 10,
        counterboreDiameter: 8,
        counterboreDepth: 3,
        countersinkDiameter: 8,
        countersinkAngle: 90,
        ...extra,
      });
    const cyl = (r: number, h: number) => Math.PI * r * r * h;
    expect(vol([c, points, hole({})])).toBeCloseTo(8000 - 2 * cyl(2, 10), 1);
    expect(vol([c, points, hole({ extent: 'throughAll' })])).toBeCloseTo(8000 - 2 * cyl(2, 20), 1);
    expect(vol([c, points, hole({ kind: 'counterbore' })])).toBeCloseTo(8000 - 2 * (cyl(4, 3) + cyl(2, 7)), 1);
    // 90° countersink from Ø8 to Ø4: a cone frustum of height 2 on top of the Ø4 bore.
    const frustum = (Math.PI * 2 * (16 + 8 + 4)) / 3;
    expect(vol([c, points, hole({ kind: 'countersink' })])).toBeCloseTo(8000 - 2 * (frustum + cyl(2, 8)), 1);
    // Fit: Ø4 + 2 × 0.2 clearance; without `fit` the clearance is ignored.
    expect(vol([c, points, hole({ fit: true, clearance: 0.2 })])).toBeCloseTo(8000 - 2 * cyl(2.2, 10), 1);
    expect(vol([c, points, hole({ fit: false, clearance: 0.2 })])).toBeCloseTo(8000 - 2 * cyl(2, 10), 1);
  });

  it('patterns a feature rectangularly and circularly', () => {
    const plate = box(100, { height: 5 });
    const pin = feat('feature-primitives.cylinder', { diameter: 4, height: 5, x: -40, y: -40, z: 5, operation: 'join' });
    const pinVolume = Math.PI * 4 * 5;
    const rect = feat('feature-pattern.rectangular', {
      mode: 'features', features: [pin.id], axis1: 'x', reverse1: false, count1: 3, spacing1: 20,
      useDirection2: true, axis2: 'y', reverse2: false, count2: 2, spacing2: 30,
    });
    expect(vol([plate, pin, rect])).toBeCloseTo(100 * 100 * 5 + 6 * pinVolume, 1);
    const hole = feat('feature-primitives.cylinder', { diameter: 6, height: 5, x: 30, y: 0, z: 0, operation: 'cut' });
    const circ = feat('feature-pattern.circular', { mode: 'features', features: [hole.id], axis: 'z', count: 6, angle: 360 });
    expect(vol([plate, hole, circ])).toBeCloseTo(100 * 100 * 5 - 6 * Math.PI * 9 * 5, 1);
  });

  it('mirrors features and whole bodies across planes, incl. a work plane', () => {
    const c = cube();
    const boss = feat('feature-primitives.cylinder', { diameter: 4, height: 5, x: 5, y: 0, z: 20, operation: 'join' });
    const mirror = feat('feature-mirror.mirror', { mode: 'features', features: [boss.id], plane: { kind: 'origin', id: 'yz' } });
    expect(vol([c, boss, mirror])).toBeCloseTo(8000 + 2 * Math.PI * 4 * 5, 1);
    const wp = feat('feature-workplane.offset', { base: { kind: 'origin', id: 'yz' }, offset: 10 });
    const result = engine.regenerate([c, wp], display);
    expect(result.workPlanes).toHaveLength(1);
    expect(result.workPlanes[0]!.plane.origin).toEqual([10, 0, 0]);
    const whole = feat('feature-mirror.mirror', { mode: 'body', features: [], plane: { kind: 'workPlane', featureId: wp.id } });
    expect(vol([c, wp, whole])).toBeCloseTo(16000, 1); // mirrored cube touches the original at x = 10
  });
});

describe('several bodies', () => {
  it('exports only the chosen bodies', () => {
    const result = engine.regenerate([box(20), box(10, { x: 40, operation: 'newBody' })], display);
    expect(result.bodies.map((b) => b.name)).toEqual(['1', '2']);
    const both = engine.export({ exporterId: 'export-stl.stl', name: 'c', unit: 'mm', tessellation: high });
    expect(both.bodies).toBe(2);
    expect(both.exactVolume).toBeCloseTo(9000, 3);
    const second = engine.export({ exporterId: 'export-stl.stl', name: 'c', unit: 'mm', tessellation: high, bodyIds: [result.bodies[1]!.id] });
    expect(second.bodies).toBe(1);
    expect(second.exactVolume).toBeCloseTo(1000, 3);
    expect(checkMesh(readBinaryStl(second.data)).volume).toBeCloseTo(1000, 2);
    expect(() => engine.export({ exporterId: 'export-stl.stl', name: 'c', unit: 'mm', tessellation: high, bodyIds: [] })).toThrow('No bodies selected');
  });
});
