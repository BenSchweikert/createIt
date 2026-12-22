import type { CylinderData, FeatureInstance, FeatureOperation, MeasureResult, TessellationOptions, Vec3 } from '../core/geometry';
import type { P2, PlaneBasis } from '../core/sketch';
import type { Edge2D, Loop2D, Region2D } from './sketch2d';
import type { LengthUnit } from '../core/units';

/** Opaque handle to a solid inside the kernel. */
export interface Solid {
  readonly __brand: 'Solid';
}

export interface TriangleMesh {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  /** Index ranges per B-rep face, in the order of `faces()`. */
  faceGroups: { start: number; count: number }[];
}

export interface FaceInfo {
  planar: boolean;
  /** Centre of mass of the face (its fingerprint for references). */
  center: Vec3;
  /** Outward normal; only meaningful for planar faces. */
  normal: Vec3;
  /** Cylindrical faces: their axis and radius (for tangent work planes). */
  cylinder?: CylinderData;
}

export interface EdgeInfo {
  /** Point in the middle of the edge (its fingerprint for references). */
  mid: Vec3;
}

/** Display segments of all edges, grouped per B-rep edge in the order of `edgeInfo()`. */
export interface EdgeMesh {
  segments: Float32Array;
  /** Ranges in segments (pairs of points). */
  groups: { start: number; count: number }[];
}

export interface HoleSpec {
  diameter: number;
  /** Depth of the cylindrical part, mm; measured from the sketch plane into the material. */
  depth: number;
  counterbore?: { diameter: number; depth: number };
  countersink?: { diameter: number; angle: number };
}

export interface ProjectedView {
  visible: Float32Array;
  hidden: Float32Array;
}

/** Piece of a closed outline (font glyphs): straight or Bézier, ending at `to`. */
export type OutlineSegment =
  | { kind: 'line'; to: P2 }
  | { kind: 'quad'; c: P2; to: P2 }
  | { kind: 'cubic'; c1: P2; c2: P2; to: P2 };

/** A closed outline in plane coordinates; holes are found by nesting, not by orientation. */
export interface Outline2D {
  start: P2;
  segments: OutlineSegment[];
}

/**
 * Geometry kernel. OpenCascade is the first implementation; features and
 * exporters only talk to this interface, so another kernel can be added as an
 * adapter without touching them.
 */
export interface GeometryKernel {
  readonly name: string;
  /** Box with its base centred on `baseCenter`, extending along +Z. */
  box(size: Vec3, baseCenter: Vec3): Solid;
  /** Cylinder standing on `baseCenter` along `axis` (default +Z). */
  cylinder(radius: number, height: number, baseCenter: Vec3, axis?: Vec3): Solid;
  fuse(a: Solid, b: Solid): Solid;
  /** The connected pieces of `solid` nearest to each point, fused (e.g. the part of a cut that starts at a sketch). */
  piecesNear(solid: Solid, points: Vec3[]): Solid;
  cut(a: Solid, tool: Solid): Solid;
  intersect(a: Solid, b: Solid): Solid;
  /**
   * Extrudes sketch regions. `normal` extrudes along the plane normal, `reversed`
   * against it, `symmetric` half to each side.
   */
  extrudeRegions(plane: PlaneBasis, regions: Region2D[], distance: number, direction: ExtrudeDirection): Solid;
  /** Extrudes closed outlines (e.g. text); outlines inside others become holes. */
  extrudeOutlines(plane: PlaneBasis, outlines: Outline2D[], distance: number, direction: ExtrudeDirection): Solid;
  /** Sweeps the regions along a path of lines and arcs drawn on `pathPlane`. */
  sweepRegions(plane: PlaneBasis, regions: Region2D[], pathPlane: PlaneBasis, path: Edge2D[]): Solid;
  /** Loft through closed loops on their planes, in order; `ruled`: straight faces between sections. */
  loftLoops(sections: { plane: PlaneBasis; loop: Loop2D }[], ruled: boolean): Solid;
  /** Revolves sketch regions around an axis by `angle` degrees (360 = full). */
  revolveRegions(plane: PlaneBasis, regions: Region2D[], axis: { origin: Vec3; dir: Vec3 }, angle: number, direction: ExtrudeDirection): Solid;
  /**
   * Coil: the regions (in a plane containing the axis) turn around the axis while moving
   * along `axis.dir` by `pitch` per turn. Turns may be fractional; `leftHanded` turns the
   * other way. Throws if the profile crosses the axis or is taller than the pitch.
   */
  coilRegions(plane: PlaneBasis, regions: Region2D[], axis: { origin: Vec3; dir: Vec3 }, pitch: number, turns: number, leftHanded: boolean): Solid;
  /**
   * Hidden-line projection of the solids for drawings: `direction` points from the part to the
   * viewer, `xDir` is the view's right. Returns 2D segments (x1, y1, x2, y2 …) in mm with y up.
   */
  project(solids: Solid[], view: { direction: Vec3; xDir: Vec3 }, tolerance: number): ProjectedView;
  /** Reads a STEP (exact, converted to mm) or STL file (mesh as a solid, in file units × scale). */
  importFile(format: 'step' | 'stl', data: Uint8Array, scale: number): Solid;
  /**
   * Reads a binary or ASCII STL file as a mesh body (file units × scale): it stays a triangle
   * mesh, for meshes too dense to become exact solids. Booleans with mesh bodies give mesh
   * bodies; fillet, chamfer and shell refuse them.
   */
  importMesh(data: Uint8Array, scale: number): Solid;
  /** Is the solid a mesh body (see `importMesh`)? */
  isMesh(solid: Solid): boolean;
  /** STEP (AP214) file of the bodies in `unit`; turned and set on Z = 0 like the meshes when `layFlat` is given. */
  stepFile(bodies: { name: string; solid: Solid }[], unit: LengthUnit, layFlat?: Vec3): Uint8Array;
  /** Exact measurement of one or two elements (faces/edges by index as in `faces`/`edgeInfo`, or whole solids). */
  measure(items: { solid: Solid; kind: 'face' | 'edge' | 'body'; index?: number }[]): MeasureResult;
  /** The B-rep faces of a solid, in a stable order matching `faceGroups`. */
  faces(solid: Solid): FaceInfo[];
  edgeInfo(solid: Solid): EdgeInfo[];
  /** Rounds the edges whose midpoints match `edges` (within 0.01 mm). Throws if one is missing. */
  fillet(solid: Solid, edges: Vec3[], radius: number): Solid;
  chamfer(solid: Solid, edges: Vec3[], distance: number): Solid;
  /** Hollows the solid inwards, removing the faces whose centres match `openFaces`. */
  shell(solid: Solid, openFaces: Vec3[], thickness: number): Solid;
  /** Tool body for holes at `centers` of a sketch plane, drilled against the plane normal. */
  holeTool(plane: PlaneBasis, centers: P2[], spec: HoleSpec): Solid;
  /** Transforms return new solids; the input stays usable. */
  translate(solid: Solid, vector: Vec3): Solid;
  rotate(solid: Solid, angle: number, origin: Vec3, axis: Vec3): Solid;
  mirror(solid: Solid, origin: Vec3, normal: Vec3): Solid;
  /** Exact volume in mm³. */
  volume(solid: Solid): number;
  tessellate(solid: Solid, options: TessellationOptions): TriangleMesh;
  /** Model edges as line segments, grouped per edge. */
  edges(solid: Solid, options: TessellationOptions): EdgeMesh;
}

