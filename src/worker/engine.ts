/**
 * Regeneration and export, independent of the worker plumbing so it can be
 * tested in Node with the real kernel.
 */
import type {
  BodyMesh,
  CylinderData,
  ExportRequest,
  ExportResult,
  MeasureRef,
  MeasureResult,
  ProjectionRequest,
  ProjectionResult,
  FeatureError,
  FeatureInstance,
  FeatureOperation,
  InterferenceResult,
  RegenerateResult,
  TessellationOptions,
  Vec3,
  WorkPlaneData,
} from '../core/geometry';
import { basisFromNormal } from '../core/sketch';
import { MM_PER } from '../core/units';
import { checkMesh, concat, layFlat, scale, weld } from '../kernel/mesh';
import type { BuildContext, BuildResult, ExporterWriter, FeatureBuilder, GeometryKernel, Solid, WorkerModule } from '../kernel/types';

interface Body {
  id: string;
  solid: Solid;
}

export class GeometryEngine {
  private readonly builders = new Map<string, FeatureBuilder>();
  private readonly writers = new Map<string, ExporterWriter>();
  private bodies: Body[] = [];

  constructor(
    private readonly kernel: GeometryKernel,
    modules: WorkerModule[],
  ) {
    for (const module of modules) {
      for (const [id, builder] of Object.entries(module.features ?? {})) {
        if (this.builders.has(id)) throw new Error(`Feature builder "${id}" defined twice`);
        this.builders.set(id, builder);
      }
      for (const [id, writer] of Object.entries(module.exporters ?? {})) {
        if (this.writers.has(id)) throw new Error(`Exporter "${id}" defined twice`);
        this.writers.set(id, writer);
      }
    }
  }

  get kernelName(): string {
    return this.kernel.name;
  }

  /** Rebuilds all bodies from the feature list. A failing feature is reported and skipped. */
  regenerate(features: FeatureInstance[], display: TessellationOptions): RegenerateResult {
    const start = performance.now();
    const { bodies, errors, workPlanes } = this.build(features, 0);
    this.bodies = bodies;
    const meshes: BodyMesh[] = [];
    bodies.forEach((body, index) => {
      try {
        const { faceGroups, ...mesh } = this.kernel.tessellate(body.solid, display);
        const faceInfo = this.kernel.faces(body.solid);
        const edgeMesh = this.kernel.edges(body.solid, display);
        const edgeInfo = this.kernel.edgeInfo(body.solid);
        meshes.push({
          id: body.id,
          name: String(index + 1),
          ...mesh,
          faces: faceGroups.map((g, i) => ({
            ...g,
            center: faceInfo[i]?.center ?? [0, 0, 0],
            plane: faceInfo[i]?.planar ? basisFromNormal(faceInfo[i]!.center, faceInfo[i]!.normal) : null,
            ...(faceInfo[i]?.cylinder ? { cylinder: faceInfo[i]!.cylinder } : {}),
          })),
          edges: edgeMesh.segments,
          edgeGroups: edgeMesh.groups.map((g, i) => ({ ...g, mid: edgeInfo[i]?.mid ?? [0, 0, 0] })),
          volume: this.kernel.volume(body.solid),
          ...(this.kernel.isMesh(body.solid) ? { mesh: true } : {}),
        });
      } catch (error) {
        errors.push({ featureId: body.id, message: `Tessellation failed: ${String(error)}` });
      }
    });
    return { bodies: meshes, workPlanes, errors, duration: performance.now() - start };
  }

