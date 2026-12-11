import { z } from 'zod';

const num = z.number().finite();

/** Sweep of profiles of one sketch along the lines and arcs of another (Inventor: Sweeping). */
export const sweepParams = z.object({
  sketchId: z.string().min(1),
  profiles: z.array(z.tuple([num, num])).min(1),
  pathSketchId: z.string().min(1),
  operation: z.enum(['join', 'cut', 'intersect', 'newBody']),
});
export type SweepParams = z.infer<typeof sweepParams>;
