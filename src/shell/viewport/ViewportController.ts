/**
 * Graphics window: owns the three.js renderer, the orthographic camera and the
 * Inventor-style mouse navigation. Implements the `view` service.
 */
import {
  AmbientLight,
  BufferGeometry,
  CanvasTexture,
  Color,
  SRGBColorSpace,
  DirectionalLight,
  DoubleSide,
  Group,
  Line,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
  WebGLRenderer,
  EdgesGeometry,
  BufferAttribute,
  MeshPhongMaterial,
  BackSide,
  FrontSide,
  Plane,
  type Intersection,
  type Object3D,
  Raycaster,
  Vector2,
} from 'three';
import type { MenuEntry, PickItem, PickKind, ViewportInteraction, ViewportPointer } from '../../core/services';
import { sameSelection } from '../../core/selection';
import type { SketchPlaneId } from '../../core/sketch';
import type { BodyMesh, WorkPlaneData } from '../../core/geometry';
import type { NavigationMode, Vec3, ViewService } from '../../core/services';
import type { OriginItem } from '../../core/document';
import {
  type ViewState,
  cloneView,
  fitSphere,
  halfHeight,
  homeView,
  interpolate,
  orbit,
  pan,
  sameView,
  viewFrom,
  zoomAt,
} from './cameraMath';

export interface ViewportOptions {
  /** Inventor: rolling the wheel forward zooms out. `true` reverses that. */
  zoomInvert: () => boolean;
  animate: () => boolean;
}

type Listener = () => void;

const ANIMATION_MS = 280;
const HISTORY_LIMIT = 50;
const AXIS_COLORS = { x: 0xd04040, y: 0x40a040, z: 0x4060d0 };
const WORK_FEATURE_COLOR = 0xe8a33d;
const BODY_COLOR = 0xa9b6c3;
const EDGE_COLOR = 0x1e252c;
/** Inside of a body seen through the section plane: reads as the cut face. */
const SECTION_COLOR = 0xc8553d;
const HOVER_COLOR = 0xd9402b;
const SELECTED_COLOR = 0x1f6fb2;

export type PickResult = PickItem;
const ALL_KINDS: PickKind[] = ['originPlane', 'workPlane', 'face', 'edge'];