  /** Runs the builders over a feature list; `depth` counts nested components (placed parts). */
  private build(features: FeatureInstance[], depth: number): { bodies: Body[]; errors: FeatureError[]; workPlanes: WorkPlaneData[] } {
    const bodies: Body[] = [];
    const errors: FeatureError[] = [];
    const tools = new Map<string, { solid: Solid; operation: FeatureOperation }[]>();
    const workPlanes: WorkPlaneData[] = [];

    const context: BuildContext = {
      feature: (id) => features.find((f) => f.id === id && !f.suppressed),
      body: (id) => {
        const body = id ? bodies.find((b) => b.id === id) : bodies.at(-1);
        return body ? { id: body.id, solid: body.solid } : null;
      },
      toolsOf: (id) => tools.get(id) ?? [],
      workPlane: (id) => workPlanes.find((w) => w.featureId === id)?.plane ?? null,
      buildPart: (part) => {
        // A part placing itself (directly or through others) would never end.
        if (depth >= 8) throw new Error('Components are nested too deeply');
        const built = this.build(part, depth + 1);
        if (built.errors.length > 0) throw new Error(`The component has errors: ${built.errors[0]!.message}`);
        if (built.bodies.length === 0) throw new Error('The component has no body');
        return built.bodies.map((b) => b.solid);
      },
    };

    const combine = (featureId: string, solid: Solid, operation: FeatureOperation) => {
      const target = bodies.at(-1);
      if (!target && (operation === 'cut' || operation === 'intersect')) throw new Error('There is no body to cut or intersect yet');
      if (operation === 'newBody' || !target) bodies.push({ id: featureId, solid });
      else if (operation === 'join') target.solid = this.kernel.fuse(target.solid, solid);
      else if (operation === 'cut') target.solid = this.kernel.cut(target.solid, solid);
      else target.solid = this.kernel.intersect(target.solid, solid);
    };

    for (const feature of features) {
      if (feature.suppressed) continue;
      const builder = this.builders.get(feature.type);
      if (!builder) {
        errors.push({ featureId: feature.id, message: `Unknown feature type "${feature.type}"` });
        continue;
      }
      try {
        const built = builder(feature.params, this.kernel, context);
        const results: BuildResult[] = built === null ? [] : Array.isArray(built) ? built : [built];
        const own: { solid: Solid; operation: FeatureOperation }[] = [];
        for (const result of results) {
          if ('workPlane' in result) {
            workPlanes.push({ featureId: feature.id, plane: result.workPlane });
          } else if ('replace' in result) {
            const body = bodies.find((b) => b.id === result.body);
            if (!body) throw new Error('The body this feature modifies no longer exists');
            body.solid = result.replace;
          } else {
            combine(feature.id, result.solid, result.operation);
            own.push(result);
          }
        }
        if (own.length > 0) tools.set(feature.id, own);
      } catch (error) {
        errors.push({ featureId: feature.id, message: error instanceof Error ? error.message : String(error) });
      }
    }

    return { bodies, errors, workPlanes };
  }

  /** Tessellates the current bodies with the export settings and writes the file. */
  measure(refs: MeasureRef[]): MeasureResult {
    if (refs.length === 0 || refs.length > 2) throw new Error('Measure one or two elements');
    return this.kernel.measure(
      refs.map((ref) => {
        const body = this.bodies.find((b) => b.id === ref.bodyId);
        if (!body) throw new Error('The body no longer exists');
        return { solid: body.solid, kind: ref.kind, ...(ref.kind === 'body' ? {} : { index: ref.index }) };
      }),
    );
  }

