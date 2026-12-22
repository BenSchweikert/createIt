/**
 * Kernel that adds mesh bodies to an exact (B-rep) kernel. Everything without a mesh body
 * goes to the exact kernel unchanged. As soon as a mesh body takes part, the exact solids
 * involved are tessellated finely and the operation runs on meshes (Manifold booleans);
 * the result is a mesh body from then on. Operations that need exact geometry (fillet,
 * chamfer, shell) refuse mesh bodies with a clear message.
 */
import type { MeasureResult, TessellationOptions, Vec3 } from '../core/geometry';
import type { P2, PlaneBasis } from '../core/sketch';
import { MM_PER, type LengthUnit } from '../core/units';
import { layFlat } from './mesh';
import { meshBoolean, meshPieces, vertexDistance } from './manifold';
import {
  MeshBody,
  elementPoints,
  facetedStep,
  isMeshBody,
  measureMeshElement,
  meshFromStl,
  meshEdges,
  meshTessellation,
  meshVolume,
  mirroring,
  projectMeshes,
  rotation,
  transformMesh,
  translation,
  weldMesh,
} from './meshBody';
import type { Edge2D, Loop2D, Region2D } from './sketch2d';
import type { EdgeInfo, EdgeMesh, ExactKernel, ExtrudeDirection, FaceInfo, GeometryKernel, HoleSpec, Outline2D, ProjectedView, Solid, TriangleMesh } from './types';

/** Exact solids are tessellated this finely before they meet a mesh body. */
const CONVERSION: TessellationOptions = { chordTolerance: 0.01, angularTolerance: 5 };

const asMesh = (s: Solid) => (isMeshBody(s) ? s : null);
const asSolid = (m: MeshBody) => m as unknown as Solid;

function refuse(what: string): never {
  throw new Error(`${what} are not possible on mesh bodies (dense STL meshes); use them on bodies built in createIt or imported from STEP`);
}

export class HybridKernel implements GeometryKernel {
  readonly name: string;
  private readonly converted = new WeakMap<object, MeshBody>();

  constructor(private readonly exact: ExactKernel) {
    this.name = `${exact.name} + Manifold`;
  }

  isMesh(solid: Solid): boolean {
    return isMeshBody(solid);
  }

  /** The solid as a mesh body (exact solids tessellated once). */
  private mesh(solid: Solid): MeshBody {
    const mesh = asMesh(solid);
    if (mesh) return mesh;
    let converted = this.converted.get(solid);
    if (!converted) {
      const t = this.exact.tessellate(solid, CONVERSION);
      converted = weldMesh(t.positions, t.indices, 1e-5);
      this.converted.set(solid, converted);
    }
    return converted;
  }

  private boolean(a: Solid, b: Solid, operation: 'add' | 'subtract' | 'intersect'): Solid {
    return asSolid(meshBoolean(this.mesh(a), this.mesh(b), operation));
  }

  importMesh(data: Uint8Array, scale: number): Solid {
    return asSolid(meshFromStl(data, scale));
  }

  box(size: Vec3, baseCenter: Vec3): Solid {
    return this.exact.box(size, baseCenter);
  }

  cylinder(radius: number, height: number, baseCenter: Vec3, axis?: Vec3): Solid {
    return this.exact.cylinder(radius, height, baseCenter, axis);
  }

  fuse(a: Solid, b: Solid): Solid {
    return asMesh(a) || asMesh(b) ? this.boolean(a, b, 'add') : this.exact.fuse(a, b);
  }

  cut(a: Solid, tool: Solid): Solid {
    return asMesh(a) || asMesh(tool) ? this.boolean(a, tool, 'subtract') : this.exact.cut(a, tool);
  }

  intersect(a: Solid, b: Solid): Solid {
    return asMesh(a) || asMesh(b) ? this.boolean(a, b, 'intersect') : this.exact.intersect(a, b);
  }

