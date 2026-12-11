import { z } from 'zod';

const num = z.number().finite();

/** Loft through one closed profile per sketch, in the given order (Inventor: Erhebung). */
export const loftParams = z.object({
  sections: z.array(z.object({ sketchId: z.string().min(1), profile: z.tuple([num, num]) })).min(2),
  ruled: z.boolean(),
  operation: z.enum(['join', 'cut', 'intersect', 'newBody']),
});
export type LoftParams = z.infer<typeof loftParams>;