  project(request: ProjectionRequest): ProjectionResult {
    const bodies = request.bodyIds ? this.bodies.filter((b) => request.bodyIds!.includes(b.id)) : this.bodies;
    const solids = bodies.map((b) => b.solid);
    const cylinders = solids.flatMap((s) => this.kernel.faces(s).flatMap((f) => (f.cylinder ? [f.cylinder] : [])));
    const middle = solids.length > 0 ? this.centre(solids) : ([0, 0, 0] as Vec3);
    return {
      views: request.views.map((view) => {
        const up = cross(view.direction, view.xDir);
        const to2d = (p: Vec3): [number, number] => [dot(p, view.xDir), dot(p, up)];
        // Cutting plane of a section: through the middle, moved by `sectionOffset` against the view direction.
        const centre = add(middle, mul(view.direction, -(view.sectionOffset ?? 0)));
        let drawn = solids;
        let hatch: Float32Array | undefined;
        if (view.section && solids.length > 0) {
          drawn = solids.flatMap((s) => {
            try {
              return [this.kernel.intersect(s, this.halfSpace(centre, view.direction))];
            } catch {
              return [];
            }
          });
          // Boundary of the cut faces: model edges lying in the cutting plane.
          const out: number[] = [];
          for (const s of drawn) {
            const seg = this.kernel.edges(s, { chordTolerance: request.tolerance, angularTolerance: 5 }).segments;
            for (let i = 0; i < seg.length; i += 6) {
              const a: Vec3 = [seg[i]!, seg[i + 1]!, seg[i + 2]!];
              const b: Vec3 = [seg[i + 3]!, seg[i + 4]!, seg[i + 5]!];
              const on = (p: Vec3) => Math.abs(dot(sub(p, centre), view.direction)) < 1e-4;
              if (on(a) && on(b)) out.push(...to2d(a), ...to2d(b));
            }
          }
          hatch = new Float32Array(out);
        }
        const { visible, hidden } = this.kernel.project(drawn, view, request.tolerance);
        const min: [number, number] = [Infinity, Infinity];
        const max: [number, number] = [-Infinity, -Infinity];
        for (const list of [visible, hidden]) {
          for (let i = 0; i < list.length; i += 2) {
            min[0] = Math.min(min[0], list[i]!);
            max[0] = Math.max(max[0], list[i]!);
            min[1] = Math.min(min[1], list[i + 1]!);
            max[1] = Math.max(max[1], list[i + 1]!);
          }
        }
        if (min[0] > max[0]) min.fill(0), max.fill(0);

        // Holes and shafts: circles where the axis points at the viewer, centre lines where it lies across.
        const circles: ProjectionResult['views'][number]['circles'] = [];
        const axes: ProjectionResult['views'][number]['axes'] = [];
        const kept = (c: CylinderData) => !view.section || dot(sub(c.origin, centre), view.direction) <= c.radius + 1e-6;
        for (const c of cylinders) {
          if (!kept(c)) continue;
          const along = Math.abs(dot(c.axis, view.direction));
          if (along > 0.9999) {
            const center = to2d(c.origin);
            const sweep = c.sweep ?? 360;
            const known = circles.find((o) => near2(o.center, center) && Math.abs(o.radius - c.radius) < 1e-4);
            // A hole split into two half faces: add up the sweeps.
            if (known) known.sweep = Math.min(360, known.sweep + sweep);
            else circles.push({ center, radius: c.radius, sweep });
          } else if (along < 1e-4 && c.span && (c.sweep ?? 360) >= 179) {
            const a = to2d(add(c.origin, mul(c.axis, c.span[0])));
            const b = to2d(add(c.origin, mul(c.axis, c.span[1])));
            const same = axes.find((o) => collinear(o, a, b));
            if (same) Object.assign(same, extend(same, a, b));
            else axes.push({ a, b });
          }
        }
        for (const c of circles) c.full = c.sweep >= 359;
        return { id: view.id, visible, hidden, min, max, circles, axes, ...(hatch ? { hatch, sectionOrigin: centre } : {}) };
      }),
    };
  }

