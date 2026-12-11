/**
 * Sketch environment: owns the sketch being edited, the active tool and the
 * solver, and implements the `sketch` service. Tools follow Inventor 2013:
 * a command stays active until Esc or right-click › OK; lines chain; endpoints
 * snap to existing points; nearly horizontal/vertical lines get the constraint.
 */
import { createStore } from 'zustand/vanilla';
import {
  resolveSketchPlane,
  type PlaneBasis,
  emptySketch,
  rayToPlane,
  evaluateLength,
  type ActivationContext,
  type BodyMesh,
  toPlane,
  type MenuEntry,
  type P2,
  type SketchConstraint,
  type SketchData,
  type SketchDimension,
  type SketchPlane,
  type SketchService,
  type ViewportInteraction,
  type Vec3,
  type ViewportPointer,
} from '@core/api';
import { curvesFromSketch, findRegions, regionAt as regionAtPoint, type Region2D } from '@kernel/api';
import { arcThrough, dimensionAnchor, dist, type Hit, hitTest, measure, mid, pos } from './geometry';
import { cleanup, draft, renamePoints } from './draft';
import {
  centerArc,
  centerRectangle,
  chamfer,
  circularPattern,
  copy,
  extend,
  fillet,
  mirror,
  move,
  offset,
  polygon,
  project,
  rectangularPattern,
  rotate,
  slot,
  tangentArc,
  tangentAt,
  trim,
} from './ops';
import { loadSolver, type Solver } from './solver';

export type ToolId =
  | 'select'
  | 'point'
  | 'line'
  | 'rectangle'
  | 'circle'
  | 'arc'
  | 'dimension'
  | 'horizontal'
  | 'vertical'
  | 'parallel'
  | 'perpendicular'
  | 'equal'
  | 'coincident'
  | 'fix'
  | 'rectangleCenter'
  | 'arcCenter'
  | 'arcTangent'
  | 'slot'
  | 'polygon'
  | 'sketchFillet'
  | 'sketchChamfer'
  | 'project'
  | 'trim'
  | 'extend'
  | 'offset'
  | 'move'
  | 'copy'
  | 'rotate'
  | 'mirror'
  | 'patternRect'
  | 'patternPolar'
  | 'tangent'
  | 'collinear'
  | 'concentric'
  | 'symmetric';

/** Tools that work on a selection: first pick geometry, then the tool's own step. */
export const SELECTION_TOOLS: ToolId[] = ['offset', 'move', 'copy', 'rotate', 'mirror', 'patternRect', 'patternPolar'];

/** Values the tool option box edits (lengths in mm, angles in degrees). */
export interface ToolOptions {
  sides: number;
  radius: number;
  distance: number;
  angle: number;
  count1: number;
  spacing1: number;
  count2: number;
  spacing2: number;
  count: number;
  polarAngle: number;
}

export const DEFAULT_OPTIONS: ToolOptions = { sides: 6, radius: 2, distance: 2, angle: 90, count1: 3, spacing1: 10, count2: 1, spacing2: 10, count: 6, polarAngle: 360 };

export interface Preview {
  lines: [P2, P2][];
  circles: { c: P2; r: number }[];
  arcs: { c: P2; r: number; from: P2; to: P2; ccw: boolean }[];
  points: P2[];
  glyph?: { at: P2; text: string };
  dimension?: SketchDimension;
}

const EMPTY: Preview = { lines: [], circles: [], arcs: [], points: [] };

export interface SessionState {
  featureId: string | null;
  data: SketchData;
  dof: number;
  tool: ToolId;
  preview: Preview | null;
  hover: Hit | null;
  selected: Hit[];
  /** References already picked by a multi-click tool. */
  picked: Hit[];
  /** Dimension whose value is being edited. */
  editDim: string | null;
  showConstraints: boolean;
  /** New geometry is created as construction geometry (Format › Construction). */
  constructionMode: boolean;
  options: ToolOptions;
  /** Selection tools: 'select' while geometry is picked, then 'act'. */
  stage: 'select' | 'act';
}

export interface ControllerState {
  session: SessionState | null;
  picking: boolean;
  highlight: { featureId: string; selected: P2[]; hovered: P2 | null; lines?: string[] } | null;
}

type Anchor = { id: string | null; pos: P2 };
type Pending = { kind: 'points'; a: string; b: string } | { kind: 'curve'; curve: string };

interface ToolState {
  start?: Anchor;
  /** First point of a line chain; clicking it again closes the loop. */
  chainFirst?: string | null;
  clicks?: Anchor[];
  dimFirst?: string;
  pending?: Pending;
  /** Fillet/chamfer: first picked line. */
  corner?: string;
  /** Centre arc: accumulated sweep (radians, ccw positive) and last cursor angle. */
  sweep?: { total: number; last: number };
  /** Tangent arc: the curve it continues and its direction there. */
  tangent?: { entity: string; point: string; dir: P2 };
  drag?: { point: string; start: SketchData };
}

const TOOL_NEEDS: Partial<Record<ToolId, ('line' | 'curve' | 'point' | 'round')[]>> = {
  horizontal: ['line'],
  vertical: ['line'],
  parallel: ['line', 'line'],
  perpendicular: ['line', 'line'],
  equal: ['curve', 'curve'],
  coincident: ['point', 'point'],
  fix: ['point'],
  tangent: ['curve', 'curve'],
  collinear: ['line', 'line'],
  concentric: ['round', 'round'],
  symmetric: ['point', 'point', 'line'],
};

let activeTool: () => ToolId | undefined = () => undefined;
const getActiveTool = () => activeTool();

export class SketchController {
  readonly store = createStore<ControllerState>()(() => ({ session: null, picking: false, highlight: null }));
  private solver: Solver | null = null;
  private tool: ToolState = {};
  private regionCache = new WeakMap<object, Region2D[]>();
  private stopSelectionWatch: (() => void) | null = null;
  private undoStack: SketchData[] = [];
  /** Tool options survive the sketch session, like Inventor's last-used values. */
  private lastOptions: Partial<ToolOptions> = {};
  /** Bodies of the last regeneration, for Project Geometry. */
  private bodies: BodyMesh[] = [];
  private redoStack: SketchData[] = [];

  constructor(
    private readonly ctx: ActivationContext,
    private readonly wasmUrl?: string,
  ) {
    activeTool = () => this.session?.tool;
  }

  get session(): SessionState | null {
    return this.store.getState().session;
  }

  private get view() {
    return this.ctx.services.get('view');
  }

  private get ui() {
    return this.ctx.services.get('ui');
  }

  private patch(p: Partial<SessionState>): void {
    const s = this.session;
    if (!s) return;
    this.store.setState({ session: { ...s, ...p } });
    if ((p.tool !== undefined && p.tool !== s.tool) || (p.constructionMode !== undefined && p.constructionMode !== s.constructionMode)) {
      this.ui.refreshCommands();
    }
  }