  piecesNear(solid: Solid, points: Vec3[]): Solid {
    const mesh = asMesh(solid);
    if (!mesh) return this.exact.piecesNear(solid, points);
    const pieces = meshPieces(mesh);
    if (pieces.length === 0) throw new Error('Nothing left of the extrusion');
    const chosen = new Set<MeshBody>();
    for (const point of points) {
      let best = pieces[0]!;
      let bestDistance = Infinity;
      for (const piece of pieces) {
        const d = vertexDistance(piece, point);
        if (d < bestDistance) [best, bestDistance] = [piece, d];
      }
      chosen.add(best);
    }
    // The pieces do not touch: appending their triangles is their union.
    const list = [...chosen];
    const positions = new Float64Array(list.reduce((n, m) => n + m.positions.length, 0));
    const indices = new Uint32Array(list.reduce((n, m) => n + m.indices.length, 0));
    let p = 0;
    let i = 0;
    for (const piece of list) {
      positions.set(piece.positions, p);
      for (let k = 0; k < piece.indices.length; k++) indices[i + k] = piece.indices[k]! + p / 3;
      p += piece.positions.length;
      i += piece.indices.length;
    }
    return asSolid(new MeshBody(positions, indices));
  }

  extrudeRegions(plane: PlaneBasis, regions: Region2D[], distance: number, direction: ExtrudeDirection): Solid {
    return this.exact.extrudeRegions(plane, regions, distance, direction);
  }

  extrudeOutlines(plane: PlaneBasis, outlines: Outline2D[], distance: number, direction: ExtrudeDirection): Solid {
    return this.exact.extrudeOutlines(plane, outlines, distance, direction);
  }

  sweepRegions(plane: PlaneBasis, regions: Region2D[], pathPlane: PlaneBasis, path: Edge2D[]): Solid {
    return this.exact.sweepRegions(plane, regions, pathPlane, path);
  }

  loftLoops(sections: { plane: PlaneBasis; loop: Loop2D }[], ruled: boolean): Solid {
    return this.exact.loftLoops(sections, ruled);
  }

  revolveRegions(plane: PlaneBasis, regions: Region2D[], axis: { origin: Vec3; dir: Vec3 }, angle: number, direction: ExtrudeDirection): Solid {
    return this.exact.revolveRegions(plane, regions, axis, angle, direction);
  }

  coilRegions(plane: PlaneBasis, regions: Region2D[], axis: { origin: Vec3; dir: Vec3 }, pitch: number, turns: number, leftHanded: boolean): Solid {
    return this.exact.coilRegions(plane, regions, axis, pitch, turns, leftHanded);
  }

  project(solids: Solid[], view: { direction: Vec3; xDir: Vec3 }, tolerance: number): ProjectedView {
    if (!solids.some(isMeshBody)) return this.exact.project(solids, view, tolerance);
    // With a mesh in the view every body is drawn as a mesh, so they hide each other.
    return projectMeshes(solids.map((s) => this.mesh(s)), view);
  }

  importFile(format: 'step' | 'stl', data: Uint8Array, scale: number): Solid {
    return this.exact.importFile(format, data, scale);
  }

  stepFile(bodies: { name: string; solid: Solid }[], unit: LengthUnit, flat?: Vec3): Uint8Array {
    if (!bodies.some((b) => isMeshBody(b.solid))) return this.exact.stepFile(bodies, unit, flat);
    // A mesh has no exact surfaces: the whole file becomes faceted (triangles).
    const meshes = bodies.map((b) => this.mesh(b.solid));
    const turned = flat ? layFlat(meshes.map((m) => Float32Array.from(m.positions)), flat) : null;
    const names = { mm: 'MILLI', cm: 'CENTI', m: 'METRE', in: 'INCH' } as const;
    return facetedStep(
      bodies.map((b, i) => ({ name: b.name, body: meshes[i]!, ...(turned ? { positions: turned[i]! } : {}) })),
      names[unit],
      1 / MM_PER[unit],
    );
  }

