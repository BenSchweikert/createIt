import { z } from 'zod';

const num = z.number().finite();

/** Extrusion of sketch profiles; a profile is identified by a point inside it (sketch coordinates). */
export const extrudeParams = z.object({
  sketchId: z.string().min(1),
  profiles: z.array(z.tuple([num, num])).min(1),
  distance: num.positive(),
  /** "distance", "throughAll" or "toNext" (Inventor: Abstand / Durch alle / Bis Nächste). Optional for files from before it existed. */
  extent: z.enum(['distance', 'throughAll', 'toNext']).optional(),
  direction: z.enum(['normal', 'reversed', 'symmetric']),
  operation: z.enum(['join', 'cut', 'intersect', 'newBody']),
});

export type ExtrudeParams = z.infer<typeof extrudeParams>;