  readonly service: SketchService = {
    active: () => {
      const s = this.session;
      return s ? { featureId: s.featureId, plane: this.planeOf(s.data) } : null;
    },
    create: (plane, planeRef) => void this.start(null, planeRef ? { ...emptySketch(plane), planeRef } : emptySketch(plane)),
    edit: (featureId) => {
      const feature = this.ctx.services.get('document').getFeature(featureId);
      if (feature) void this.start(featureId, structuredClone(feature.params) as unknown as SketchData);
    },
    finish: () => this.finish(),
    regions: (featureId) => this.regionsOf(featureId).map((r) => ({ sample: r.sample, area: r.area })),
    regionContaining: (featureId, point) => {
      const region = regionAtPoint(this.regionsOf(featureId), point);
      return region ? { sample: region.sample, area: region.area } : null;
    },
    regionAt: (featureId, ray) => {
      const data = this.sketchOf(featureId);
      if (!data) return null;
      const p = rayToPlane(this.planeOf(data), ray.origin, ray.dir);
      const region = p && regionAtPoint(this.regionsOf(featureId), p);
      return region ? { sample: region.sample, area: region.area } : null;
    },
    highlightRegions: (state) => this.store.setState({ highlight: state }),
    lineAt: (featureId, ray) => {
      const data = this.sketchOf(featureId);
      if (!data) return null;
      const p = rayToPlane(this.planeOf(data), ray.origin, ray.dir);
      if (!p) return null;
      const hit = hitTest(data, p, this.tolerance(), (h) => h.kind === 'entity' && data.entities.find((e) => e.id === h.id)?.kind === 'line');
      const line = hit && data.entities.find((e) => e.id === hit.id);
      return line ? { id: line.id, construction: !!line.construction } : null;
    },
    lines: (featureId) =>
      (this.sketchOf(featureId)?.entities ?? []).flatMap((e) => (e.kind === 'line' ? [{ id: e.id, construction: !!e.construction }] : [])),
    undo: () => this.undo(),
    redo: () => this.redo(),
  };

  undo(): void {
    const s = this.session;
    const previous = this.undoStack.pop();
    if (!s || !previous) return;
    this.redoStack.push(s.data);
    this.resetTool();
    this.apply(previous, undefined, false);
  }

  redo(): void {
    const s = this.session;
    const next = this.redoStack.pop();
    if (!s || !next) return;
    this.undoStack.push(s.data);
    this.resetTool();
    this.apply(next, undefined, false);
  }

  /** Format › Construction: toggles the selected geometry, or the mode for new geometry. */
  toggleConstruction(): void {
    const s = this.session;
    if (!s) return;
    const selected = new Set(s.selected.filter((h) => h.kind === 'entity').map((h) => h.id));
    if (selected.size === 0) {
      this.patch({ constructionMode: !s.constructionMode });
      return;
    }
    const allConstruction = s.data.entities.filter((e) => selected.has(e.id)).every((e) => e.construction);
    this.apply({
      ...s.data,
      entities: s.data.entities.map((e) => (selected.has(e.id) ? { ...e, construction: !allConstruction } : e)),
    });
  }

  sketchOf(featureId: string): SketchData | null {
    const feature = this.ctx.services.get('document').getFeature(featureId);
    return feature?.type === 'sketch-core.sketch' ? (feature.params as unknown as SketchData) : null;
  }

  regionsOf(featureId: string): Region2D[] {
    const feature = this.ctx.services.get('document').getFeature(featureId);
    if (!feature || feature.type !== 'sketch-core.sketch') return [];
    let regions = this.regionCache.get(feature.params);
    if (!regions) {
      regions = findRegions(curvesFromSketch(feature.params as unknown as SketchData));
      this.regionCache.set(feature.params, regions);
    }
    return regions;
  }

  /** The sketch's plane now: follows its work plane (as last regenerated). */
  planeOf(data: SketchData): PlaneBasis {
    return resolveSketchPlane(data, (id) => this.ctx.services.get('kernel').workPlane(id));
  }

  // ---- Entering and leaving the sketch ----------------------------------

  /** "Create 2D Sketch": uses a selected origin plane, otherwise asks for one. */
  createFromSelectionOrPick(): void {
    if (this.session) return;
    const chosen = this.ctx.services.get('selection').get().find((s) => s.kind === 'originPlane' || s.kind === 'face' || s.kind === 'workPlane');
    if (chosen?.kind === 'originPlane') {
      this.service.create(chosen.id);
      return;
    }
    if (chosen?.kind === 'workPlane') {
      this.service.create(chosen.plane, chosen.featureId);
      return;
    }
    if (chosen?.kind === 'face') {
      if (chosen.plane) this.service.create(chosen.plane);
      else this.ui.notify(this.ctx.t('sketch-core.notPlanar'));
      return;
    }
    this.store.setState({ picking: true });
    this.view.showOriginPlanesForPicking(true);
    this.ui.setPrompt(this.ctx.t('sketch-core.prompt.plane'));
    this.view.setInteraction({
      cursor: 'pointer',
      pickKinds: ['originPlane', 'workPlane', 'face'],
      pointerUp: (e) => {
        const picked = this.view.pick(e.x, e.y, ['originPlane', 'workPlane', 'face']);
        if (picked?.kind === 'originPlane') this.pickPlane(picked.id);
        else if (picked?.kind === 'workPlane') this.pickPlane(picked.plane, picked.featureId);
        else if (picked?.kind === 'face') {
          if (picked.plane) this.pickPlane(picked.plane);
          else this.ui.notify(this.ctx.t('sketch-core.notPlanar'));
        }
      },
      escape: () => {
        this.cancelPicking();
        return true;
      },
    });
    this.stopSelectionWatch = this.ctx.services.get('selection').subscribe((items) => {
      const item = items.find((s) => s.kind === 'originPlane' || s.kind === 'workPlane' || (s.kind === 'face' && s.plane));
      if (item?.kind === 'originPlane') this.pickPlane(item.id);
      else if (item?.kind === 'workPlane') this.pickPlane(item.plane, item.featureId);
      else if (item?.kind === 'face' && item.plane) this.pickPlane(item.plane);
    });
  }

  private pickPlane(plane: SketchPlane, planeRef?: string): void {
    this.cancelPicking();
    this.service.create(plane, planeRef);
  }

  cancelPicking(): void {
    if (!this.store.getState().picking) return;
    this.store.setState({ picking: false });
    this.stopSelectionWatch?.();
    this.stopSelectionWatch = null;
    this.view.showOriginPlanesForPicking(false);
    this.view.setInteraction(null);
    this.ui.setPrompt(null);
  }

  /**
   * Re-evaluates dimension formulas of all saved sketches after the user parameters
   * changed, and re-solves them. Runs inside the parameter change (one undo step).
   */
  updateFormulas(values: Map<string, { value: number; length: boolean }>): void {
    const document = this.ctx.services.get('document');
    const lookup = (name: string) => values.get(name);
    // Throws for unknown names, so removing a parameter a sketch uses is refused.
    const evaluated = (expr: string): number => evaluateLength(expr, { lookup, defaultUnit: 'mm' });
    for (const feature of document.listFeatures()) {
      if (feature.type !== 'sketch-core.sketch') continue;
      const data = feature.params as unknown as SketchData;
      // Only sketches whose dimensions actually change are solved again.
      const changed = data.dimensions.some((d) => {
        if (!d.expr) return false;
        return Math.abs(evaluated(d.expr) - d.value) > 1e-9;
      });
      if (!changed) continue;
      if (!this.solver) {
        // Solver still loading (e.g. right after start): apply once it is there.
        void loadSolver(this.wasmUrl).then((solver) => {
          this.solver ??= solver;
          this.updateFormulas(values);
        });
        return;
      }
      const next: SketchData = {
        ...data,
        dimensions: data.dimensions.map((d) => (d.expr ? { ...d, value: evaluated(d.expr) } : d)),
      };
      const result = this.solver.solve(next);
      if (!result.ok) {
        this.ui.notify(this.ctx.t('sketch-core.formulaFailed', { name: feature.name }));
        continue;
      }
      document.updateFeature(feature.id, result.data as unknown as Record<string, unknown>);
    }
  }

