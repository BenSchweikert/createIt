/**
 * Maps a SketchData onto FreeCAD's PlaneGCS solver (WebAssembly) and reads the
 * solved geometry back. Driven (reference) dimensions are measured, not solved.
 */
import { GcsWrapper, init_planegcs_module, type SketchPrimitive } from '@salusoft89/planegcs';
import type { SketchData, SketchEntity, SketchPoint } from '@core/api';

export interface SolveResult {
  data: SketchData;
  /** Remaining degrees of freedom; 0 = fully constrained. */
  dof: number;
  ok: boolean;
  /** Ids of constraints/dimensions that conflict, if solving failed. */
  conflicting: string[];
}

export interface Drag {
  point: string;
  x: number;
  y: number;
}

export interface Solver {
  solve(data: SketchData, drag?: Drag): SolveResult;
}

const P = (id: string) => `p:${id}`;
const E = (id: string) => `e:${id}`;
const C = (id: string) => `c:${id}`;
const D = (id: string) => `d:${id}`;

function arcAngles(entity: Extract<SketchEntity, { kind: 'arc' }>, points: Map<string, SketchPoint>) {
  const c = points.get(entity.center)!;
  const s = points.get(entity.start)!;
  const e = points.get(entity.end)!;
  const start = Math.atan2(s.y - c.y, s.x - c.x);
  let end = Math.atan2(e.y - c.y, e.x - c.x);
  while (end <= start) end += 2 * Math.PI;
  return { start_angle: start, end_angle: end };
}

const endPointsOf = (e: SketchEntity | undefined): string[] => (!e ? [] : e.kind === 'line' ? [e.p1, e.p2] : e.kind === 'arc' ? [e.start, e.end] : []);

/** Normal of a curve at a point, with PlaneGCS's orientation (lines: left of p1→p2; circles: outwards). */
function normalAt(data: SketchData, e: SketchEntity, at: SketchPoint): [number, number] {
  const pt = (id: string) => data.points.find((p) => p.id === id)!;
  if (e.kind === 'line') {
    const a = pt(e.p1);
    const b = pt(e.p2);
    return [-(b.y - a.y), b.x - a.x];
  }
  const c = pt(e.center);
  return [at.x - c.x, at.y - c.y];
}

/**
 * 0 or π for PlaneGCS's angle_via_point, chosen from the geometry as currently drawn
 * (verified by the fillet/slot tests: smooth joins need π when the normals agree).
 */
function tangentAngle(data: SketchData, a: string, b: string, point: string): number {
  const ea = data.entities.find((e) => e.id === a)!;
  const eb = data.entities.find((e) => e.id === b)!;
  const at = data.points.find((p) => p.id === point)!;
  const [n1, n2] = [normalAt(data, ea, at), normalAt(data, eb, at)];
  return n1[0] * n2[0] + n1[1] * n2[1] >= 0 ? Math.PI : 0;
}