  /** Pairs of bodies sharing volume (bounding boxes first, then the exact common part). */
  interference(bodyIds: string[] | null): InterferenceResult {
    const bodies = bodyIds ? this.bodies.filter((b) => bodyIds.includes(b.id)) : this.bodies;
    const boxes = bodies.map((b) => this.box(b.solid));
    const pairs: InterferenceResult['pairs'] = [];
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const [a, b] = [boxes[i]!, boxes[j]!];
        if ([0, 1, 2].some((k) => a.min[k]! > b.max[k]! - 1e-6 || b.min[k]! > a.max[k]! - 1e-6)) continue;
        let volume = 0;
        try {
          volume = this.kernel.volume(this.kernel.intersect(bodies[i]!.solid, bodies[j]!.solid));
        } catch {
          // No common part (OCCT may fail on an empty result).
        }
        // Touching faces give no volume; below a thousandth of a cubic millimetre is noise.
        if (volume > 1e-3) pairs.push({ a: bodies[i]!.id, b: bodies[j]!.id, volume });
      }
    }
    return { pairs };
  }

  private box(solid: Solid): { min: number[]; max: number[] } {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    const { positions } = this.kernel.tessellate(solid, { chordTolerance: 0.5, angularTolerance: 30 });
    for (let i = 0; i < positions.length; i++) {
      min[i % 3] = Math.min(min[i % 3]!, positions[i]!);
      max[i % 3] = Math.max(max[i % 3]!, positions[i]!);
    }
    return { min, max };
  }

  /** Centre of the bounding box of the solids (coarse tessellation). */
  private centre(solids: Solid[]): Vec3 {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const s of solids) {
      const { positions } = this.kernel.tessellate(s, { chordTolerance: 0.5, angularTolerance: 30 });
      for (let i = 0; i < positions.length; i++) {
        min[i % 3] = Math.min(min[i % 3]!, positions[i]!);
        max[i % 3] = Math.max(max[i % 3]!, positions[i]!);
      }
    }
    return [0, 1, 2].map((k) => (min[k]! + max[k]!) / 2) as Vec3;
  }

  /** Large box on the far side of the plane through `point` with normal `towardsViewer`. */
  private halfSpace(point: Vec3, towardsViewer: Vec3): Solid {
    const size = 10000;
    // The box stands on its base along +Z; turn +Z into the direction away from the viewer.
    let box = this.kernel.box([size, size, size], [0, 0, 0]);
    const target = mul(towardsViewer, -1);
    const axis = cross([0, 0, 1], target);
    const angle = (Math.acos(Math.max(-1, Math.min(1, target[2]))) * 180) / Math.PI;
    if (Math.hypot(...axis) > 1e-9) box = this.kernel.rotate(box, angle, [0, 0, 0], axis);
    else if (target[2] < 0) box = this.kernel.rotate(box, 180, [0, 0, 0], [1, 0, 0]);
    return this.kernel.translate(box, point);
  }

  export(request: ExportRequest): ExportResult {
    const writer = this.writers.get(request.exporterId);
    if (!writer) throw new Error(`Unknown exporter "${request.exporterId}"`);
    if (this.bodies.length === 0) throw new Error('The part has no bodies to export');
    const bodies = request.bodyIds ? this.bodies.filter((b) => request.bodyIds!.includes(b.id)) : this.bodies;
    if (bodies.length === 0) throw new Error('No bodies selected for export');

    let welded = bodies.map((body) => {
      const mesh = this.kernel.tessellate(body.solid, request.tessellation);
      return weld(mesh.positions, mesh.indices);
    });
    if (request.layFlat) {
      const turned = layFlat(welded.map((m) => m.positions), request.layFlat);
      welded = welded.map((m, i) => ({ ...m, positions: turned[i]! }));
    }
    const report = checkMesh(concat(welded));
    const factor = 1 / MM_PER[request.unit];
    const data = writer(
      welded.map((mesh, i) => ({ name: `${request.name}_${i + 1}`, positions: scale(mesh.positions, factor), indices: mesh.indices, solid: bodies[i]!.solid })),
      { name: request.name, unit: request.unit, options: request.options ?? {}, kernel: this.kernel, ...(request.layFlat ? { layFlat: request.layFlat } : {}) },
    );
    const exactVolume = bodies.reduce((sum, body) => sum + this.kernel.volume(body.solid), 0);
    return { data, report, exactVolume, bodies: bodies.length };
  }
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const near2 = (a: [number, number], b: [number, number]) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4;

/** Both points lie on the line through the segment (coaxial faces share one centre line). */
function collinear(s: { a: [number, number]; b: [number, number] }, a: [number, number], b: [number, number]): boolean {
  const d = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
  const len = Math.hypot(d[0]!, d[1]!) || 1;
  const off = (p: [number, number]) => Math.abs((p[0] - s.a[0]) * d[1]! - (p[1] - s.a[1]) * d[0]!) / len;
  return off(a) < 1e-4 && off(b) < 1e-4;
}

/** The longest segment on the common line covering all four points. */
function extend(s: { a: [number, number]; b: [number, number] }, a: [number, number], b: [number, number]) {
  const d = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
  const t = (p: [number, number]) => (p[0] - s.a[0]) * d[0]! + (p[1] - s.a[1]) * d[1]!;
  const points = [s.a, s.b, a, b].sort((p, q) => t(p) - t(q));
  return { a: points[0]!, b: points[3]! };
}