  /** Loads the solver early so parameter changes can re-solve sketches. */
  preload(): void {
    void loadSolver(this.wasmUrl).then((solver) => (this.solver ??= solver));
  }

  async start(featureId: string | null, data: SketchData): Promise<void> {
    if (this.session) return;
    this.cancelPicking();
    this.solver ??= await loadSolver(this.wasmUrl);
    const result = this.solver.solve(data);
    this.tool = {};
    this.store.setState({
      session: {
        featureId,
        data: result.ok ? result.data : data,
        dof: result.dof,
        tool: 'select',
        preview: null,
        hover: null,
        selected: [],
        picked: [],
        editDim: null,
        showConstraints: true,
        constructionMode: false,
        options: { ...DEFAULT_OPTIONS, ...this.lastOptions },
        stage: 'act',
      },
    });
    this.undoStack = [];
    this.redoStack = [];
    this.ctx.services.get('selection').set([]);
    this.ui.setEnvironment('sketch');
    this.view.lookFrom(this.planeOf(data).normal);
    this.view.setInteraction(this.interaction);
    this.ui.setPrompt(null);
    this.updateStatus();
  }

  finish(): string | null {
    const s = this.session;
    if (!s) return null;
    this.store.setState({ session: null });
    this.tool = {};
    this.view.setInteraction(null);
    this.ui.setEnvironment('part');
    this.ui.setStatusInfo(null);
    this.ui.setPrompt(null);
    const document = this.ctx.services.get('document');
    const params = s.data as unknown as Record<string, unknown>;
    if (s.featureId) {
      document.updateFeature(s.featureId, params);
      return s.featureId;
    }
    return document.addFeature('sketch-core.sketch', params).id;
  }

  // ---- Tools ---------------------------------------------------------------

  setTool(tool: ToolId): void {
    const s = this.session;
    if (!s) return;
    this.tool = {};
    const needsSelection = SELECTION_TOOLS.includes(tool) && !s.selected.some((h) => h.kind === 'entity');
    this.patch({ tool, preview: null, picked: [], hover: null, editDim: null, stage: needsSelection ? 'select' : 'act' });
    if (tool === 'project') void this.ctx.services.get('kernel').regenerated().then((r) => (this.bodies = r.bodies));
    if (tool === 'patternRect' && !needsSelection) this.previewSelectionTool(null);
    this.prompt();
  }

  setOption<K extends keyof ToolOptions>(key: K, value: ToolOptions[K]): void {
    const s = this.session;
    if (!s) return;
    this.lastOptions = { ...this.lastOptions, [key]: value };
    this.patch({ options: { ...s.options, [key]: value } });
    if (s.tool === 'patternRect' && s.stage === 'act') this.previewSelectionTool(null);
  }

  /** "Continue" in the option box: selection done → tool step; pattern → apply. */
  confirmStep(): void {
    const s = this.session;
    if (!s) return;
    if (s.stage === 'select') {
      if (!s.selected.some((h) => h.kind === 'entity')) return;
      this.patch({ stage: 'act', hover: null });
      if (s.tool === 'patternRect') this.previewSelectionTool(null);
      this.prompt();
      return;
    }
    if (s.tool === 'patternRect') this.applySelectionTool([0, 0]);
  }

  private prompt(step = 0): void {
    const s = this.session;
    const tool = s?.tool;
    if (!tool || tool === 'select') return this.ui.setPrompt(null);
    if (s.stage === 'select') return this.ui.setPrompt(this.ctx.t('sketch-core.prompt.selectGeometry'));
    this.ui.setPrompt(this.ctx.t(`sketch-core.prompt.${tool}.${step}`));
  }

  notifySketchActive(): void {
    this.ui.notify(this.ctx.t('sketch-core.sketchActive'));
  }

  setShowConstraints(show: boolean): void {
    this.patch({ showConstraints: show });
  }

  private readonly interaction: ViewportInteraction = {
    cursor: 'crosshair',
    // Project Geometry picks model edges in the graphics window (with pre-highlight).
    get pickKinds() {
      return getActiveTool() === 'project' ? (['edge'] as const).slice() : [];
    },
    pointerDown: (e) => this.dispatch('down', e),
    pointerMove: (e) => this.dispatch('move', e),
    pointerUp: (e) => this.dispatch('up', e),
    escape: () => this.escape(),
    contextMenu: () => this.contextMenu(),
  };

  private dispatch(kind: 'down' | 'move' | 'up', e: ViewportPointer): void {
    const s = this.session;
    if (!s) return;
    const p = rayToPlane(this.planeOf(s.data), e.ray.origin, e.ray.dir);
    if (!p) return;
    switch (s.tool) {
      case 'select':
        return kind === 'down' ? this.selectDown(p, e) : kind === 'move' ? this.selectMove(p) : this.selectUp();
      case 'point':
        return kind === 'down' ? this.pointDown(p) : kind === 'move' ? this.patch({ preview: { ...EMPTY, points: [p] } }) : undefined;
      case 'line':
        return kind === 'down' ? this.lineDown(p, e) : kind === 'move' ? this.lineMove(p) : undefined;
      case 'rectangle':
        return kind === 'down' ? this.rectangleDown(p) : kind === 'move' ? this.rectangleMove(p) : undefined;
      case 'circle':
        return kind === 'down' ? this.circleDown(p) : kind === 'move' ? this.circleMove(p) : undefined;
      case 'arc':
        return kind === 'down' ? this.arcDown(p) : kind === 'move' ? this.arcMove(p) : undefined;
      case 'dimension':
        return kind === 'down' ? this.dimensionDown(p) : kind === 'move' ? this.dimensionMove(p) : undefined;
      case 'rectangleCenter':
      case 'polygon':
        return kind === 'down' ? this.twoClickDown(p) : kind === 'move' ? this.twoClickMove(p) : undefined;
      case 'arcCenter':
        return kind === 'down' ? this.arcCenterDown(p) : kind === 'move' ? this.arcCenterMove(p) : undefined;
      case 'arcTangent':
        return kind === 'down' ? this.arcTangentDown(p) : kind === 'move' ? this.arcTangentMove(p) : undefined;
      case 'slot':
        return kind === 'down' ? this.slotDown(p) : kind === 'move' ? this.slotMove(p) : undefined;
      case 'sketchFillet':
      case 'sketchChamfer':
        return kind === 'down' ? this.cornerDown(p) : kind === 'move' ? this.cornerMove(p) : undefined;
      case 'trim':
      case 'extend':
        return kind === 'down' ? this.trimDown(p) : kind === 'move' ? this.patch({ hover: this.hit(p, (h) => h.kind === 'entity') }) : undefined;
      case 'project':
        return kind === 'down' ? this.projectDown(e) : undefined;
      case 'offset':
      case 'move':
      case 'copy':
      case 'rotate':
      case 'mirror':
      case 'patternRect':
      case 'patternPolar':
        return kind === 'down' ? this.selectionToolDown(p, e) : kind === 'move' ? this.selectionToolMove(p) : undefined;
      default:
        return kind === 'down' ? this.constraintDown(p) : kind === 'move' ? this.constraintMove(p) : undefined;
    }
  }

  private tolerance(): number {
    return this.view.pixelSize() * 8;
  }

  private hit(p: P2, accept?: (h: Hit) => boolean): Hit | null {
    return hitTest(this.session!.data, p, this.tolerance(), accept);
  }