export class ViewportController implements ViewService {
  readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, -100000, 100000);
  private readonly origin = new Group();
  private readonly bodies = new Group();
  private hiddenBodies = new Set<string>();
  /** Indexed face geometry per displayed body (the mesh may show a coloured copy). */
  private bodyGeometries: BufferGeometry[] = [];
  private analysisColors: Record<string, Float32Array> | null = null;
  /** Section view: everything on the negative side of this plane is hidden. */
  private section: Plane | null = null;
  private readonly originParts = new Map<OriginItem, Group | Mesh | Line>();
  private readonly triadScene = new Scene();
  private readonly triadCamera = new OrthographicCamera(-1.6, 1.6, 1.6, -1.6, -10, 10);

  private view: ViewState = homeView();
  private history: ViewState[] = [];
  private navMode: NavigationMode | null = null;
  private drag: { mode: NavigationMode; x: number; y: number; pointerId: number; start: { x: number; y: number }; fromMode: boolean } | null = null;
  private animation: { from: ViewState; to: ViewState; start: number } | null = null;
  private lastWheel = 0;
  private width = 1;
  private height = 1;
  private frame = 0;
  private disposed = false;
  private readonly viewListeners = new Set<Listener>();
  private readonly modeListeners = new Set<Listener>();
  private readonly resizeObserver: ResizeObserver;
  private readonly raycaster = new Raycaster();
  private interaction: ViewportInteraction | null = null;
  private interactionPointer: number | null = null;
  private leftPress: { x: number; y: number } | null = null;
  /** Click counting for double clicks (PointerEvent.detail is not reliable). */
  private lastDown = { time: 0, x: 0, y: 0, count: 0 };
  private docOrigin: Record<OriginItem, boolean> = { yz: false, xz: false, xy: false, x: false, y: false, z: false, center: false };
  private pickingPlanes = false;
  private selectedPlanes = new Set<SketchPlaneId>();
  private hoveredPlane: SketchPlaneId | null = null;
  private bodyData: BodyMesh[] = [];
  private readonly highlights = new Group();
  private readonly workPlanes = new Group();
  private workPlaneData: WorkPlaneData[] = [];
  private hoveredItem: PickResult | null = null;
  private selectedItems: PickResult[] = [];
  /** Click on empty space, an origin plane or a face without an active interaction. */
  onPick: ((item: PickResult | null, e: ViewportPointer) => void) | null = null;
  onContextMenu: ((entries: MenuEntry[], x: number, y: number) => void) | null = null;
  /** Right click without an interaction: the item under the cursor (or null for empty space). */
  onContextPick: ((item: PickResult | null, x: number, y: number) => void) | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly options: ViewportOptions,
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.autoClear = false;
    this.renderer.localClippingEnabled = true;

    // Camera-relative lighting: a key light from upper left behind the viewer plus soft ambient,
    // so faces stay distinguishable from every view direction.
    this.scene.add(new AmbientLight(0xffffff, 1.5));
    const key = new DirectionalLight(0xffffff, 1.6);
    key.position.set(-0.4, 0.6, 1);
    key.target.position.set(0, 0, -1);
    this.camera.add(key, key.target);
    const fill = new DirectionalLight(0xffffff, 0.5);
    fill.position.set(0.6, -0.3, 0.6);
    fill.target.position.set(0, 0, -1);
    this.camera.add(fill, fill.target);
    this.scene.add(this.camera);
    this.buildOrigin();
    this.scene.add(this.origin);
    this.scene.add(this.bodies);
    this.scene.add(this.highlights);
    this.scene.add(this.workPlanes);
    this.buildTriad();

    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerup', this.onPointerUp);
    canvas.addEventListener('pointercancel', this.onPointerUp);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    canvas.addEventListener('contextmenu', this.onContextMenuEvent);
    canvas.addEventListener('pointerleave', () => this.setHovered(null));
    // Middle-click autoscroll would steal the pan gesture.
    // Clicks in the graphics window must not take the focus away from dialog fields
    // (e.g. the dimension edit box), and middle-click autoscroll would steal the pan gesture.
    canvas.addEventListener('mousedown', (e) => e.preventDefault());

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement ?? canvas);
    this.resize();
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.resizeObserver.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.renderer.dispose();
  }

  // ---- ViewService -------------------------------------------------------

  home(): void {
    const target = this.fitted(homeView());
    this.goTo(target);
  }

  previous(): void {
    const previous = this.history.pop();
    if (previous) this.goTo(previous, { record: false });
  }

  lookFrom(direction: Vec3): void {
    this.goTo(viewFrom(new Vector3(...direction), this.view));
  }

  zoomAll(): void {
    this.goTo(this.fitted(this.view));
  }

  setNavigationMode(mode: NavigationMode | null): void {
    if (this.navMode === mode) return;
    this.navMode = mode;
    this.canvas.dataset.navMode = mode ?? '';
    this.modeListeners.forEach((l) => l());
  }

  getNavigationMode(): NavigationMode | null {
    return this.navMode;
  }

  project(point: Vec3): { x: number; y: number } {
    this.applyCamera();
    const ndc = new Vector3(...point).project(this.camera);
    return { x: ((ndc.x + 1) / 2) * this.width, y: ((1 - ndc.y) / 2) * this.height };
  }

  pixelSize(): number {
    return (2 * halfHeight(this.view)) / this.height;
  }

  onChange(listener: () => void): () => void {
    return this.onViewChange(listener);
  }

  setInteraction(interaction: ViewportInteraction | null): void {
    this.interaction = interaction;
    this.interactionPointer = null;
    this.canvas.style.cursor = interaction?.cursor ?? '';
  }

  /** Esc: ends a navigation mode first, then lets the interaction handle it. */
  escape(): boolean {
    if (this.navMode) {
      this.setNavigationMode(null);
      return true;
    }
    return this.interaction?.escape?.() ?? false;
  }

  pickOriginPlane(x: number, y: number): SketchPlaneId | null {
    this.applyCamera();
    this.raycaster.setFromCamera(new Vector2((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1), this.camera);
    const planes = (['xy', 'xz', 'yz'] as const).filter((id) => this.originParts.get(id)!.visible);
    let best: { id: SketchPlaneId; distance: number } | null = null;
    for (const id of planes) {
      const mesh = (this.originParts.get(id) as Group).children[0] as Mesh;
      const hit = this.raycaster.intersectObject(mesh, false)[0];
      if (hit && (!best || hit.distance < best.distance)) best = { id, distance: hit.distance };
    }
    return best?.id ?? null;
  }

  /** Ray hits on a body part, without those hidden by the section plane. */
  private visibleHits(object: Object3D): Intersection[] {
    // Raycasting ignores `visible`; hidden bodies must not be picked.
    if (object.parent && !object.parent.visible) return [];
    const hits = this.raycaster.intersectObject(object, false);
    const plane = this.section;
    return plane ? hits.filter((h) => plane.distanceToPoint(h.point) >= -1e-6) : hits;
  }

  /** Section view (Inventor: Halbschnittansicht): keeps the side `normal` points to; `null` ends it. */
  setSectionPlane(section: { origin: Vec3; normal: Vec3 } | null): void {
    this.section = section
      ? new Plane().setFromNormalAndCoplanarPoint(new Vector3(...section.normal).normalize(), new Vector3(...section.origin))
      : null;
    this.applySection();
    this.requestRender();
  }

  getSectionPlane(): { origin: Vec3; normal: Vec3 } | null {
    if (!this.section) return null;
    const origin = this.section.coplanarPoint(new Vector3());
    return { origin: [origin.x, origin.y, origin.z], normal: [this.section.normal.x, this.section.normal.y, this.section.normal.z] };
  }

  private applySection(): void {
    const planes = this.section ? [this.section] : [];
    for (const group of this.bodies.children) {
      const [mesh, edges, cap] = group.children as [Mesh, LineSegments, Mesh];
      const face = mesh.material as MeshPhongMaterial;
      face.clippingPlanes = planes;
      // With a section the inside shows through: draw it flat in the section colour.
      face.side = this.section ? FrontSide : DoubleSide;
      face.needsUpdate = true;
      (edges.material as LineBasicMaterial).clippingPlanes = planes;
      cap.visible = !!this.section;
      (cap.material as MeshBasicMaterial).clippingPlanes = planes;
    }
  }

  pick(x: number, y: number, kinds: PickKind[] = ALL_KINDS): PickResult | null {
    this.applyCamera();
    this.raycaster.setFromCamera(new Vector2((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1), this.camera);
    // Edges win when the cursor is within a few pixels of one (as in Inventor),
    // but only visible ones: an edge behind the nearest face is hidden.
    if (kinds.includes('edge')) {
      let nearestFace = Infinity;
      for (const group of this.bodies.children) {
        // With a section, the inside (cap) hides what lies behind the cut as well.
        const cap = group.children[2];
        for (const part of cap?.visible ? [group.children[0]!, cap] : [group.children[0]!]) {
          const hit = this.visibleHits(part)[0];
          if (hit) nearestFace = Math.min(nearestFace, hit.distance);
        }
      }
      const visibleUpTo = nearestFace + this.pixelSize() * 3;
      this.raycaster.params.Line = { threshold: this.pixelSize() * 5 };
      let bestEdge: { item: PickResult; distance: number } | null = null;
      this.bodies.children.forEach((group, i) => {
        const body = this.bodyData[i];
        if (!body) return;
        for (const hit of this.visibleHits(group.children[1]!)) {
          if (hit.distance > visibleUpTo) continue;
          const segment = Math.floor((hit.index ?? 0) / 2);
          const edge = body.edgeGroups.findIndex((g) => segment >= g.start && segment < g.start + g.count);
          if (edge < 0) continue;
          const d = hit.distanceToRay ?? 0;
          if (!bestEdge || d < bestEdge.distance) bestEdge = { item: { kind: 'edge', bodyId: body.id, edge, mid: body.edgeGroups[edge]!.mid }, distance: d };
        }
      });
      if (bestEdge) return (bestEdge as { item: PickResult }).item;
    }
    let best: { item: PickResult; distance: number } | null = null;
    const consider = (item: PickResult, distance: number) => {
      if (!best || distance < best.distance) best = { item, distance };
    };
    if (kinds.includes('originPlane')) {
      for (const id of ['xy', 'xz', 'yz'] as const) {
        const group = this.originParts.get(id) as Group;
        if (!group.visible) continue;
        const hit = this.raycaster.intersectObject(group.children[0]!, false)[0];
        if (hit) consider({ kind: 'originPlane', id }, hit.distance);
      }
    }
    if (kinds.includes('workPlane')) {
      this.workPlanes.children.forEach((group, i) => {
        const data = this.workPlaneData[i];
        const hit = this.raycaster.intersectObject(group.children[0]!, false)[0];
        if (data && hit) consider({ kind: 'workPlane', featureId: data.featureId, plane: data.plane }, hit.distance);
      });
    }
    if (kinds.includes('face')) {
      this.bodies.children.forEach((group, i) => {
        const body = this.bodyData[i];
        const hit = this.visibleHits(group.children[0]!)[0];
        if (!body || !hit || hit.faceIndex == null) return;
        const index = hit.faceIndex * 3;
        const face = body.faces.findIndex((f) => index >= f.start && index < f.start + f.count);
        // Faces win over planes lying in them (planes are drawn without depth).
        if (face >= 0) consider({ kind: 'face', bodyId: body.id, face, center: body.faces[face]!.center, plane: body.faces[face]!.plane, ...(body.faces[face]!.cylinder ? { cylinder: body.faces[face]!.cylinder } : {}) }, hit.distance - 1e-3);
      });
    }
    return (best as { item: PickResult } | null)?.item ?? null;
  }

  /** Selected faces, edges and work planes (origin planes have their own styles). */
  setSelectedItems(items: PickResult[]): void {
    this.selectedItems = items.filter((i) => i.kind !== 'originPlane');
    this.updateHighlights();
  }

  setWorkPlanes(planes: WorkPlaneData[]): void {
    for (const child of [...this.workPlanes.children]) {
      child.traverse((o) => {
        (o as Mesh).geometry?.dispose();
        ((o as Mesh).material as MeshBasicMaterial | undefined)?.dispose?.();
      });
      this.workPlanes.remove(child);
    }
    this.workPlaneData = planes;
    const size = 50;
    for (const { plane } of planes) {
      const corner = (u: number, v: number) =>
        new Vector3(...plane.origin).addScaledVector(new Vector3(...plane.xDir), u).addScaledVector(new Vector3(...plane.yDir), v);
      const c = [corner(-size / 2, -size / 2), corner(size / 2, -size / 2), corner(size / 2, size / 2), corner(-size / 2, size / 2)];
      const fill = new BufferGeometry().setFromPoints([c[0]!, c[1]!, c[2]!, c[0]!, c[2]!, c[3]!]);
      const outline = new BufferGeometry().setFromPoints([c[0]!, c[1]!, c[1]!, c[2]!, c[2]!, c[3]!, c[3]!, c[0]!]);
      const group = new Group();
      group.add(
        new Mesh(fill, new MeshBasicMaterial({ color: WORK_FEATURE_COLOR, transparent: true, opacity: 0.18, side: DoubleSide, depthWrite: false })),
        new LineSegments(outline, new LineBasicMaterial({ color: WORK_FEATURE_COLOR })),
      );
      this.workPlanes.add(group);
    }
    this.updateHighlights();
  }

  private setHovered(item: PickResult | null): void {
    const plane = item?.kind === 'originPlane' ? item.id : null;
    if (plane !== this.hoveredPlane) this.setHoveredPlane(plane);
    const next = item && item.kind !== 'originPlane' ? item : null;
    const same = next && this.hoveredItem ? sameSelection(next, this.hoveredItem) : next === this.hoveredItem;
    if (!same) {
      this.hoveredItem = next;
      this.updateHighlights();
    }
  }

  /** Colours hovered/selected faces, edges and work planes as Inventor does. */
  private updateHighlights(): void {
    for (const child of [...this.highlights.children]) {
      const obj = child as Mesh;
      obj.geometry.dispose();
      (obj.material as MeshBasicMaterial).dispose();
      this.highlights.remove(obj);
    }
    // Work planes: restyle in place.
    this.workPlanes.children.forEach((group, i) => {
      const id = this.workPlaneData[i]?.featureId;
      const selected = this.selectedItems.some((s) => s.kind === 'workPlane' && s.featureId === id);
      const hovered = this.hoveredItem?.kind === 'workPlane' && this.hoveredItem.featureId === id;
      const color = selected ? SELECTED_COLOR : hovered ? HOVER_COLOR : WORK_FEATURE_COLOR;
      const fill = (group.children[0] as Mesh).material as MeshBasicMaterial;
      fill.color.setHex(color);
      fill.opacity = selected || hovered ? 0.32 : 0.18;
      ((group.children[1] as LineSegments).material as LineBasicMaterial).color.setHex(color);
    });
    const add = (item: PickResult, color: number) => {
      if (item.kind !== 'face' && item.kind !== 'edge') return;
      const index = this.bodyData.findIndex((b) => b.id === item.bodyId);
      const body = this.bodyData[index];
      const group = this.bodies.children[index];
      if (!body || !group) return;
      if (item.kind === 'face') {
        const range = body.faces[item.face];
        const source = (group.children[0] as Mesh).geometry;
        if (!range) return;
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', source.getAttribute('position'));
        geometry.setIndex(new BufferAttribute(body.indices.slice(range.start, range.start + range.count), 1));
        this.highlights.add(
          new Mesh(
            geometry,
            new MeshBasicMaterial({ color, transparent: true, opacity: 0.45, side: DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
          ),
        );
      } else {
        const range = body.edgeGroups[item.edge];
        if (!range) return;
        const geometry = new BufferGeometry();
        geometry.setAttribute('position', new BufferAttribute(body.edges.slice(range.start * 6, (range.start + range.count) * 6), 3));
        const line = new LineSegments(geometry, new LineBasicMaterial({ color, depthTest: false }));
        line.renderOrder = 2;
        this.highlights.add(line);
      }
    };
    for (const item of this.selectedItems) add(item, SELECTED_COLOR);
    if (this.hoveredItem) add(this.hoveredItem, HOVER_COLOR);
    this.requestRender();
  }

  showOriginPlanesForPicking(show: boolean): void {
    this.pickingPlanes = show;
    this.applyOriginVisibility();
  }

  setSelectedPlanes(ids: SketchPlaneId[]): void {
    this.selectedPlanes = new Set(ids);
    this.updatePlaneStyles();
  }

  // ---- Observation (ViewCube, status bar, tests) -------------------------

  getView(): ViewState {
    return cloneView(this.view);
  }

  isAnimating(): boolean {
    return this.animation !== null;
  }

  onViewChange(listener: Listener): () => void {
    this.viewListeners.add(listener);
    return () => this.viewListeners.delete(listener);
  }

  onModeChange(listener: Listener): () => void {
    this.modeListeners.add(listener);
    return () => this.modeListeners.delete(listener);
  }

  /** Orbit driven from outside the canvas (dragging the ViewCube). */
  orbitBy(dxPx: number, dyPx: number): void {
    this.setView(orbit(this.view, dxPx, dyPx));
  }

  /** Records the current view in the history before an external gesture. */
  markHistory(): void {
    this.pushHistory(this.view);
  }

  /** Replaces the displayed bodies: shaded faces plus dark model edges, as in Inventor. */
  setBodies(bodies: BodyMesh[]): void {
    this.bodyData = bodies;
    this.bodyGeometries.forEach((g) => g.dispose());
    this.bodyGeometries = [];
    this.hoveredItem = null;
    this.selectedItems = this.selectedItems.filter((i) => i.kind === 'workPlane');
    for (const child of [...this.bodies.children]) {
      child.traverse((o) => {
        const m = o as Mesh;
        m.geometry?.dispose();
        (m.material as { dispose?: () => void } | undefined)?.dispose?.();
      });
      this.bodies.remove(child);
    }
    for (const body of bodies) {
      const group = new Group();
      group.name = `body-${body.id}`;
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(body.positions, 3));
      geometry.setAttribute('normal', new BufferAttribute(body.normals, 3));
      geometry.setIndex(new BufferAttribute(body.indices, 1));
      this.bodyGeometries.push(geometry);
      group.add(
        new Mesh(
          geometry,
          new MeshPhongMaterial({
            color: BODY_COLOR,
            shininess: 30,
            specular: 0x333333,
            side: DoubleSide,
            // Push faces back a little so the edge lines stay visible on top.
            polygonOffset: true,
            polygonOffsetFactor: 1,
            polygonOffsetUnits: 1,
          }),
        ),
      );
      const edges = new BufferGeometry();
      edges.setAttribute('position', new BufferAttribute(body.edges, 3));
      group.add(new LineSegments(edges, new LineBasicMaterial({ color: EDGE_COLOR })));
      const cap = new Mesh(geometry, new MeshBasicMaterial({ color: SECTION_COLOR, side: BackSide }));
      group.add(cap);
      group.visible = !this.hiddenBodies.has(body.id);
      this.bodies.add(group);
    }
    this.applyAnalysisColors();
    this.applySection();
  }

  /**
   * Colours the triangles of the bodies for an analysis (sRGB 0..1 per triangle, keyed by
   * body id); `null` restores the normal shading. Colours whose triangle count does not
   * match the displayed body (stale after a rebuild) are ignored.
   */
  setAnalysisColors(colors: Record<string, Float32Array> | null): void {
    this.analysisColors = colors;
    this.applyAnalysisColors();
  }

  private applyAnalysisColors(): void {
    this.bodies.children.forEach((group, i) => {
      const body = this.bodyData[i];
      const indexed = this.bodyGeometries[i];
      if (!body || !indexed) return;
      const mesh = group.children[0] as Mesh;
      const material = mesh.material as MeshPhongMaterial;
      const triangles = body.indices.length / 3;
      const colors = this.analysisColors?.[body.id];
      if (colors && colors.length === triangles * 3) {
        // Flat colours per triangle need unshared vertices; the triangle order stays the
        // same, so picking (faceIndex) works unchanged.
        const flat = indexed.toNonIndexed();
        // Colours come as sRGB (like CSS); vertex colours are linear.
        const perVertex = new Float32Array(triangles * 9);
        const color = new Color();
        for (let t = 0; t < triangles; t++) {
          color.setRGB(colors[t * 3]!, colors[t * 3 + 1]!, colors[t * 3 + 2]!, SRGBColorSpace);
          for (let k = 0; k < 3; k++) perVertex.set([color.r, color.g, color.b], t * 9 + k * 3);
        }
        flat.setAttribute('color', new BufferAttribute(perVertex, 3));
        if (mesh.geometry !== indexed) mesh.geometry.dispose();
        mesh.geometry = flat;
        material.vertexColors = true;
        material.color.setHex(0xffffff);
      } else {
        if (mesh.geometry !== indexed) mesh.geometry.dispose();
        mesh.geometry = indexed;
        material.vertexColors = false;
        material.color.setHex(BODY_COLOR);
      }
      material.needsUpdate = true;
    });
    this.requestRender();
  }

  /** Hides bodies by id (Inventor: Sichtbarkeit in the model browser). */
  setHiddenBodies(ids: readonly string[]): void {
    this.hiddenBodies = new Set(ids);
    this.bodies.children.forEach((group, i) => {
      const body = this.bodyData[i];
      if (body) group.visible = !this.hiddenBodies.has(body.id);
    });
    this.requestRender();
  }

  setOriginVisibility(visible: Record<OriginItem, boolean>): void {
    this.docOrigin = visible;
    this.applyOriginVisibility();
  }

  private applyOriginVisibility(): void {
    for (const [item, object] of this.originParts) {
      const plane = item === 'xy' || item === 'xz' || item === 'yz';
      object.visible = this.docOrigin[item] || (plane && this.pickingPlanes) || (plane && this.selectedPlanes.has(item));
    }
    if (this.hoveredPlane && !this.originParts.get(this.hoveredPlane)!.visible) this.hoveredPlane = null;
    this.updatePlaneStyles();
  }

  private setHoveredPlane(id: SketchPlaneId | null): void {
    if (id === this.hoveredPlane) return;
    this.hoveredPlane = id;
    this.updatePlaneStyles();
  }

  /** Pre-highlight under the cursor and selection colour, as Inventor does for work planes. */
  private updatePlaneStyles(): void {
    for (const id of ['xy', 'xz', 'yz'] as const) {
      const group = this.originParts.get(id) as Group;
      const fill = (group.children[0] as Mesh).material as MeshBasicMaterial;
      const edge = (group.children[1] as LineSegments).material as LineBasicMaterial;
      const selected = this.selectedPlanes.has(id);
      const hovered = this.hoveredPlane === id;
      const color = selected ? SELECTED_COLOR : hovered ? HOVER_COLOR : WORK_FEATURE_COLOR;
      fill.color.setHex(color);
      fill.opacity = selected || hovered ? 0.32 : 0.18;
      edge.color.setHex(color);
    }
    this.requestRender();
  }

  private pointer(e: PointerEvent | MouseEvent): ViewportPointer {
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    this.applyCamera();
    this.raycaster.setFromCamera(new Vector2((x / this.width) * 2 - 1, -(y / this.height) * 2 + 1), this.camera);
    const { origin, direction } = this.raycaster.ray;
    return {
      x,
      y,
      button: e.button,
      shiftKey: e.shiftKey,
      ctrlKey: e.ctrlKey || e.metaKey,
      detail: this.lastDown.count,
      ray: { origin: origin.toArray() as Vec3, dir: direction.toArray() as Vec3 },
    };
  }

  // ---- View changes ------------------------------------------------------

  private goTo(target: ViewState, { record = true } = {}): void {
    if (sameView(target, this.view)) return;
    if (record) this.pushHistory(this.view);
    if (this.options.animate()) {
      this.animation = { from: cloneView(this.view), to: target, start: performance.now() };
      this.requestRender();
    } else {
      this.setView(target);
    }
  }

  private setView(view: ViewState): void {
    this.view = view;
    this.viewListeners.forEach((l) => l());
    this.requestRender();
  }

  private pushHistory(view: ViewState): void {
    const last = this.history.at(-1);
    if (last && sameView(last, view)) return;
    this.history.push(cloneView(view));
    if (this.history.length > HISTORY_LIMIT) this.history.shift();
  }

  /** Frames all visible geometry, or a 100 mm region around the origin if there is none. */
  private fitted(base: ViewState): ViewState {
    const points: Vector3[] = [];
    const objects: Object3D[] = [...this.originParts.values(), ...this.bodies.children];
    for (const object of objects) {
      if (!object.visible) continue;
      object.updateWorldMatrix(true, true);
      object.traverse((child) => {
        const geometry = (child as Mesh).geometry as BufferGeometry | undefined;
        if (!geometry) return;
        geometry.computeBoundingSphere();
        const sphere = geometry.boundingSphere!.clone().applyMatrix4(child.matrixWorld);
        points.push(sphere.center.clone().addScalar(sphere.radius), sphere.center.clone().subScalar(sphere.radius));
      });
    }
    if (points.length === 0) return fitSphere(base, new Vector3(), 50, this.width / this.height);
    const min = points.reduce((a, p) => a.min(p), points[0]!.clone());
    const max = points.reduce((a, p) => a.max(p), points[0]!.clone());
    const center = min.clone().add(max).multiplyScalar(0.5);
    return fitSphere(base, center, max.distanceTo(min) / 2, this.width / this.height);
  }

  // ---- Input -------------------------------------------------------------

  private onPointerDown = (e: PointerEvent): void => {
    if (this.drag) return;
    let mode: NavigationMode | null = null;
    if (e.button === 1) mode = e.shiftKey ? 'orbit' : 'pan';
    else if (e.button === 0 && this.navMode) mode = this.navMode;
    if (!mode) {
      if (e.button !== 0) return;
      const now = performance.now();
      const near = Math.hypot(e.clientX - this.lastDown.x, e.clientY - this.lastDown.y) < 5;
      this.lastDown = { time: now, x: e.clientX, y: e.clientY, count: near && now - this.lastDown.time < 450 ? this.lastDown.count + 1 : 1 };
      if (this.interaction) {
        this.interactionPointer = e.pointerId;
        this.canvas.setPointerCapture(e.pointerId);
        this.interaction.pointerDown?.(this.pointer(e));
      } else {
        this.leftPress = { x: e.clientX, y: e.clientY };
      }
      return;
    }
    e.preventDefault();
    this.animation = null;
    this.pushHistory(this.view);
    this.drag = { mode, x: e.clientX, y: e.clientY, pointerId: e.pointerId, start: { x: e.clientX, y: e.clientY }, fromMode: e.button === 0 };
    this.canvas.setPointerCapture(e.pointerId);
    this.canvas.dataset.dragging = mode;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.drag) {
      const p = this.pointer(e);
      this.interaction?.pointerMove?.(p);
      // Pre-highlight: everything without an interaction, otherwise what the interaction asks for.
      const kinds = this.interaction ? (this.interaction.pickKinds ?? []) : ALL_KINDS;
      this.setHovered(kinds.length > 0 ? this.pick(p.x, p.y, kinds) : null);
      return;
    }
    if (e.pointerId !== this.drag.pointerId) return;
    const dx = e.clientX - this.drag.x;
    const dy = e.clientY - this.drag.y;
    this.drag.x = e.clientX;
    this.drag.y = e.clientY;
    if (dx === 0 && dy === 0) return;
    switch (this.drag.mode) {
      case 'pan':
        this.setView(pan(this.view, dx, dy, this.height));
        break;
      case 'orbit':
        this.setView(orbit(this.view, dx, dy));
        break;
      case 'zoom': // F3: drag up to zoom in, around the view center
        this.setView(zoomAt(this.view, Math.exp(-dy * 0.01), 0, 0, this.width / this.height));
        break;
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.drag) {
      if (this.interactionPointer === e.pointerId) {
        this.canvas.releasePointerCapture(e.pointerId);
        this.interactionPointer = null;
        this.interaction?.pointerUp?.(this.pointer(e));
      } else if (this.leftPress && e.button === 0) {
        const moved = Math.hypot(e.clientX - this.leftPress.x, e.clientY - this.leftPress.y);
        this.leftPress = null;
        if (moved < 4) {
          const p = this.pointer(e);
          this.onPick?.(this.pick(p.x, p.y), p);
        }
      }
      return;
    }
    if (e.pointerId !== this.drag.pointerId) return;
    this.canvas.releasePointerCapture(e.pointerId);
    const { start, fromMode } = this.drag;
    this.drag = null;
    delete this.canvas.dataset.dragging;
    // In Pan/Zoom/Orbit mode a click without dragging still selects (e.g. a plane for a sketch).
    if (fromMode && !this.interaction && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 4) {
      const p = this.pointer(e);
      this.onPick?.(this.pick(p.x, p.y), p);
    }
  };

  private onContextMenuEvent = (e: MouseEvent): void => {
    e.preventDefault();
    if (this.drag) return;
    const p = this.pointer(e);
    if (!this.interaction) {
      this.onContextPick?.(this.pick(p.x, p.y), p.x, p.y);
      return;
    }
    const entries = this.interaction.contextMenu?.(p) ?? [];
    if (entries.length > 0) this.onContextMenu?.(entries, p.x, p.y);
  };

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    if (e.deltaY === 0) return;
    const now = performance.now();
    if (now - this.lastWheel > 500) this.pushHistory(this.view);
    this.lastWheel = now;
    this.animation = null;
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    const pixels = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    // Inventor default: wheel forward (deltaY < 0) zooms out.
    const sign = this.options.zoomInvert() ? -1 : 1;
    const factor = Math.exp(sign * pixels * 0.0015);
    this.setView(zoomAt(this.view, factor, ndcX, ndcY, this.width / this.height));
  };

  // ---- Rendering ---------------------------------------------------------

  requestRender(): void {
    if (this.disposed || this.frame) return;
    this.frame = requestAnimationFrame(this.render);
  }

  /** Brings the three.js camera in line with the current view state. */
  private applyCamera(): void {
    const aspect = this.width / this.height;
    const h = halfHeight(this.view);
    this.camera.left = -h * aspect;
    this.camera.right = h * aspect;
    this.camera.top = h;
    this.camera.bottom = -h;
    this.camera.position.copy(this.view.target).addScaledVector(this.view.dir, 10000);
    this.camera.up.copy(this.view.up);
    this.camera.lookAt(this.view.target);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  private resize(): void {
    const parent = this.canvas.parentElement ?? this.canvas;
    this.width = Math.max(1, parent.clientWidth);
    this.height = Math.max(1, parent.clientHeight);
    this.renderer.setSize(this.width, this.height, false);
    this.viewListeners.forEach((l) => l());
    this.requestRender();
  }

  private render = (now: number): void => {
    this.frame = 0;
    if (this.animation) {
      const t = Math.min(1, (now - this.animation.start) / ANIMATION_MS);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const to = this.animation.to;
      this.view = t >= 1 ? to : interpolate(this.animation.from, to, eased);
      if (t >= 1) this.animation = null;
      this.viewListeners.forEach((l) => l());
      if (this.animation) this.requestRender();
    }

    this.applyCamera();
    this.renderer.setViewport(0, 0, this.width, this.height);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);

    // Axis triad in the lower left corner, as in Inventor.
    const size = 84;
    this.triadCamera.position.copy(this.view.dir).multiplyScalar(5);
    this.triadCamera.up.copy(this.view.up);
    this.triadCamera.lookAt(0, 0, 0);
    this.renderer.clearDepth();
    this.renderer.setViewport(8, 8, size, size);
    this.renderer.render(this.triadScene, this.triadCamera);
    this.renderer.setViewport(0, 0, this.width, this.height);
  };

  // ---- Scene content -----------------------------------------------------

  private buildOrigin(): void {
    const planeGeometry = new PlaneGeometry(40, 40);
    const planeEdges = new EdgesGeometry(planeGeometry);
    const plane = (item: OriginItem, rotate: (g: Group) => void) => {
      const group = new Group();
      group.add(
        new Mesh(
          planeGeometry,
          new MeshBasicMaterial({ color: WORK_FEATURE_COLOR, transparent: true, opacity: 0.18, side: DoubleSide, depthWrite: false }),
        ),
        new LineSegments(planeEdges, new LineBasicMaterial({ color: WORK_FEATURE_COLOR })),
      );
      rotate(group);
      group.name = `origin-${item}`;
      this.originParts.set(item, group);
      this.origin.add(group);
    };
    plane('xy', () => {});
    plane('xz', (g) => g.rotateX(-Math.PI / 2));
    plane('yz', (g) => g.rotateY(Math.PI / 2));

    const axis = (item: OriginItem, to: Vector3, color: number) => {
      const line = new Line(
        new BufferGeometry().setFromPoints([to.clone().multiplyScalar(-30), to.clone().multiplyScalar(30)]),
        new LineBasicMaterial({ color }),
      );
      line.name = `origin-${item}`;
      this.originParts.set(item, line);
      this.origin.add(line);
    };
    axis('x', new Vector3(1, 0, 0), AXIS_COLORS.x);
    axis('y', new Vector3(0, 1, 0), AXIS_COLORS.y);
    axis('z', new Vector3(0, 0, 1), AXIS_COLORS.z);

    const center = new Mesh(new SphereGeometry(0.8, 16, 12), new MeshBasicMaterial({ color: WORK_FEATURE_COLOR }));
    center.name = 'origin-center';
    this.originParts.set('center', center);
    this.origin.add(center);

    for (const object of this.originParts.values()) object.visible = false;
  }

  private buildTriad(): void {
    for (const [axis, dir] of [
      ['x', new Vector3(1, 0, 0)],
      ['y', new Vector3(0, 1, 0)],
      ['z', new Vector3(0, 0, 1)],
    ] as const) {
      const color = AXIS_COLORS[axis];
      this.triadScene.add(
        new Line(new BufferGeometry().setFromPoints([new Vector3(), dir]), new LineBasicMaterial({ color, linewidth: 2 })),
      );
      const label = new Sprite(new SpriteMaterial({ map: textTexture(axis.toUpperCase(), color), depthTest: false }));
      label.position.copy(dir).multiplyScalar(1.3);
      label.scale.set(0.5, 0.5, 1);
      this.triadScene.add(label);
    }
  }
}

function textTexture(text: string, color: number): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillStyle = `#${new Color(color).getHexString()}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 32, 34);
  return new CanvasTexture(canvas);
}