/** An exact (B-rep) kernel; `HybridKernel` adds mesh bodies on top of it. */
export type ExactKernel = Omit<GeometryKernel, 'importMesh' | 'isMesh'>;

export type ExtrudeDirection = 'normal' | 'reversed' | 'symmetric';

export interface BuildContext {
  /** Another feature of the part (e.g. the sketch an extrusion uses). */
  feature(id: string): FeatureInstance | undefined;
  /** A body as built so far: by its id, or the last body when omitted. */
  body(id?: string): { id: string; solid: Solid } | null;
  /** What an earlier feature added or removed (its tool bodies), for patterns and mirroring. */
  toolsOf(featureId: string): { solid: Solid; operation: FeatureOperation }[];
  /** A work plane created by an earlier feature. */
  workPlane(featureId: string): PlaneBasis | null;
  /**
   * Builds another part's feature list (a placed component) on its own and returns its bodies.
   * Throws when the part has no body or a feature of it fails.
   */
  buildPart(features: FeatureInstance[]): Solid[];
}

/** What a feature contributes. */
export type BuildResult =
  /** Combine a tool body with the last body (or start a new body). */
  | { solid: Solid; operation: FeatureOperation }
  /** Replace a body by a modified version (fillet, chamfer, shell). */
  | { replace: Solid; body: string }
  /** A construction plane, shown and pickable but not a solid. */
  | { workPlane: PlaneBasis };

/**
 * Builds one feature from its validated parameters. Returns null for features
 * without geometry of their own (sketches), or several results (patterns).
 */
export type FeatureBuilder = (
  params: Record<string, unknown>,
  kernel: GeometryKernel,
  context: BuildContext,
) => BuildResult | BuildResult[] | null;

/** An indexed mesh with shared vertices, already scaled to the export unit. */
export interface ExportBody {
  name: string;
  positions: Float32Array;
  indices: Uint32Array;
  /** The exact body, for formats that keep the B-rep (STEP). */
  solid: Solid;
}

export interface ExportContext {
  /** File / model name without extension. */
  name: string;
  unit: LengthUnit;
  options: Record<string, unknown>;
  /** Writes exact formats; meshes are already turned when the part is laid on a face. */
  kernel: GeometryKernel;
  /** Outward normal of the face that lies on the print bed (see ExportRequest.layFlat). */
  layFlat?: Vec3;
}

/** Writes a file from the bodies' meshes. */
export type ExporterWriter = (bodies: ExportBody[], context: ExportContext) => Uint8Array;

/** The worker side of a module (`src/modules/<id>/worker.ts`). */
export interface WorkerModule {
  id: string;
  /** Feature builders keyed by feature id (same id as the FeatureDef). */
  features?: Record<string, FeatureBuilder>;
  /** File writers keyed by exporter id (same id as the ExporterDef). */
  exporters?: Record<string, ExporterWriter>;
}

export function defineWorkerModule(module: WorkerModule): WorkerModule {
  return module;
}