  private snap(p: P2, exclude: (string | null | undefined)[] = []): Anchor | null {
    let best: { id: string; pos: P2; d: number } | null = null;
    for (const point of this.session!.data.points) {
      if (exclude.includes(point.id)) continue;
      const d = dist(p, [point.x, point.y]);
      if (d < this.tolerance() && (!best || d < best.d)) best = { id: point.id, pos: [point.x, point.y], d };
    }
    return best && { id: best.id, pos: best.pos };
  }

  private anchor(p: P2, exclude: (string | null | undefined)[] = []): Anchor {
    return this.snap(p, exclude) ?? { id: null, pos: p };
  }

  /** Horizontal/vertical inference within a few pixels, as Inventor shows it while drawing. */
  private hv(from: P2, to: P2): 'horizontal' | 'vertical' | null {
    const tol = this.view.pixelSize() * 6;
    const dx = Math.abs(to[0] - from[0]);
    const dy = Math.abs(to[1] - from[1]);
    if (dy < tol && dx > tol) return 'horizontal';
    if (dx < tol && dy > tol) return 'vertical';
    return null;
  }

  /** Solves the changed sketch; on failure nothing changes. Successful changes are undo steps. */
  private apply(next: SketchData, conflictMessage?: string, record = true): boolean {
    const s = this.session!;
    if (record && s.constructionMode) {
      const known = new Set(s.data.entities.map((e) => e.id));
      next = { ...next, entities: next.entities.map((e) => (known.has(e.id) ? e : { ...e, construction: true })) };
    }
    const result = this.solver!.solve(next);
    if (!result.ok) {
      if (conflictMessage) this.ui.notify(conflictMessage);
      return false;
    }
    if (record) {
      this.undoStack.push(s.data);
      this.redoStack = [];
    }
    this.patch({ data: result.data, dof: result.dof });
    this.updateStatus();
    return true;
  }

  private updateStatus(): void {
    const s = this.session;
    if (!s) return;
    this.ui.setStatusInfo(
      s.dof === 0 ? this.ctx.t('sketch-core.fullyConstrained') : this.ctx.t('sketch-core.dimensionsNeeded', { count: s.dof }),
    );
  }

  private resetTool(): void {
    this.tool = {};
    this.patch({ preview: null, picked: [] });
    this.prompt();
  }

  private escape(): boolean {
    const s = this.session;
    if (!s) return false;
    if (s.editDim) {
      this.patch({ editDim: null });
      return true;
    }
    if (this.tool.start || this.tool.clicks?.length || this.tool.pending || this.tool.dimFirst || this.tool.corner || this.tool.tangent || s.picked.length > 0) {
      this.resetTool();
      return true;
    }
    if (s.tool !== 'select') {
      this.setTool('select');
      return true;
    }
    if (s.selected.length > 0) {
      this.patch({ selected: [] });
      return true;
    }
    return false;
  }

  private contextMenu(): MenuEntry[] {
    const s = this.session;
    if (!s) return [];
    const entries: MenuEntry[] = [];
    if (s.stage === 'select' && SELECTION_TOOLS.includes(s.tool)) entries.push({ label: this.ctx.t('sketch-core.continue'), run: () => this.confirmStep() });
    if (s.tool !== 'select') entries.push({ label: this.ctx.t('sketch-core.ok'), run: () => this.setTool('select') });
    entries.push({ label: this.ctx.t('sketch-core.finish'), run: () => this.finish() });
    // The most used tools, as in Inventor's sketch marking menu.
    for (const tool of ['line', 'circle', 'rectangle', 'dimension'] as const)
      if (tool !== s.tool) entries.push({ label: this.ctx.t(`sketch-core.${tool}`), run: () => this.setTool(tool) });
    return entries;
  }

  // Point (hole centre) ------------------------------------------------------------

  private pointDown(p: P2): void {
    if (this.snap(p)) return; // a point is already there
    const d = draft(this.session!.data);
    d.point(p);
    this.apply(d.data);
  }

  // Line ---------------------------------------------------------------------

  private lineTarget(start: Anchor, p: P2): { target: P2; snapId: string | null; hv: 'horizontal' | 'vertical' | null } {
    const snapped = this.snap(p, [start.id]);
    // Ending on an existing point that is (almost) level or plumb still gets H/V, as in Inventor.
    if (snapped) return { target: snapped.pos, snapId: snapped.id, hv: this.hv(start.pos, snapped.pos) };
    const hv = this.hv(start.pos, p);
    const target: P2 = hv === 'horizontal' ? [p[0], start.pos[1]] : hv === 'vertical' ? [start.pos[0], p[1]] : p;
    return { target, snapId: null, hv };
  }

  private lineMove(p: P2): void {
    const start = this.tool.start;
    if (!start) {
      const s = this.snap(p);
      this.patch({ preview: { ...EMPTY, points: s ? [s.pos] : [] } });
      return;
    }
    const { target, snapId, hv } = this.lineTarget(start, p);
    this.patch({
      preview: {
        ...EMPTY,
        lines: [[start.pos, target]],
        points: snapId ? [target] : [],
        glyph: hv ? { at: mid(start.pos, target), text: hv === 'horizontal' ? 'H' : 'V' } : undefined,
      },
    });
  }

  private lineDown(p: P2, e: ViewportPointer): void {
    const start = this.tool.start;
    if (!start) {
      this.tool.start = this.anchor(p);
      this.tool.chainFirst = this.tool.start.id;
      this.prompt(1);
      return;
    }
    if (e.detail >= 2) {
      this.resetTool();
      return;
    }
    const { target, snapId, hv } = this.lineTarget(start, p);
    if (dist(target, start.pos) < this.tolerance() / 4) return;
    const d = draft(this.session!.data);
    const a = start.id ?? d.point(start.pos);
    const b = snapId ?? d.point(target);
    const line = d.entity({ kind: 'line', p1: a, p2: b });
    if (hv) d.constraint({ kind: hv, line });
    if (!this.apply(d.data, this.ctx.t('sketch-core.conflict'))) return;
    this.tool.chainFirst ??= a;
    if (b === this.tool.chainFirst) {
      this.resetTool(); // closed the loop
      return;
    }
    this.tool.start = { id: b, pos: pos(this.session!.data, b) };
    this.lineMove(p);
  }

  // Rectangle (two points) ---------------------------------------------------------

  private rectanglePreview(a: P2, b: P2): Preview {
    const c: P2 = [b[0], a[1]];
    const e: P2 = [a[0], b[1]];
    return { ...EMPTY, lines: [[a, c], [c, b], [b, e], [e, a]] };
  }

  private rectangleMove(p: P2): void {
    const start = this.tool.start;
    const s = this.snap(p, [start?.id]);
    this.patch({ preview: start ? this.rectanglePreview(start.pos, s?.pos ?? p) : { ...EMPTY, points: s ? [s.pos] : [] } });
  }

