/** Editing helpers shared by the sketch tools: a mutable copy with fresh ids, and cleanup. */
import type { P2, SketchConstraint, SketchData, SketchDimension, SketchEntity } from '@core/api';
import { nextId } from './geometry';

export type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;

/** Copy of the sketch with helpers that hand out fresh ids. */
export function draft(data: SketchData) {
  const d: SketchData = structuredClone(data);
  const ids = (list: { id: string }[]) => list.map((x) => x.id);
  return {
    data: d,
    point(p: P2, fixed = false): string {
      const id = nextId(ids(d.points), 'p');
      d.points.push(fixed ? { id, x: p[0], y: p[1], fixed: true } : { id, x: p[0], y: p[1] });
      return id;
    },
    entity(e: WithoutId<SketchEntity>): string {
      const id = nextId(ids(d.entities), 'e');
      d.entities.push({ ...e, id } as SketchEntity);
      return id;
    },
    constraint(c: WithoutId<SketchConstraint>): string {
      const id = nextId(ids(d.constraints), 'c');
      d.constraints.push({ ...c, id } as SketchConstraint);
      return id;
    },
    dimension(dim: WithoutId<SketchDimension>): string {
      const id = nextId(ids(d.dimensions), 'd', 0);
      d.dimensions.push({ ...dim, id } as SketchDimension);
      return id;
    },
  };
}

export type Draft = ReturnType<typeof draft>;

/** Point ids an entity uses. */
export function entityPoints(e: SketchEntity): string[] {
  return e.kind === 'line' ? [e.p1, e.p2] : e.kind === 'circle' ? [e.center] : [e.center, e.start, e.end];
}

/** Replaces point ids in entities, constraints and dimensions. */
export function renamePoints(data: SketchData, swap: (id: string) => string): SketchData {
  return {
    ...data,
    entities: data.entities.map((e) =>
      e.kind === 'line'
        ? { ...e, p1: swap(e.p1), p2: swap(e.p2) }
        : e.kind === 'circle'
          ? { ...e, center: swap(e.center) }
          : { ...e, center: swap(e.center), start: swap(e.start), end: swap(e.end) },
    ),
    dimensions: data.dimensions.map((x) => ('a' in x ? { ...x, a: swap(x.a), b: swap(x.b) } : x)),
    constraints: data.constraints.map((c) => {
      if (c.kind === 'fix' || c.kind === 'pointOnCurve') return { ...c, point: swap(c.point) };
      if (c.kind === 'coincident' || c.kind === 'symmetric') return { ...c, a: swap(c.a), b: swap(c.b) };
      return c;
    }),
  };
}

/**
 * Removes entities, constraints, dimensions and points that refer to deleted things.
 * Points that were free in `before` (sketch points such as hole centres) are kept.
 */
export function cleanup(data: SketchData, before: SketchData = data): SketchData {
  const points = new Set(data.points.map((p) => p.id));
  const entities = data.entities.filter((e) => entityPoints(e).every((p) => points.has(p)) && (e.kind !== 'line' || e.p1 !== e.p2));
  const entityIds = new Set(entities.map((e) => e.id));
  const used = new Set<string>(['o']);
  for (const e of entities) for (const p of entityPoints(e)) used.add(p);
  // Free points (hole centres) stay unless they were deleted.
  const referenced = new Set(before.entities.flatMap(entityPoints));
  for (const p of data.points) if (!referenced.has(p.id)) used.add(p.id);
  const keepPoint = (id: string) => used.has(id) && points.has(id);
  const constraints = data.constraints.filter((c) => {
    switch (c.kind) {
      case 'horizontal':
      case 'vertical':
        return entityIds.has(c.line);
      case 'parallel':
      case 'perpendicular':
      case 'equal':
      case 'tangent':
      case 'collinear':
      case 'concentric':
        return entityIds.has(c.a) && entityIds.has(c.b) && c.a !== c.b;
      case 'coincident':
        return keepPoint(c.a) && keepPoint(c.b) && c.a !== c.b;
      case 'pointOnCurve': {
        // An end point of the curve lies on it anyway (would be redundant).
        const curve = entities.find((e) => e.id === c.curve);
        return keepPoint(c.point) && !!curve && (curve.kind === 'circle' || !entityPoints(curve).includes(c.point) || (curve.kind === 'arc' && curve.center === c.point));
      }
      case 'fix':
        return keepPoint(c.point);
      case 'symmetric':
        return keepPoint(c.a) && keepPoint(c.b) && entityIds.has(c.line);
    }
  });
  const dimensions = data.dimensions.filter((d) => ('curve' in d ? entityIds.has(d.curve) : keepPoint(d.a) && keepPoint(d.b)));
  return { ...data, points: data.points.filter((p) => keepPoint(p.id)), entities, constraints, dimensions };
}
