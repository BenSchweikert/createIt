/**
 * Service locator. The shell (and later modules) provide services; commands use
 * them through their context. New services extend `ServiceMap` via declaration
 * merging in `@core/api`.
 */

import type {
  CylinderData,
  ExportRequest,
  MeasureRef,
  InterferenceResult,
  MeasureResult,
  ProjectionRequest,
  ProjectionResult,
  ExportResult,
  FeatureInstance,
  RegenerateResult,
  Vec3,
} from './geometry';
import type { P2, PlaneBasis, SketchPlane, SketchPlaneId } from './sketch';
import type { Parameter, Quantity } from './expr';
import type { LengthUnit } from './units';

export type { Vec3 };

export type NavigationMode = 'pan' | 'zoom' | 'orbit';

/** A pointer event in the graphics window, with the pick ray in world coordinates. */
export interface ViewportPointer {
  /** Position relative to the graphics window, in CSS pixels. */
  x: number;
  y: number;
  button: number;
  shiftKey: boolean;
  ctrlKey: boolean;
  /** 2 on the second click of a double click. */
  detail: number;
  ray: { origin: Vec3; dir: Vec3 };
}

export interface MenuEntry {
  label: string;
  run: () => void;
  /** Draws a divider above this entry. */
  separatorBefore?: boolean;
}

/**
 * Takes over the left mouse button in the graphics window (sketch tools,
 * profile selection). Middle-button navigation always keeps working.
 */
export interface ViewportInteraction {
  cursor?: string;
  /** Items pre-highlighted under the cursor while this interaction is active. */
  pickKinds?: PickKind[];
  pointerDown?(e: ViewportPointer): void;
  pointerMove?(e: ViewportPointer): void;
  pointerUp?(e: ViewportPointer): void;
  /** Esc while the interaction is active; return true when handled. */
  escape?(): boolean;
  /** Entries for the right-click menu. */
  contextMenu?(e: ViewportPointer): MenuEntry[];
}

/** Camera and view control of the graphics window. */
export interface ViewService {
  /** Home view (isometric), like F6 in Inventor. */
  home(): void;
  /** Previous view, like F5 in Inventor. */
  previous(): void;
  /** Look along `-direction`, i.e. the camera sits at `direction` seen from the target. */
  lookFrom(direction: Vec3): void;
  zoomAll(): void;
  /** Left-drag navigation mode (F2/F3/F4); `null` ends it. */
  setNavigationMode(mode: NavigationMode | null): void;
  getNavigationMode(): NavigationMode | null;
  /** World point to graphics-window pixels. */
  project(point: Vec3): { x: number; y: number };
  /** Millimetres per screen pixel at the current zoom. */
  pixelSize(): number;
  /** Called after every camera change (for overlays). */
  onChange(listener: () => void): () => void;
  setInteraction(interaction: ViewportInteraction | null): void;
  /** Origin plane under the cursor, if origin planes are shown. */
  pickOriginPlane(x: number, y: number): SketchPlaneId | null;
  /** Nearest pickable item under the cursor; edges win when the cursor is right on one. */
  pick(x: number, y: number, kinds?: PickKind[]): PickItem | null;
  /** Shows the origin planes while a plane has to be picked, as Inventor does for "Create 2D Sketch". */
  showOriginPlanesForPicking(show: boolean): void;
  /**
   * Colours the bodies' triangles for an analysis: sRGB 0..1 per triangle (in mesh order),
   * keyed by body id. `null` restores the normal shading.
   */
  setAnalysisColors(colors: Record<string, Float32Array> | null): void;
  /** Section view: hides the part on the side `normal` points away from; `null` shows everything again. */
  setSectionPlane(section: { origin: Vec3; normal: Vec3 } | null): void;
  getSectionPlane(): { origin: Vec3; normal: Vec3 } | null;
  /** Handles Esc: ends a navigation mode, then the active interaction. Returns true if handled. */
  escape(): boolean;
}

export type Environment = 'part' | 'sketch';