  private rectangleDown(p: P2): void {
    const start = this.tool.start;
    if (!start) {
      this.tool.start = this.anchor(p);
      this.prompt(1);
      return;
    }
    const end = this.anchor(p, [start.id]);
    const [x1, y1] = start.pos;
    const [x2, y2] = end.pos;
    const min = this.tolerance() / 4;
    if (Math.abs(x2 - x1) < min || Math.abs(y2 - y1) < min) return;
    const d = draft(this.session!.data);
    const p1 = start.id ?? d.point(start.pos);
    const p2 = d.point([x2, y1]);
    const p3 = end.id ?? d.point(end.pos);
    const p4 = d.point([x1, y2]);
    const l1 = d.entity({ kind: 'line', p1, p2 });
    const l2 = d.entity({ kind: 'line', p1: p2, p2: p3 });
    const l3 = d.entity({ kind: 'line', p1: p3, p2: p4 });
    const l4 = d.entity({ kind: 'line', p1: p4, p2: p1 });
    d.constraint({ kind: 'horizontal', line: l1 });
    d.constraint({ kind: 'vertical', line: l2 });
    d.constraint({ kind: 'horizontal', line: l3 });
    d.constraint({ kind: 'vertical', line: l4 });
    this.apply(d.data, this.ctx.t('sketch-core.conflict'));
    this.resetTool();
  }

  // Circle (center point) --------------------------------------------------------------

  private circleMove(p: P2): void {
    const center = this.tool.start;
    const s = this.snap(p, [center?.id]);
    this.patch({
      preview: center ? { ...EMPTY, circles: [{ c: center.pos, r: dist(center.pos, p) }] } : { ...EMPTY, points: s ? [s.pos] : [] },
    });
  }

  private circleDown(p: P2): void {
    const center = this.tool.start;
    if (!center) {
      this.tool.start = this.anchor(p);
      this.prompt(1);
      return;
    }
    const radius = dist(center.pos, p);
    if (radius < this.tolerance() / 4) return;
    const d = draft(this.session!.data);
    const c = center.id ?? d.point(center.pos);
    d.entity({ kind: 'circle', center: c, radius });
    this.apply(d.data, this.ctx.t('sketch-core.conflict'));
    this.resetTool();
  }

  // Arc (three points: start, end, a point on the arc) ------------------------------------------

  private arcMove(p: P2): void {
    const clicks = this.tool.clicks ?? [];
    if (clicks.length === 2) {
      const arc = arcThrough(clicks[0]!.pos, clicks[1]!.pos, p);
      this.patch({
        preview: arc
          ? { ...EMPTY, arcs: [{ c: arc.center, r: arc.radius, from: clicks[0]!.pos, to: clicks[1]!.pos, ccw: arc.ccw }] }
          : { ...EMPTY, lines: [[clicks[0]!.pos, clicks[1]!.pos]] },
      });
      return;
    }
    const s = this.snap(p);
    this.patch({ preview: { ...EMPTY, lines: clicks.length === 1 ? [[clicks[0]!.pos, s?.pos ?? p]] : [], points: s ? [s.pos] : [] } });
  }

  private arcDown(p: P2): void {
    const clicks = (this.tool.clicks ??= []);
    if (clicks.length < 2) {
      clicks.push(this.anchor(p, clicks.map((c) => c.id)));
      this.prompt(clicks.length);
      return;
    }
    const [a, b] = clicks as [Anchor, Anchor];
    const arc = arcThrough(a.pos, b.pos, p);
    if (!arc) return;
    const d = draft(this.session!.data);
    const ia = a.id ?? d.point(a.pos);
    const ib = b.id ?? d.point(b.pos);
    const center = d.point(arc.center);
    const [start, end] = arc.ccw ? [ia, ib] : [ib, ia];
    d.entity({ kind: 'arc', center, start, end, radius: arc.radius });
    this.apply(d.data, this.ctx.t('sketch-core.conflict'));
    this.resetTool();
  }

  // General dimension -----------------------------------------------------------------------

  /** The dimension the user is placing; horizontal/vertical/aligned follows the cursor as in Inventor. */
  private pendingDimension(pending: Pending, cursor: P2): SketchDimension {
    const data = this.session!.data;
    if (pending.kind === 'curve') {
      const entity = data.entities.find((e) => e.id === pending.curve)!;
      const kind = entity.kind === 'arc' ? 'radius' : 'diameter';
      const c = entity.kind === 'line' ? cursor : pos(data, entity.center);
      const dim: SketchDimension = { id: 'preview', kind, curve: pending.curve, value: 0, offset: [cursor[0] - c[0], cursor[1] - c[1]] };
      return { ...dim, value: measure(data, dim) };
    }
    let a = pending.a;
    let b = pending.b;
    const pa = pos(data, a);
    const pb = pos(data, b);
    const inX = cursor[0] > Math.min(pa[0], pb[0]) && cursor[0] < Math.max(pa[0], pb[0]);
    const inY = cursor[1] > Math.min(pa[1], pb[1]) && cursor[1] < Math.max(pa[1], pb[1]);
    const kind = inX && !inY ? 'horizontal' : inY && !inX ? 'vertical' : 'distance';
    // Horizontal/vertical dimensions are signed; order the points so the value is positive.
    if ((kind === 'horizontal' && pb[0] < pa[0]) || (kind === 'vertical' && pb[1] < pa[1])) [a, b] = [b, a];
    const m = mid(pa, pb);
    const dim: SketchDimension = { id: 'preview', kind, a, b, value: 0, offset: [cursor[0] - m[0], cursor[1] - m[1]] };
    return { ...dim, value: measure(data, dim) };
  }

  private dimensionMove(p: P2): void {
    if (this.tool.pending) {
      this.patch({ preview: { ...EMPTY, dimension: this.pendingDimension(this.tool.pending, p) } });
      return;
    }
    this.patch({ hover: this.hit(p, (h) => h.kind !== 'dimension') });
  }

  private dimensionDown(p: P2): void {
    const s = this.session!;
    if (this.tool.pending) {
      const { id: _preview, ...dim } = this.pendingDimension(this.tool.pending, p);
      void _preview;
      let d = draft(s.data);
      let id = d.dimension(dim);
      if (!this.apply(d.data)) {
        // Over-constrained: Inventor offers a driven (reference) dimension instead.
        d = draft(s.data);
        id = d.dimension({ ...dim, driven: true });
        this.apply(d.data);
        this.ui.notify(this.ctx.t('sketch-core.drivenCreated'));
        this.resetTool();
        return;
      }
      this.resetTool();
      this.patch({ editDim: id });
      return;
    }
    const hit = this.hit(p, (h) => h.kind !== 'dimension');
    if (!hit) return;
    if (hit.kind === 'point') {
      if (this.tool.dimFirst && this.tool.dimFirst !== hit.id) this.tool.pending = { kind: 'points', a: this.tool.dimFirst, b: hit.id };
      else this.tool.dimFirst = hit.id;
      this.patch({ picked: [...s.picked, hit] });
      this.prompt(this.tool.pending ? 2 : 1);
      return;
    }
    const entity = s.data.entities.find((e) => e.id === hit.id)!;
    this.tool.pending = entity.kind === 'line' ? { kind: 'points', a: entity.p1, b: entity.p2 } : { kind: 'curve', curve: entity.id };
    this.patch({ picked: [hit] });
    this.prompt(2);
  }

  /** Sets a dimension's value from the edit box. */
  setDimensionValue(id: string, value: number, expr?: string): boolean {
    const s = this.session;
    if (!s) return false;
    if (!(value > 0)) {
      this.ui.notify(this.ctx.t('sketch-core.invalidValue'));
      return false;
    }
    const d = draft(s.data);
    const dim = d.data.dimensions.find((x) => x.id === id);
    if (!dim) return false;
    dim.value = value;
    if (expr) dim.expr = expr;
    else delete dim.expr;
    if (!this.apply(d.data, this.ctx.t('sketch-core.cannotSolve'))) return false;
    this.patch({ editDim: null });
    return true;
  }