export function toPrimitives(data: SketchData, drag?: Drag): SketchPrimitive[] {
  const points = new Map(data.points.map((p) => [p.id, p]));
  const entities = new Map(data.entities.map((e) => [e.id, e]));
  const fixed = new Set(data.constraints.flatMap((c) => (c.kind === 'fix' ? [c.point] : [])));
  const out: SketchPrimitive[] = [];

  for (const p of data.points) out.push({ id: P(p.id), type: 'point', x: p.x, y: p.y, fixed: !!p.fixed || fixed.has(p.id) });
  if (drag) out.push({ id: 'drag', type: 'point', x: drag.x, y: drag.y, fixed: true });

  for (const e of data.entities) {
    if (e.kind === 'line') out.push({ id: E(e.id), type: 'line', p1_id: P(e.p1), p2_id: P(e.p2) });
    else if (e.kind === 'circle') out.push({ id: E(e.id), type: 'circle', c_id: P(e.center), radius: e.radius });
    else {
      out.push({ id: E(e.id), type: 'arc', c_id: P(e.center), start_id: P(e.start), end_id: P(e.end), radius: e.radius, ...arcAngles(e, points) });
      out.push({ id: `r:${e.id}`, type: 'arc_rules', a_id: E(e.id) });
    }
  }

  const kindOf = (id: string) => entities.get(id)?.kind;
  for (const c of data.constraints) {
    const id = C(c.id);
    switch (c.kind) {
      case 'horizontal':
        out.push({ id, type: 'horizontal_l', l_id: E(c.line) });
        break;
      case 'vertical':
        out.push({ id, type: 'vertical_l', l_id: E(c.line) });
        break;
      case 'parallel':
        out.push({ id, type: 'parallel', l1_id: E(c.a), l2_id: E(c.b) });
        break;
      case 'perpendicular':
        out.push({ id, type: 'perpendicular_ll', l1_id: E(c.a), l2_id: E(c.b) });
        break;
      case 'coincident':
        out.push({ id, type: 'p2p_coincident', p1_id: P(c.a), p2_id: P(c.b) });
        break;
      case 'equal': {
        const a = kindOf(c.a);
        const b = kindOf(c.b);
        if (a === 'line' && b === 'line') out.push({ id, type: 'equal_length', l1_id: E(c.a), l2_id: E(c.b) });
        else if (a === 'circle' && b === 'circle') out.push({ id, type: 'equal_radius_cc', c1_id: E(c.a), c2_id: E(c.b) });
        else if (a === 'arc' && b === 'arc') out.push({ id, type: 'equal_radius_aa', a1_id: E(c.a), a2_id: E(c.b) });
        else if (a === 'circle' && b === 'arc') out.push({ id, type: 'equal_radius_ca', c1_id: E(c.a), a2_id: E(c.b) });
        else if (a === 'arc' && b === 'circle') out.push({ id, type: 'equal_radius_ca', c1_id: E(c.b), a2_id: E(c.a) });
        break;
      }
      case 'pointOnCurve': {
        const k = kindOf(c.curve);
        if (k === 'line') out.push({ id, type: 'point_on_line_pl', p_id: P(c.point), l_id: E(c.curve) });
        else if (k === 'circle') out.push({ id, type: 'point_on_circle', p_id: P(c.point), c_id: E(c.curve) });
        else if (k === 'arc') out.push({ id, type: 'point_on_arc', p_id: P(c.point), a_id: E(c.curve) });
        break;
      }
      case 'fix':
        break; // handled through the point's `fixed` flag
      case 'tangent': {
        const [x, y] = [c.a, c.b];
        const shared = endPointsOf(entities.get(x)).find((p) => endPointsOf(entities.get(y)).includes(p));
        if (shared) {
          // Tangent at a common end point: PlaneGCS needs "angle via point" (tangent + coincident is redundant).
          out.push({ id, type: 'angle_via_point', crv1_id: E(x), crv2_id: E(y), p_id: P(shared), angle: tangentAngle(data, x, y, shared) });
          break;
        }
        const [kx, ky] = [kindOf(x), kindOf(y)];
        if (kx === 'line' && ky === 'circle') out.push({ id, type: 'tangent_lc', l_id: E(x), c_id: E(y) });
        else if (kx === 'circle' && ky === 'line') out.push({ id, type: 'tangent_lc', l_id: E(y), c_id: E(x) });
        else if (kx === 'line' && ky === 'arc') out.push({ id, type: 'tangent_la', l_id: E(x), a_id: E(y) });
        else if (kx === 'arc' && ky === 'line') out.push({ id, type: 'tangent_la', l_id: E(y), a_id: E(x) });
        else if (kx === 'circle' && ky === 'circle') out.push({ id, type: 'tangent_cc', c1_id: E(x), c2_id: E(y) });
        else if (kx === 'arc' && ky === 'arc') out.push({ id, type: 'tangent_aa', a1_id: E(x), a2_id: E(y) });
        else if (kx === 'circle' && ky === 'arc') out.push({ id, type: 'tangent_ca', c_id: E(x), a_id: E(y) });
        else if (kx === 'arc' && ky === 'circle') out.push({ id, type: 'tangent_ca', c_id: E(y), a_id: E(x) });
        break;
      }
      case 'collinear': {
        const b = entities.get(c.b);
        if (b?.kind !== 'line') break;
        out.push({ id: `${id}:1`, type: 'point_on_line_pl', p_id: P(b.p1), l_id: E(c.a) });
        out.push({ id: `${id}:2`, type: 'point_on_line_pl', p_id: P(b.p2), l_id: E(c.a) });
        break;
      }
      case 'concentric': {
        const a = entities.get(c.a);
        const b = entities.get(c.b);
        if (!a || !b || a.kind === 'line' || b.kind === 'line' || a.center === b.center) break;
        out.push({ id, type: 'p2p_coincident', p1_id: P(a.center), p2_id: P(b.center) });
        break;
      }
      case 'symmetric':
        out.push({ id, type: 'p2p_symmetric_ppl', p1_id: P(c.a), p2_id: P(c.b), l_id: E(c.line) });
        break;
    }
  }

  for (const d of data.dimensions) {
    if (d.driven) continue;
    const id = D(d.id);
    switch (d.kind) {
      case 'distance':
        out.push({ id, type: 'p2p_distance', p1_id: P(d.a), p2_id: P(d.b), distance: d.value });
        break;
      case 'horizontal':
      case 'vertical': {
        const prop = d.kind === 'horizontal' ? 'x' : 'y';
        // Signed: b lies on the positive side of a when the dimension was created.
        out.push({ id, type: 'difference', param1: { o_id: P(d.a), prop }, param2: { o_id: P(d.b), prop }, difference: d.value });
        break;
      }
      case 'diameter':
      case 'radius': {
        const arc = kindOf(d.curve) === 'arc';
        if (d.kind === 'diameter') {
          out.push(arc ? { id, type: 'arc_diameter', a_id: E(d.curve), diameter: d.value } : { id, type: 'circle_diameter', c_id: E(d.curve), diameter: d.value });
        } else {
          out.push(arc ? { id, type: 'arc_radius', a_id: E(d.curve), radius: d.value } : { id, type: 'circle_radius', c_id: E(d.curve), radius: d.value });
        }
        break;
      }
    }
  }

  if (drag) out.push({ id: 'drag-c', type: 'p2p_coincident', p1_id: P(drag.point), p2_id: 'drag', temporary: true });
  return out;
}

