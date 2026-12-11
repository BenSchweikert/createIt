/** Main-thread helpers: picked faces as constraint geometry, and re-solving the whole assembly. */
import type { DocumentService, PickItem } from '@core/api';
import { constraintParams, type ComponentParams, type ConstraintParams, type GeometryRef } from './params';
import { sideFromWorld, solve, type SolveResult } from './solve';
import type { V3 } from './transform';

export const COMPONENT = 'feature-component.component';
export const CONSTRAINT = 'feature-component.constraint';

const ORIGIN_NORMALS: Record<string, V3> = { xy: [0, 0, 1], yz: [1, 0, 0], xz: [0, 1, 0] };

/** Plane or axis of a picked face or plane, in world coordinates; null for other picks. */
export function geometryOf(item: PickItem): GeometryRef | null {
  if (item.kind === 'face') {
    if (item.plane) return { type: 'plane', point: item.plane.origin, normal: item.plane.normal };
    if (item.cylinder) return { type: 'axis', point: item.cylinder.origin, dir: item.cylinder.axis };
    return null;
  }
  if (item.kind === 'originPlane') {
    const normal = ORIGIN_NORMALS[item.id];
    return normal ? { type: 'plane', point: [0, 0, 0], normal } : null;
  }
  if (item.kind === 'workPlane') return { type: 'plane', point: item.plane.origin, normal: item.plane.normal };
  return null;
}

/** The constraint side for a pick: on a component in its own coordinates, else fixed. */
export function sideOf(document: DocumentService, item: PickItem) {
  const geometry = geometryOf(item);
  if (!geometry) return null;
  const feature = item.kind === 'face' ? document.getFeature(item.bodyId) : undefined;
  if (feature?.type !== COMPONENT || feature.suppressed) return sideFromWorld(null, geometry);
  const p = feature.params as ComponentParams;
  return sideFromWorld({ id: feature.id, placement: { position: p.position, rotation: p.rotation } }, geometry);
}

/**
 * Solves all constraints and moves the components accordingly (call inside a transaction).
 * Constraints on deleted or suppressed components are left out.
 */
export function solveAssembly(document: DocumentService): SolveResult {
  const features = document.listFeatures().filter((f) => !f.suppressed);
  const components = features
    .filter((f) => f.type === COMPONENT)
    .map((f) => {
      const p = f.params as ComponentParams;
      return { id: f.id, placement: { position: p.position, rotation: p.rotation }, grounded: p.grounded };
    });
  const known = new Set(components.map((c) => c.id));
  const constraints = features
    .filter((f) => f.type === CONSTRAINT)
    .map((f) => constraintParams.safeParse(f.params))
    .flatMap((r) => (r.success ? [r.data as ConstraintParams] : []))
    .filter((c) => [c.a.component, c.b.component].every((id) => id === null || known.has(id)));
  const result = solve(components, constraints);
  for (const c of components) {
    const next = result.placements.get(c.id)!;
    const same = next.position.every((v, i) => Math.abs(v - c.placement.position[i]!) < 1e-9) && next.rotation.every((v, i) => Math.abs(v - c.placement.rotation[i]!) < 1e-9);
    if (!same) {
      const feature = document.getFeature(c.id)!;
      document.updateFeature(c.id, { ...feature.params, position: next.position, rotation: next.rotation });
    }
  }
  return result;
}
