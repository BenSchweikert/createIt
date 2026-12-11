/**
 * Public API for the worker side of modules (`src/modules/<id>/worker.ts`).
 * Worker code must not import `@core/api` (it pulls in React) or `@ui/kit`.
 */
export {
  defineWorkerModule,
  type WorkerModule,
  type GeometryKernel,
  type Solid,
  type TriangleMesh,
  type FeatureBuilder,
  type BuildContext,
  type BuildResult,
  type HoleSpec,
  type ExtrudeDirection,
  type ExporterWriter,
  type ExportBody,
  type ExportContext,
  type Outline2D,
  type OutlineSegment,
  type ProjectedView,
} from '../types';
export { faceNormal } from '../mesh';
export {
  curvesFromSketch,
  pathFromSketch,
  reversePath,
  findRegions,
  regionAt,
  regionContains,
  profilesOf,
  loopPolygon,
  loopArea,
  type Curve2D,
  type Edge2D,
  type Loop2D,
  type Region2D,
} from '../sketch2d';
export {
  SKETCH_PLANES,
  SKETCH_ORIGIN,
  toWorld,
  toPlane,
  rayToPlane,
  emptySketch,
  planeOf,
  resolveSketchPlane,
  basisFromNormal,
  type SketchData,
  type SketchPlaneId,
  type SketchPlane,
  type SketchPoint,
  type SketchEntity,
  type SketchConstraint,
  type SketchDimension,
  type PlaneBasis,
  type P2,
} from '../../core/sketch';
export type { CylinderData, FeatureOperation, FeatureInstance, TessellationOptions, Vec3 } from '../../core/geometry';
export type { LengthUnit } from '../../core/units';
export { planeRefSchema, resolvePlaneRef, AXES, type PlaneRef, type AxisId } from '../../core/planeRef';
