/**
 * The public API for modules. Modules import from `@core/api` only (plus
 * `@kernel/api` in worker.ts and `@ui/kit` in components); this is enforced by
 * the architecture test (`npm run lint:arch`).
 */
export * from '../extensions';
export type {
  ServiceLocator,
  ServiceMap,
  ViewService,
  UiService,
  DocumentService,
  KernelService,
  KernelStatus,
  NavigationMode,
  Environment,
  MenuEntry,
  SelectionItem,
  PickKind,
  PickItem,
  SelectionService,
  SketchService,
  SketchRegionInfo,
  ViewportInteraction,
  ViewportPointer,
} from '../services';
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
} from '../sketch';
export type {
  Vec3,
  CylinderData,
  FeatureInstance,
  FeatureOperation,
  TessellationOptions,
  BodyMesh,
  MeshReport,
  ExportRequest,
  MeasureRef,
  MeasureResult,
  ProjectionRequest,
  ProjectionResult,
  InterferenceResult,
  ProjectionView,
  ElementMeasure,
  ExportResult,
  RegenerateResult,
} from '../geometry';
export {
  LENGTH_UNITS,
  ANGLE_UNITS,
  MASS_UNITS,
  MM_PER,
  parseLength,
  parseAngle,
  formatLength,
  formatAngle,
  formatVolume,
  formatMass,
  type LengthUnit,
  type AngleUnit,
  type MassUnit,
} from '../units';
export { normalizeShortcut } from '../shortcuts';
export { useModule } from '../moduleContext';
export { planeRefSchema, resolvePlaneRef, AXES, type PlaneRef, type AxisId } from '../planeRef';
export { evaluate, evaluateLength, evaluateParameters, isFormula, PARAMETER_NAME, ExprError, type Parameter, type ParameterUnit, type Quantity } from '../expr';
