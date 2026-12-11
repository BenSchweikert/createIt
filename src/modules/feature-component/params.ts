import { z } from 'zod';

const vec3 = z.tuple([z.number(), z.number(), z.number()]);

/** A feature of the placed part, as in a project file (already migrated when placed). */
const partFeature = z
  .object({ id: z.string(), type: z.string(), version: z.number(), name: z.string(), params: z.record(z.string(), z.unknown()), suppressed: z.boolean().optional() })
  .passthrough();

/**
 * A placed part (Inventor: Komponente platzieren). The part's feature list is copied into the
 * assembly, so the file stays self-contained; the worker rebuilds it and places it as one body.
 */
export const componentParams = z.object({
  /** Name of the placed part (file name without extension). */
  part: z.string().min(1),
  features: z.array(partFeature).min(1),
  position: vec3,
  /** Degrees about X, Y, Z (in this order). */
  rotation: vec3,
  /** Fixed in place: constraints move the other component (Inventor: Fixiert). */
  grounded: z.boolean(),
});
export type ComponentParams = z.infer<typeof componentParams>;

/** Plane (normal outwards) or axis of a picked face, in the component's own coordinates. */
export const geometryRef = z.discriminatedUnion('type', [
  z.object({ type: z.literal('plane'), point: vec3, normal: vec3 }),
  z.object({ type: z.literal('axis'), point: vec3, dir: vec3 }),
]);
export type GeometryRef = z.infer<typeof geometryRef>;

export const constraintSide = z.object({
  /** Component feature id; null: geometry of the assembly itself (its own bodies, origin planes), fixed. */
  component: z.string().nullable(),
  geometry: geometryRef,
});
export type ConstraintSide = z.infer<typeof constraintSide>;

/**
 * Assembly constraint (Inventor: Abhängig machen): mate (planes face each other at `offset`, or
 * axes coincide), flush (planes point the same way at `offset`), angle between plane normals.
 */
export const constraintParams = z.object({
  kind: z.enum(['mate', 'flush', 'angle']),
  a: constraintSide,
  b: constraintSide,
  /** mm, for mate and flush of planes. */
  offset: z.number(),
  /** Degrees, for angle. */
  angle: z.number().min(0).max(180),
});
export type ConstraintParams = z.infer<typeof constraintParams>;
