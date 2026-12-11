import { z } from 'zod';

const num = z.number().finite();
const vec3 = z.tuple([num, num, num]);

/** Modelled ISO metric thread cut into a cylindrical face (a shaft or a bore). */
export const threadParams = z.object({
  bodyId: z.string().optional(),
  /** Fingerprint of the face; the worker finds the coaxial face of the same side with the nearest radius. */
  cylinder: z.object({ origin: vec3, axis: vec3, radius: num.positive(), convex: z.boolean() }),
  /** Start at the other end of the face. */
  flip: z.boolean(),
  fullLength: z.boolean(),
  /** mm, used without fullLength. */
  length: num.positive(),
  /** mm from the start end, used without fullLength. */
  offset: num.min(0),
  /** Nominal (major) diameter in mm. */
  nominal: num.positive(),
  pitch: num.positive(),
  rotation: z.enum(['right', 'left']),
  /** Play per flank for printing, mm. */
  clearance: num.min(0).max(1),
});

export type ThreadParams = z.infer<typeof threadParams>;
