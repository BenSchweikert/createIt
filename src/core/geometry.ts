/**
 * Plain data exchanged between the UI thread and the geometry worker.
 * Everything here must be structured-cloneable (no class instances).
 */
import type { LengthUnit } from './units';

export type Vec3 = [number, number, number];

/** One entry of the part's feature list (the "recipe" of the part). */
export interface FeatureInstance {
  id: string;
  /** Feature type id, e.g. `feature-primitives.box`. */
  type: string;
  /** Version of the parameter schema the params were written with. */
  version: number;
  /** Display name in the model browser, e.g. "Quader1". */
  name: string;
  params: Record<string, unknown>;
  /** Formulas behind numeric parameters, e.g. `{ distance: "breite / 2" }`; re-evaluated when parameters change. */
  expressions?: Record<string, string>;
  suppressed?: boolean;
}

/** Boolean operation of a feature with the existing body, as in Inventor's feature dialogs. */
export type FeatureOperation = 'join' | 'cut' | 'intersect' | 'newBody';

export interface TessellationOptions {
  /** Maximum distance between the true surface and the triangles, in mm. */
  chordTolerance: number;
  /** Maximum angle between neighbouring triangle normals, in degrees. */
  angularTolerance: number;
}

/** Triangulated body for display or export. Positions in mm. */
export interface BodyMesh {
  id: string;
  name: string;
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint32Array;
  /** Line segments (pairs of points) of the model edges, for display. */
  edges: Float32Array;
  /** Per B-rep edge: its range in `edges` (in segments) and its midpoint (reference fingerprint). */
  edgeGroups: { start: number; count: number; mid: Vec3 }[];
  /** Exact volume from the B-rep, in mm³ (mesh bodies: of the triangles). */
  volume: number;
  /** A mesh body (dense STL): no fillet, chamfer, shell or thread on it. */
  mesh?: boolean;
  /** Triangle index ranges per B-rep face; planar faces carry their sketch plane, cylindrical ones their axis. */
  faces: { start: number; count: number; center: Vec3; plane: PlaneData | null; cylinder?: CylinderData }[];
}

/** A cylindrical face: axis through `origin` (the face's centre projected onto the axis) along `axis`. */
export interface CylinderData {
  origin: Vec3;
  /** Unit vector. */
  axis: Vec3;
  radius: number;
  /** true: outside of a shaft or pipe (material inside); false: a bore. */
  convex: boolean;
  /** Where the face starts and ends along `axis`, measured from `origin` (mm). */
  span?: [number, number];
  /** Angle the face covers around the axis, degrees (360 for a full hole or shaft, 90 for a fillet). */
  sweep?: number;
}

/** A plane basis (same shape as PlaneBasis in sketch.ts, repeated to avoid an import cycle). */
export interface PlaneData {
  origin: Vec3;
  xDir: Vec3;
  yDir: Vec3;
  normal: Vec3;
}

/** A construction plane created by a feature. */
export interface WorkPlaneData {
  featureId: string;
  plane: PlaneData;
}

export interface FeatureError {
  featureId: string;
  message: string;
}

export interface RegenerateResult {
  bodies: BodyMesh[];
  workPlanes: WorkPlaneData[];
  errors: FeatureError[];
  /** Milliseconds spent in the worker. */
  duration: number;
}

/** Result of the printability check of a triangle mesh. */
export interface MeshReport {
  triangles: number;
  vertices: number;
  /** Every edge is shared by exactly two triangles with opposite orientation. */
  watertight: boolean;
  boundaryEdges: number;
  nonManifoldEdges: number;
  /** Edges whose two triangles point the same way (flipped normals). */
  inconsistentEdges: number;
  degenerateTriangles: number;
  /** Signed volume in mm³; positive when normals point outwards. */
  volume: number;
  area: number;
  bbox: { min: Vec3; max: Vec3 };
}

export interface ExportRequest {
  exporterId: string;
  /** File name without extension, also used inside formats that store a name. */
  name: string;
  unit: LengthUnit;
  tessellation: TessellationOptions;
  options?: Record<string, unknown>;
  /** Outward normal of a planar face to lay on the print bed: the part is turned so it points down (−Z) and set on Z = 0. */
  layFlat?: Vec3;
  /** Only these bodies (ids as in `BodyMesh.id`); all when missing. */
  bodyIds?: string[];
}

export interface ExportResult {
  data: Uint8Array;
  /** Check of the exported mesh (in mm, independent of the export unit). */
  report: MeshReport;
  /** Exact B-rep volume in mm³ for comparison with the mesh volume. */
  exactVolume: number;
  bodies: number;
}

/** Something to measure: a face or edge (index as in `BodyMesh.faces` / `edgeGroups`) or a whole body. */
export type MeasureRef = { kind: 'face' | 'edge'; bodyId: string; index: number } | { kind: 'body'; bodyId: string };

/** Exact values of one measured element (mm, mm², mm³). */
export interface ElementMeasure {
  kind: 'face' | 'edge' | 'body';
  /** Face or body surface area. */
  area?: number;
  /** Edge length. */
  length?: number;
  /** Circular edge or cylindrical face. */
  radius?: number;
  /** Body volume. */
  volume?: number;
  /** Bounding box of a body. */
  size?: Vec3;
}

export interface MeasureResult {
  elements: ElementMeasure[];
  /** For two elements: shortest distance and the points where it occurs. */
  distance?: { value: number; from: Vec3; to: Vec3 };
  /** For two planar faces, straight edges or one of each: angle in degrees (0…90 for plane/line, 0…180 otherwise). */
  angle?: number;
  /** For two coaxial or parallel round elements: distance between their axes. */
  axisDistance?: number;
}

/** A drawing view: `direction` points from the part to the viewer, `xDir` is the view's right. */
export interface ProjectionView {
  id: string;
  direction: Vec3;
  xDir: Vec3;
  /** Section view: cut at the plane through the middle of the part normal to `direction`, keep the far side. */
  section?: boolean;
  /** Moves the cutting plane from the middle against `direction` (mm). */
  sectionOffset?: number;
}

/** Bodies that overlap (Inventor: Überlagerung analysieren): volume of the common part. */
export interface InterferenceResult {
  pairs: { a: string; b: string; volume: number }[];
}

export interface ProjectionRequest {
  views: ProjectionView[];
  /** Chord tolerance for curves, mm. */
  tolerance: number;
  /** Only these bodies; all when missing. */
  bodyIds?: string[];
}

/** Projected edges per view: 2D segments (x1, y1, x2, y2 …) in mm, y up. */
export interface ProjectionResult {
  views: {
    id: string;
    visible: Float32Array;
    hidden: Float32Array;
    min: [number, number];
    max: [number, number];
    /**
     * Round faces seen end-on (holes, shafts, fillets): centre, radius and the angle they cover, in
     * view coordinates; `full` for whole circles.
     */
    circles: { center: [number, number]; radius: number; sweep: number; full?: boolean }[];
    /** Axes of round faces seen from the side, from end to end. */
    axes: { a: [number, number]; b: [number, number] }[];
    /** Section views: the cut faces' boundary (2D segments) for hatching, and the cutting plane's point. */
    hatch?: Float32Array;
    sectionOrigin?: Vec3;
  }[];
}
