import { z } from 'zod';

const num = z.number().finite();
const vec3 = z.tuple([num, num, num]);

/** Edges are referenced by their midpoint on the body they belong to. */
export const filletParams = z.object({ body: z.string().min(1), edges: z.array(vec3).min(1), radius: num.positive() });
export const chamferParams = z.object({ body: z.string().min(1), edges: z.array(vec3).min(1), distance: num.positive() });
export type FilletParams = z.infer<typeof filletParams>;
export type ChamferParams = z.infer<typeof chamferParams>;