  measure(items: { solid: Solid; kind: 'face' | 'edge' | 'body'; index?: number }[]): MeasureResult {
    if (!items.some((item) => isMeshBody(item.solid))) return this.exact.measure(items);
    const elements = items.map((item) => {
      const mesh = asMesh(item.solid);
      return mesh ? measureMeshElement(mesh, item.kind, item.index) : this.exact.measure([item]).elements[0]!;
    });
    const result: MeasureResult = { elements };
    const [a, b] = items;
    if (a && b) {
      const points = (item: typeof a) => {
        const mesh = asMesh(item.solid);
        // Elements of exact bodies count with the whole body's vertices (approximation).
        return mesh ? elementPoints(mesh, item.kind, item.index) : elementPoints(this.mesh(item.solid), 'body');
      };
      result.distance = nearestPoints(points(a), points(b));
      const normal = (item: typeof a) => {
        const mesh = asMesh(item.solid);
        const face = mesh && item.kind === 'face' ? mesh.analysis.faces[item.index ?? -1] : undefined;
        return face?.planar ? face.normal : null;
      };
      const [na, nb] = [normal(a), normal(b)];
      if (na && nb) result.angle = (Math.acos(Math.min(1, Math.abs(na[0] * nb[0] + na[1] * nb[1] + na[2] * nb[2]))) * 180) / Math.PI;
    }
    return result;
  }

  faces(solid: Solid): FaceInfo[] {
    const mesh = asMesh(solid);
    return mesh ? mesh.analysis.faces.map(({ planar, center, normal }) => ({ planar, center, normal })) : this.exact.faces(solid);
  }

  edgeInfo(solid: Solid): EdgeInfo[] {
    const mesh = asMesh(solid);
    return mesh ? mesh.analysis.edges.map(({ mid }) => ({ mid })) : this.exact.edgeInfo(solid);
  }

  fillet(solid: Solid, edges: Vec3[], radius: number): Solid {
    if (isMeshBody(solid)) refuse('Fillets');
    return this.exact.fillet(solid, edges, radius);
  }

  chamfer(solid: Solid, edges: Vec3[], distance: number): Solid {
    if (isMeshBody(solid)) refuse('Chamfers');
    return this.exact.chamfer(solid, edges, distance);
  }

  shell(solid: Solid, openFaces: Vec3[], thickness: number): Solid {
    if (isMeshBody(solid)) refuse('Shells');
    return this.exact.shell(solid, openFaces, thickness);
  }

  holeTool(plane: PlaneBasis, centers: P2[], spec: HoleSpec): Solid {
    return this.exact.holeTool(plane, centers, spec);
  }

  translate(solid: Solid, vector: Vec3): Solid {
    const mesh = asMesh(solid);
    return mesh ? asSolid(transformMesh(mesh, translation(vector))) : this.exact.translate(solid, vector);
  }

  rotate(solid: Solid, angle: number, origin: Vec3, axis: Vec3): Solid {
    const mesh = asMesh(solid);
    return mesh ? asSolid(transformMesh(mesh, rotation(angle, origin, axis))) : this.exact.rotate(solid, angle, origin, axis);
  }

  mirror(solid: Solid, origin: Vec3, normal: Vec3): Solid {
    const mesh = asMesh(solid);
    return mesh ? asSolid(transformMesh(mesh, mirroring(origin, normal))) : this.exact.mirror(solid, origin, normal);
  }

  volume(solid: Solid): number {
    const mesh = asMesh(solid);
    return mesh ? meshVolume(mesh) : this.exact.volume(solid);
  }

  tessellate(solid: Solid, options: TessellationOptions): TriangleMesh {
    const mesh = asMesh(solid);
    return mesh ? meshTessellation(mesh) : this.exact.tessellate(solid, options);
  }

  edges(solid: Solid, options: TessellationOptions): EdgeMesh {
    const mesh = asMesh(solid);
    return mesh ? meshEdges(mesh) : this.exact.edges(solid, options);
  }
}

/** Closest pair between two point sets; large sets are thinned so it stays quick. */
function nearestPoints(a: Vec3[], b: Vec3[]): { value: number; from: Vec3; to: Vec3 } {
  const limit = 4000;
  const thin = (list: Vec3[]) => (list.length <= limit ? list : list.filter((_, i) => i % Math.ceil(list.length / limit) === 0));
  const [pa, pb] = [thin(a), thin(b)];
  let best = { value: Infinity, from: pa[0] ?? ([0, 0, 0] as Vec3), to: pb[0] ?? ([0, 0, 0] as Vec3) };
  for (const p of pa) {
    for (const q of pb) {
      const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      if (d < best.value) best = { value: d, from: p, to: q };
    }
  }
  return best;
}