/** Shell-level UI actions. */
export interface UiService {
  openOptions(): void;
  /** Opens a registered panel as a dialog; `props` are passed to its component. */
  openDialog(panelId: string, props?: Record<string, unknown>): void;
  closeDialog(): void;
  /** Ribbon environment: the sketch tab appears and is activated in `sketch`. */
  setEnvironment(environment: Environment): void;
  environment(): Environment;
  /** Prompt in the status bar ("Select a plane"); null restores the default. */
  setPrompt(text: string | null): void;
  /** Status on the right of the status bar ("2 dimensions needed"). */
  setStatusInfo(text: string | null): void;
  /** Short message for the user, e.g. why an action was refused. */
  notify(text: string): void;
  /** Re-evaluates `isEnabled`/`isActive` of all command buttons (call after module state changes). */
  refreshCommands(): void;
}

export type SelectionItem =
  | { kind: 'originPlane'; id: SketchPlaneId }
  | { kind: 'feature'; id: string }
  /** A face of a body; `plane` is set for planar faces (sketchable); `center` is its reference fingerprint. */
  | { kind: 'face'; bodyId: string; face: number; center: Vec3; plane: PlaneBasis | null; cylinder?: CylinderData }
  /** An edge of a body; `mid` is its reference fingerprint. */
  | { kind: 'edge'; bodyId: string; edge: number; mid: Vec3 }
  | { kind: 'workPlane'; featureId: string; plane: PlaneBasis };

/** Things that can be picked in the graphics window. */
export type PickKind = 'originPlane' | 'workPlane' | 'face' | 'edge';
export type PickItem = Exclude<SelectionItem, { kind: 'feature' }>;

/** What the user has selected in the model browser or graphics window. */
export interface SelectionService {
  get(): SelectionItem[];
  set(items: SelectionItem[]): void;
  subscribe(listener: (items: SelectionItem[]) => void): () => void;
}

export interface SketchRegionInfo {
  /** A point inside the region; identifies the region across edits (stored by features). */
  sample: P2;
  area: number;
}

/** Sketch environment, provided by the sketch module, used by sketch-based features. */
export interface SketchService {
  /** The sketch being edited (`featureId` null for a new, unsaved sketch). */
  active(): { featureId: string | null; plane: SketchPlane } | null;
  /** `planeRef`: the work plane feature, so the sketch follows it. */
  create(plane: SketchPlane, planeRef?: string): void;
  edit(featureId: string): void;
  /** Saves the sketch into the feature list, returns to the part environment and returns the sketch's feature id. */
  finish(): string | null;
  /** Closed regions (profiles) of a saved sketch feature. */
  regions(featureId: string): SketchRegionInfo[];
  /** Region containing a point given in sketch coordinates (e.g. a stored profile sample). */
  regionContaining(featureId: string, point: P2): SketchRegionInfo | null;
  /** Region hit by a pick ray (from a ViewportPointer). */
  regionAt(featureId: string, ray: { origin: Vec3; dir: Vec3 }): SketchRegionInfo | null;
  /** Highlights profiles (and optionally an axis line) while a feature dialog picks them; null clears. */
  highlightRegions(state: { featureId: string; selected: P2[]; hovered: P2 | null; lines?: string[] } | null): void;
  /** Sketch line hit by a pick ray (e.g. the axis of a revolution). */
  lineAt(featureId: string, ray: { origin: Vec3; dir: Vec3 }): { id: string; construction: boolean } | null;
  /** Lines of a saved sketch. */
  lines(featureId: string): { id: string; construction: boolean }[];
  /** Undo/redo inside the active sketch. */
  undo(): void;
  redo(): void;
}