  // Constraints -----------------------------------------------------------------------------------

  private accepts(want: 'line' | 'curve' | 'point' | 'round', h: Hit): boolean {
    if (want === 'point') return h.kind === 'point';
    if (h.kind !== 'entity') return false;
    const entity = this.session!.data.entities.find((e) => e.id === h.id);
    if (want === 'round') return entity?.kind === 'circle' || entity?.kind === 'arc';
    return want === 'curve' || entity?.kind === 'line';
  }

  private constraintMove(p: P2): void {
    const s = this.session!;
    const want = TOOL_NEEDS[s.tool]?.[s.picked.length];
    this.patch({ hover: want ? this.hit(p, (h) => this.accepts(want, h)) : null });
  }

  private constraintDown(p: P2): void {
    const s = this.session!;
    const needs = TOOL_NEEDS[s.tool];
    if (!needs) return;
    const want = needs[s.picked.length]!;
    const hit = this.hit(p, (h) => this.accepts(want, h));
    if (!hit) return;
    const picked = [...s.picked, hit];
    if (picked.length < needs.length) {
      this.patch({ picked });
      this.prompt(picked.length);
      return;
    }
    this.patch({ picked: [] });
    this.prompt();
    const [a, b, third] = picked.map((h) => h.id) as [string, string, string | undefined];
    const d = draft(s.data);
    const exists = (kind: SketchConstraint['kind']) =>
      d.data.constraints.some((c) =>
        'line' in c ? c.kind === kind && c.line === a : 'a' in c ? c.kind === kind && ((c.a === a && c.b === b) || (c.a === b && c.b === a)) : false,
      );
    switch (s.tool) {
      case 'horizontal':
      case 'vertical':
        if (exists(s.tool)) return;
        d.constraint({ kind: s.tool, line: a });
        break;
      case 'parallel':
      case 'perpendicular':
        if (a === b || exists(s.tool)) return;
        d.constraint({ kind: s.tool, a, b });
        break;
      case 'equal': {
        const ka = d.data.entities.find((e) => e.id === a)!.kind;
        const kb = d.data.entities.find((e) => e.id === b)!.kind;
        if (a === b || (ka === 'line') !== (kb === 'line')) {
          this.ui.notify(this.ctx.t('sketch-core.equalMismatch'));
          return;
        }
        if (exists('equal')) return;
        d.constraint({ kind: 'equal', a, b });
        break;
      }
      case 'coincident': {
        if (a === b) return;
        // Coincident points are merged into one, keeping a fixed point if there is one.
        const fixed = (id: string) => !!d.data.points.find((pt) => pt.id === id)?.fixed;
        if (fixed(a) && fixed(b)) return;
        const [keep, drop] = fixed(b) ? [b, a] : [a, b];
        const swap = (id: string) => (id === drop ? keep : id);
        d.data = renamePoints(d.data, swap);
        d.data.points = d.data.points.filter((pt) => pt.id !== drop);
        d.data.entities = d.data.entities.filter((e) => e.kind !== 'line' || e.p1 !== e.p2);
        d.data = cleanup(d.data);
        break;
      }
      case 'tangent':
      case 'collinear':
      case 'concentric':
        if (a === b || exists(s.tool)) return;
        d.constraint({ kind: s.tool, a, b });
        break;
      case 'symmetric':
        if (a === b || !third) return;
        d.constraint({ kind: 'symmetric', a, b, line: third });
        break;
      case 'fix': {
        const existing = d.data.constraints.find((c) => c.kind === 'fix' && c.point === a);
        if (existing) d.data.constraints = d.data.constraints.filter((c) => c !== existing);
        else d.constraint({ kind: 'fix', point: a });
        break;
      }
    }
    this.apply(d.data, this.ctx.t('sketch-core.conflict'));
  }

  // Phase 6 tools --------------------------------------------------------------------------------------

  /** New (or, with `only`, the given) entities of `next` as a tool preview. */
  private previewOf(next: SketchData | null, only?: Set<string>): Preview {
    if (!next) return EMPTY;
    const known = new Set(this.session!.data.entities.map((e) => e.id));
    const out: Preview = { lines: [], circles: [], arcs: [], points: [] };
    for (const e of next.entities) {
      if (only ? !only.has(e.id) : known.has(e.id)) continue;
      if (e.kind === 'line') out.lines.push([pos(next, e.p1), pos(next, e.p2)]);
      else if (e.kind === 'circle') out.circles.push({ c: pos(next, e.center), r: e.radius });
      else out.arcs.push({ c: pos(next, e.center), r: e.radius, from: pos(next, e.start), to: pos(next, e.end), ccw: true });
    }
    return out;
  }

  private snapPreview(p: P2, exclude: (string | null | undefined)[] = []): void {
    const s = this.snap(p, exclude);
    this.patch({ preview: { ...EMPTY, points: s ? [s.pos] : [] } });
  }

  // Centre rectangle, polygon (centre, then corner) ---------------------------------------------

  private twoClickBuild(center: Anchor, p: P2): SketchData | null {
    const s = this.session!;
    return s.tool === 'polygon' ? polygon(s.data, center, p, Math.round(s.options.sides)) : centerRectangle(s.data, center, p);
  }

  private twoClickMove(p: P2): void {
    const start = this.tool.start;
    if (!start) return this.snapPreview(p);
    this.patch({ preview: this.previewOf(this.twoClickBuild(start, p)) });
  }

  private twoClickDown(p: P2): void {
    if (!this.tool.start) {
      this.tool.start = this.anchor(p);
      this.prompt(1);
      return;
    }
    const next = this.twoClickBuild(this.tool.start, p);
    if (!next) return;
    this.apply(next, this.ctx.t('sketch-core.conflict'));
    this.resetTool();
  }

  // Centre point arc: centre, start, end; the direction follows the mouse ----------------------

  private arcCenterMove(p: P2): void {
    const s = this.session!;
    const clicks = this.tool.clicks ?? [];
    if (clicks.length === 2 && this.tool.sweep) {
      const [c, a] = clicks as [Anchor, Anchor];
      const angle = Math.atan2(p[1] - c.pos[1], p[0] - c.pos[0]);
      let delta = angle - this.tool.sweep.last;
      while (delta > Math.PI) delta -= 2 * Math.PI;
      while (delta < -Math.PI) delta += 2 * Math.PI;
      this.tool.sweep = { total: this.tool.sweep.total + delta, last: angle };
      this.patch({ preview: this.previewOf(centerArc(s.data, c, a, p, this.tool.sweep.total >= 0)) });
      return;
    }
    const snapped = this.snap(p);
    this.patch({ preview: { ...EMPTY, lines: clicks.length === 1 ? [[clicks[0]!.pos, snapped?.pos ?? p]] : [], points: snapped ? [snapped.pos] : [] } });
  }

  private arcCenterDown(p: P2): void {
    const clicks = (this.tool.clicks ??= []);
    if (clicks.length < 2) {
      clicks.push(this.anchor(p, clicks.map((c) => c.id)));
      if (clicks.length === 2) {
        const [c, a] = clicks as [Anchor, Anchor];
        this.tool.sweep = { total: 0, last: Math.atan2(a.pos[1] - c.pos[1], a.pos[0] - c.pos[0]) };
      }
      this.prompt(clicks.length);
      return;
    }
    const [c, a] = clicks as [Anchor, Anchor];
    const next = centerArc(this.session!.data, c, a, p, (this.tool.sweep?.total ?? 1) >= 0);
    if (next) this.apply(next, this.ctx.t('sketch-core.conflict'));
    this.resetTool();
  }