const unprefix = (id: string) => id.slice(2).replace(/:\d+$/, '');

export function createSolver(gcs: GcsWrapper): Solver {
  return {
    solve(data, drag) {
      gcs.clear_data();
      gcs.push_primitives_and_params(toPrimitives(data, drag));
      const status = gcs.solve();
      // Redundant constraints over-constrain the sketch just like conflicting ones (Inventor refuses both).
      const conflicting = [
        ...(gcs.has_gcs_conflicting_constraints() ? gcs.get_gcs_conflicting_constraints() : []),
        ...(gcs.has_gcs_redundant_constraints() ? gcs.get_gcs_redundant_constraints() : []),
      ];
      const ok = (status === 0 || status === 1) && conflicting.length === 0;
      // gcs.dof() reflects the system pushed last; temporary drag constraints do not reduce it.
      const dof = gcs.gcs.dof();
      if (!ok) return { data, dof, ok, conflicting: conflicting.filter((c) => c.startsWith('c:') || c.startsWith('d:')).map(unprefix) };
      gcs.apply_solution();
      const solved = new Map(gcs.sketch_index.get_primitives().map((p) => [p.id, p as unknown as Record<string, number>]));
      const next: SketchData = {
        ...data,
        points: data.points.map((p) => {
          const s = solved.get(P(p.id));
          return s ? { ...p, x: s.x!, y: s.y! } : p;
        }),
        entities: data.entities.map((e) => {
          if (e.kind === 'line') return e;
          const s = solved.get(E(e.id));
          return s ? { ...e, radius: s.radius! } : e;
        }),
      };
      return { data: next, dof, ok, conflicting: [] };
    },
  };
}

let shared: Promise<Solver> | null = null;

/** Loads PlaneGCS once; in the browser pass the URL of planegcs.wasm. */
export function loadSolver(wasmUrl?: string): Promise<Solver> {
  shared ??= (async () => {
    const mod = await init_planegcs_module(wasmUrl ? { locateFile: () => wasmUrl } : undefined);
    const gcs = new GcsWrapper(new mod.GcsSystem());
    gcs.debug_mode = 0; // DebugMode.NoDebug: keep the console quiet
    return createSolver(gcs);
  })();
  return shared;
}
