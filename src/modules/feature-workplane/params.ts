import { z } from 'zod';
import { planeRefSchema } from '@kernel/api';

const num = z.number().finite();
const vec3 = z.tuple([num, num, num]);

/** Work plane parallel to a base plane at an offset along its normal (Inventor: Ebene › Versatz von Ebene). */
export const workPlaneParams = z.object({ base: planeRefSchema, offset: z.number().finite() });
export type WorkPlaneParams = z.infer<typeof workPlaneParams>;

/** Work plane tangent to a cylindrical face at an angle around its axis (see tangent.ts). */
export const tangentPlaneParams = z.object({
  /** The face as picked (fingerprint): body, axis, radius, shaft or bore. */
  bodyId: z.string().optional(),
  cylinder: z.object({ origin: vec3, axis: vec3, radius: num.positive(), convex: z.boolean() }),
  /** Degrees around the axis; 0 = up (+Z), or +X for vertical axes. */
  angle: num,
  /** Along the axis from the face centre, mm. */
  position: num,
  /** Away from the surface, mm. */
  offset: num,
});
export type TangentPlaneParams = z.infer<typeof tangentPlaneParams>;