  // Tangent arc: from the end of a line or arc --------------------------------------------------

  private tangentSource(p: P2): { entity: string; point: string; dir: P2 } | null {
    const data = this.session!.data;
    const hit = this.hit(p, (h) => h.kind === 'point');
    if (!hit) return null;
    for (const e of data.entities) {
      if (e.kind === 'circle' || e.construction) continue;
      const dir = tangentAt(data, e.id, hit.id);
      if (dir) return { entity: e.id, point: hit.id, dir };
    }
    return null;
  }

  private buildTangentArc(t: { entity: string; point: string; dir: P2 }, p: P2): SketchData | null {
    const data = this.session!.data;
    const start = pos(data, t.point);
    const end = this.snap(p, [t.point]);
    const target = end?.pos ?? p;
    const arc = tangentArc(start, t.dir, target);
    if (!arc) return null;
    const d = draft(data);
    const e = end?.id ?? d.point(target);
    const c = d.point(arc.center);
    const id = d.entity({ kind: 'arc', center: c, start: arc.ccw ? t.point : e, end: arc.ccw ? e : t.point, radius: arc.radius });
    d.constraint({ kind: 'tangent', a: t.entity, b: id });
    return d.data;
  }

  private arcTangentMove(p: P2): void {
    const t = this.tool.tangent;
    if (!t) {
      const source = this.tangentSource(p);
      this.patch({ preview: { ...EMPTY, points: source ? [pos(this.session!.data, source.point)] : [] } });
      return;
    }
    this.patch({ preview: this.previewOf(this.buildTangentArc(t, p)) });
  }

  private arcTangentDown(p: P2): void {
    if (!this.tool.tangent) {
      const source = this.tangentSource(p);
      if (source) {
        this.tool.tangent = source;
        this.prompt(1);
      }
      return;
    }
    const next = this.buildTangentArc(this.tool.tangent, p);
    if (!next) return;
    this.apply(next, this.ctx.t('sketch-core.conflict'));
    this.resetTool();
  }

  // Slot (centre to centre), then the width ---------------------------------------------------------

  private slotBuild(p: P2): SketchData | null {
    const [a, b] = this.tool.clicks as [Anchor, Anchor];
    const ux = b.pos[0] - a.pos[0];
    const uy = b.pos[1] - a.pos[1];
    const l = Math.hypot(ux, uy);
    if (l < 1e-9) return null;
    const off = Math.abs((ux * (p[1] - a.pos[1]) - uy * (p[0] - a.pos[0])) / l);
    return slot(this.session!.data, a, b, 2 * off);
  }

  private slotMove(p: P2): void {
    const clicks = this.tool.clicks ?? [];
    if (clicks.length === 2) return this.patch({ preview: this.previewOf(this.slotBuild(p)) });
    const snapped = this.snap(p);
    this.patch({ preview: { ...EMPTY, lines: clicks.length === 1 ? [[clicks[0]!.pos, snapped?.pos ?? p]] : [], points: snapped ? [snapped.pos] : [] } });
  }

  private slotDown(p: P2): void {
    const clicks = (this.tool.clicks ??= []);
    if (clicks.length < 2) {
      const a = this.anchor(p, clicks.map((c) => c.id));
      if (clicks.length === 1 && dist(a.pos, clicks[0]!.pos) < this.tolerance() / 4) return;
      clicks.push(a);
      this.prompt(clicks.length);
      return;
    }
    const next = this.slotBuild(p);
    if (!next) return;
    this.apply(next, this.ctx.t('sketch-core.conflict'));
    this.resetTool();
  }

  // 2D fillet and chamfer: a corner point, or two lines meeting there ------------------------------

  private isCorner(pointId: string): boolean {
    const users = this.session!.data.entities.filter((e) => (e.kind === 'line' ? e.p1 === pointId || e.p2 === pointId : e.kind === 'arc' && (e.start === pointId || e.end === pointId || e.center === pointId)));
    return users.length === 2 && users.every((e) => e.kind === 'line');
  }

  private cornerHit(p: P2): Hit | null {
    return this.hit(p, (h) => (h.kind === 'point' ? this.isCorner(h.id) : this.accepts('line', h)));
  }

  private cornerMove(p: P2): void {
    this.patch({ hover: this.cornerHit(p) });
  }

  private cornerDown(p: P2): void {
    const s = this.session!;
    const hit = this.cornerHit(p);
    if (!hit) return;
    let point: string | null = null;
    if (hit.kind === 'point') point = hit.id;
    else if (!this.tool.corner) {
      this.tool.corner = hit.id;
      this.patch({ picked: [hit] });
      this.prompt(1);
      return;
    } else {
      const ends = (id: string) => {
        const e = s.data.entities.find((x) => x.id === id);
        return e?.kind === 'line' ? [e.p1, e.p2] : [];
      };
      point = ends(this.tool.corner).find((q) => ends(hit.id).includes(q)) ?? null;
    }
    this.tool.corner = undefined;
    this.patch({ picked: [] });
    this.prompt();
    if (!point || !this.isCorner(point)) {
      this.ui.notify(this.ctx.t('sketch-core.noCorner'));
      return;
    }
    const filletTool = s.tool === 'sketchFillet';
    const next = filletTool ? fillet(s.data, point, s.options.radius) : chamfer(s.data, point, s.options.distance);
    if (!next) {
      this.ui.notify(this.ctx.t('sketch-core.cornerTooSmall'));
      return;
    }
    if (this.apply(next)) return;
    // The radius dimension can over-constrain a fully dimensioned corner: keep the arc without it.
    if (filletTool && this.apply({ ...next, dimensions: next.dimensions.slice(0, -1) })) return;
    this.ui.notify(this.ctx.t('sketch-core.conflict'));
  }

  // Trim (X) and extend --------------------------------------------------------------------------------

  private trimDown(p: P2): void {
    const s = this.session!;
    const hit = this.hit(p, (h) => h.kind === 'entity');
    if (!hit) return;
    const next = s.tool === 'trim' ? trim(s.data, hit.id, p) : extend(s.data, hit.id, p);
    if (!next) {
      this.ui.notify(this.ctx.t(s.tool === 'trim' ? 'sketch-core.trimFailed' : 'sketch-core.extendFailed'));
      return;
    }
    this.patch({ hover: null, selected: [] });
    this.apply(next, this.ctx.t('sketch-core.conflict'));
  }

  // Project Geometry: model edges into the sketch ------------------------------------------------------

  private projectDown(e: ViewportPointer): void {
    const s = this.session!;
    const item = this.view.pick(e.x, e.y, ['edge']);
    if (item?.kind !== 'edge') return;
    const body = this.bodies.find((b) => b.id === item.bodyId);
    const group = body?.edgeGroups[item.edge];
    if (!body || !group) return;
    const segments: [Vec3, Vec3][] = [];
    for (let i = group.start; i < group.start + group.count; i++) {
      const o = i * 6;
      const v = body.edges;
      segments.push([
        [v[o]!, v[o + 1]!, v[o + 2]!],
        [v[o + 3]!, v[o + 4]!, v[o + 5]!],
      ]);
    }
    const plane = this.planeOf(s.data);
    const next = project(s.data, orderPolyline(segments).map((q) => toPlane(plane, q)));
    if (next) this.apply(next, this.ctx.t('sketch-core.conflict'));
  }

  // Selection tools: offset, move, copy, rotate, mirror, patterns ---------------------------------------