/** Access to the part document for commands and dialogs. */
export interface DocumentService {
  partName(): string;
  listFeatures(): FeatureInstance[];
  getFeature(id: string): FeatureInstance | undefined;
  /**
   * Validates `params` against the feature's schema; throws on invalid input.
   * `expressions` keeps formulas behind numeric parameters (key → formula), which
   * are re-evaluated when user parameters change.
   */
  addFeature(type: string, params: Record<string, unknown>, expressions?: Record<string, string>): FeatureInstance;
  updateFeature(id: string, params: Record<string, unknown>, expressions?: Record<string, string>): void;
  /** User parameters (Verwalten › Parameter). */
  parameters(): Parameter[];
  /**
   * Replaces the user parameters and updates every formula that uses them (one undo
   * step). Returns the errors per parameter name; nothing changes when there are any.
   */
  setParameters(parameters: Parameter[]): Map<string, string>;
  /** Current values of the user parameters and the built-in ones. */
  parameterValues(): Map<string, Quantity>;
  /**
   * Built-in parameter provided by a module (e.g. `clearance` from the print settings): usable in
   * every formula, not saved with the part. Changing it re-evaluates all formulas (one undo step).
   */
  setBuiltinParameter(name: string, value: Quantity): void;
  builtinParameters(): ReadonlyMap<string, Quantity>;
  /** Evaluates a length formula ("breite / 2") in mm; throws with a message when invalid. */
  evaluateLength(text: string, defaultUnit: LengthUnit): number;
  /** Lets a module update its own formulas (e.g. sketch dimensions) when parameters change. */
  onParametersChanged(listener: (values: Map<string, Quantity>) => void): () => void;
  removeFeature(id: string): void;
  /** Body visibility in the graphics window (Inventor: Sichtbarkeit); not part of the undo history. */
  isBodyVisible(id: string): boolean;
  setBodyVisible(id: string, visible: boolean): void;
  /** Suppressed features are skipped when the part is rebuilt (Inventor: Unterdrücken). */
  setSuppressed(id: string, suppressed: boolean): void;
  /**
   * Module data saved with the part, under the module's id (e.g. a drawing's sheet settings).
   * The value must be plain JSON; modules validate what they read back (files may be old or edited).
   */
  getData(key: string): unknown;
  /** Sets (or with `undefined` removes) module data; an undo step like a feature change. */
  setData(key: string, value: unknown): void;
  /** Called whenever the feature list, the parameters or module data change. */
  subscribe(listener: () => void): () => void;
  /**
   * Groups changes into one undo step (e.g. a dialog with live preview).
   * `cancel` restores the state from before the transaction.
   */
  transaction(): { commit(): void; cancel(): void };
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  /** Project file contents (JSON). */
  serialize(): string;
  /**
   * Reads another part's project file without opening it (features migrated and validated), e.g.
   * to place it as a component; throws with a message if it cannot be read.
   */
  readPart(json: string): { name: string; features: FeatureInstance[] };
  /** Replaces the part with a project file; throws with a message if it cannot be read. */
  load(json: string, name?: string): void;
  /** Starts a new, empty part. */
  reset(): void;
  /** True when the part changed since the last save or load. */
  isDirty(): boolean;
  markSaved(): void;
  setName(name: string): void;
}

export type KernelStatus = 'loading' | 'ready' | 'error';

/** The geometry worker (OpenCascade). */
export interface KernelService {
  status(): KernelStatus;
  /** Resolves with the result for the current feature list. */
  regenerated(): Promise<RegenerateResult>;
  /** Current position of a work plane feature (last regeneration), null if unknown. */
  workPlane(featureId: string): PlaneBasis | null;
  /** Called after each regeneration; returns the unsubscribe function. */
  onRegenerated(listener: () => void): () => void;
  /** Bodies of the last regeneration, in model browser order; `mesh`: a mesh body (dense STL). */
  bodies(): { id: string; name: string; mesh?: boolean }[];
  export(request: ExportRequest): Promise<ExportResult>;
  /** Exact measurement of faces, edges or bodies of the current part (after regeneration). */
  measure(refs: MeasureRef[]): Promise<MeasureResult>;
  /** Hidden-line views of the current part for drawings (after regeneration). */
  project(request: ProjectionRequest): Promise<ProjectionResult>;
  /** Pairs of bodies that overlap, with the volume they share (all bodies when `bodyIds` is omitted). */
  interference(bodyIds?: string[]): Promise<InterferenceResult>;
}

export interface ServiceMap {
  view: ViewService;
  ui: UiService;
  document: DocumentService;
  kernel: KernelService;
  selection: SelectionService;
  sketch: SketchService;
}

export interface ServiceLocator {
  get<K extends keyof ServiceMap>(id: K): ServiceMap[K];
  has(id: keyof ServiceMap): boolean;
}

export class Services implements ServiceLocator {
  private readonly impls = new Map<keyof ServiceMap, unknown>();

  provide<K extends keyof ServiceMap>(id: K, impl: ServiceMap[K]): void {
    this.impls.set(id, impl);
  }

  get<K extends keyof ServiceMap>(id: K): ServiceMap[K] {
    const impl = this.impls.get(id);
    if (!impl) throw new Error(`Service "${String(id)}" is not available`);
    return impl as ServiceMap[K];
  }

  has(id: keyof ServiceMap): boolean {
    return this.impls.has(id);
  }
}
