import { z } from 'zod';

const num = z.number().finite();

/** Revolution of sketch profiles around a line of the same sketch. */
export const revolveParams = z.object({
  sketchId: z.string().min(1),
  profiles: z.array(z.tuple([num, num])).min(1),
  /** Id of the sketch line used as axis (often a construction/center line). */
  axis: z.string().min(1),
  extent: z.enum(['full', 'angle']),
  /** Degrees, used when extent is "angle". */
  angle: num.positive().max(360),
  direction: z.enum(['normal', 'reversed', 'symmetric']),
  operation: z.enum(['join', 'cut', 'intersect', 'newBody']),
});

export type RevolveParams = z.infer<typeof revolveParams>;