  private selectedEntities(): string[] {
    return this.session!.selected.filter((h) => h.kind === 'entity').map((h) => h.id);
  }

  private buildSelectionTool(p: P2, line?: string): SketchData | null {
    const s = this.session!;
    const ids = this.selectedEntities();
    const o = s.options;
    const from = this.tool.start?.pos;
    switch (s.tool) {
      case 'offset':
        return offset(s.data, ids, p);
      case 'move':
        return from ? move(s.data, ids, [p[0] - from[0], p[1] - from[1]]) : null;
      case 'copy':
        return from ? copy(s.data, ids, [p[0] - from[0], p[1] - from[1]]) : null;
      case 'rotate':
        return rotate(s.data, ids, p, (o.angle * Math.PI) / 180);
      case 'mirror':
        return line ? mirror(s.data, ids, line) : null;
      case 'patternRect':
        return rectangularPattern(s.data, ids, { count1: Math.round(o.count1), spacing1: o.spacing1, count2: Math.round(o.count2), spacing2: o.spacing2 });
      case 'patternPolar':
        return circularPattern(s.data, ids, p, Math.round(o.count), o.polarAngle);
      default:
        return null;
    }
  }

  private previewSelectionTool(p: P2 | null, line?: string): void {
    const s = this.session!;
    const next = this.buildSelectionTool(p ?? [0, 0], line);
    const inPlace = s.tool === 'move' || s.tool === 'rotate';
    this.patch({ preview: this.previewOf(next, inPlace ? new Set(this.selectedEntities()) : undefined) });
  }

  private selectionToolMove(p: P2): void {
    const s = this.session!;
    if (s.stage === 'select') return this.patch({ hover: this.hit(p, (h) => h.kind === 'entity') });
    if (s.tool === 'patternRect') return;
    if (s.tool === 'mirror') {
      const hit = this.hit(p, (h) => this.accepts('line', h) && !this.selectedEntities().includes(h.id));
      this.patch({ hover: hit });
      if (hit) this.previewSelectionTool(p, hit.id);
      else this.patch({ preview: null });
      return;
    }
    if ((s.tool === 'move' || s.tool === 'copy') && !this.tool.start) return this.snapPreview(p);
    this.previewSelectionTool(this.snap(p)?.pos ?? p);
  }

  private selectionToolDown(p: P2, _e: ViewportPointer): void {
    const s = this.session!;
    if (s.stage === 'select') {
      const hit = this.hit(p, (h) => h.kind === 'entity');
      if (!hit) return;
      const same = (h: Hit) => h.kind === hit.kind && h.id === hit.id;
      this.patch({ selected: s.selected.some(same) ? s.selected.filter((h) => !same(h)) : [...s.selected, hit] });
      return;
    }
    switch (s.tool) {
      case 'move':
      case 'copy':
        if (!this.tool.start) {
          this.tool.start = this.anchor(p);
          this.prompt(1);
          return;
        }
        return this.applySelectionTool(this.snap(p)?.pos ?? p);
      case 'mirror': {
        const hit = this.hit(p, (h) => this.accepts('line', h) && !this.selectedEntities().includes(h.id));
        if (hit) this.applySelectionTool(p, hit.id);
        return;
      }
      case 'patternRect':
        return;
      default:
        return this.applySelectionTool(this.snap(p)?.pos ?? p);
    }
  }

  /** Applies the selection tool once, then returns to Select (as Inventor closes the dialog). */
  applySelectionTool(p: P2, line?: string): void {
    const next = this.buildSelectionTool(p, line);
    if (!next) {
      this.ui.notify(this.ctx.t('sketch-core.toolFailed'));
      return;
    }
    if (!this.apply(next, this.ctx.t('sketch-core.conflict'))) return;
    this.patch({ selected: [] });
    this.setTool('select');
  }

  // Select, drag, delete -----------------------------------------------------------------------------

  private isFixed(pointId: string): boolean {
    const data = this.session!.data;
    return !!data.points.find((p) => p.id === pointId)?.fixed || data.constraints.some((c) => c.kind === 'fix' && c.point === pointId);
  }

  private selectDown(p: P2, e: ViewportPointer): void {
    const s = this.session!;
    const hit = this.hit(p);
    if (e.detail >= 2 && hit?.kind === 'dimension') {
      const dim = s.data.dimensions.find((x) => x.id === hit.id);
      if (dim && !dim.driven) this.patch({ editDim: hit.id });
      return;
    }
    if (hit?.kind === 'point' && !this.isFixed(hit.id)) this.tool.drag = { point: hit.id, start: s.data };
    const same = (h: Hit) => hit && h.kind === hit.kind && h.id === hit.id;
    if (!hit) this.patch({ selected: e.shiftKey || e.ctrlKey ? s.selected : [] });
    else if (e.shiftKey || e.ctrlKey) this.patch({ selected: s.selected.some(same) ? s.selected.filter((h) => !same(h)) : [...s.selected, hit] });
    else this.patch({ selected: [hit] });
  }

  private selectMove(p: P2): void {
    const drag = this.tool.drag;
    if (drag) {
      const result = this.solver!.solve(this.session!.data, { point: drag.point, x: p[0], y: p[1] });
      if (result.ok) this.patch({ data: result.data });
      return;
    }
    this.patch({ hover: this.hit(p) });
  }

  private selectUp(): void {
    const drag = this.tool.drag;
    if (!drag) return;
    this.tool.drag = undefined;
    const moved = drag.start !== this.session!.data;
    this.apply(this.session!.data, undefined, false);
    if (moved) {
      this.undoStack.push(drag.start);
      this.redoStack = [];
    }
  }

  /** Deletes the selected geometry, constraints and dimensions (Delete key). */
  deleteSelection(): void {
    const s = this.session;
    if (!s || s.selected.length === 0) return;
    const remove = new Set(s.selected.map((h) => `${h.kind}:${h.id}`));
    let data: SketchData = {
      ...s.data,
      points: s.data.points.filter((p) => p.fixed || !remove.has(`point:${p.id}`)),
      entities: s.data.entities.filter((e) => !remove.has(`entity:${e.id}`)),
      dimensions: s.data.dimensions.filter((d) => !remove.has(`dimension:${d.id}`)),
    };
    data = cleanup(data, s.data);
    this.patch({ selected: [], hover: null });
    this.apply(data);
  }

  /** Label position of a dimension in sketch coordinates. */
  labelOf(dim: SketchDimension): P2 {
    const anchor = dimensionAnchor(this.session!.data, dim);
    return [anchor[0] + dim.offset[0], anchor[1] + dim.offset[1]];
  }
}

/** Orders the tessellation segments of one edge into a polyline. */
function orderPolyline(segments: [Vec3, Vec3][]): Vec3[] {
  if (segments.length === 0) return [];
  const same = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-4;
  const rest = segments.slice(1);
  const out: Vec3[] = [segments[0]![0], segments[0]![1]];
  while (rest.length > 0) {
    const end = out[out.length - 1]!;
    const start = out[0]!;
    let i = rest.findIndex(([a, b]) => same(a, end) || same(b, end));
    if (i >= 0) {
      const [a, b] = rest.splice(i, 1)[0]!;
      out.push(same(a, end) ? b : a);
      continue;
    }
    i = rest.findIndex(([a, b]) => same(a, start) || same(b, start));
    if (i < 0) break;
    const [a, b] = rest.splice(i, 1)[0]!;
    out.unshift(same(a, start) ? b : a);
  }
  return out;
}
