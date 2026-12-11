import { z } from 'zod';
import { SKETCH_PLANES, type PlaneBasis } from './sketch';

const num = z.number().finite();
const vec3 = z.tuple([num, num, num]);

/** A plane a feature refers to: an origin plane, a work plane feature, or a planar face (stored). */
export const planeRefSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('origin'), id: z.enum(['xy', 'xz', 'yz']) }),
  z.object({ kind: z.literal('workPlane'), featureId: z.string().min(1) }),
  z.object({ kind: z.literal('face'), plane: z.object({ origin: vec3, xDir: vec3, yDir: vec3, normal: vec3 }) }),
]);

export type PlaneRef = z.infer<typeof planeRefSchema>;

export function resolvePlaneRef(ref: PlaneRef, workPlane: (featureId: string) => PlaneBasis | null): PlaneBasis {
  if (ref.kind === 'origin') return SKETCH_PLANES[ref.id];
  if (ref.kind === 'face') return ref.plane;
  const plane = workPlane(ref.featureId);
  if (!plane) throw new Error('The work plane this feature uses is missing');
  return plane;
}

/** Origin axes for patterns. */
export const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] } as const;
export type AxisId = keyof typeof AXES;
