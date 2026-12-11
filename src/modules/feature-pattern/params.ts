import { z } from 'zod';

const num = z.number().finite();
const axis = z.enum(['x', 'y', 'z']);
const source = {
  /** Pattern features (their added/removed material) or the whole last body. */
  mode: z.enum(['features', 'body']),
  features: z.array(z.string().min(1)),
};

export const rectangularParams = z.object({
  ...source,
  axis1: axis,
  reverse1: z.boolean(),
  count1: z.number().int().min(1).max(500),
  spacing1: num,
  useDirection2: z.boolean(),
  axis2: axis,
  reverse2: z.boolean(),
  count2: z.number().int().min(1).max(500),
  spacing2: num,
});

export const circularParams = z.object({
  ...source,
  axis,
  count: z.number().int().min(2).max(500),
  /** Total angle in degrees over which the copies are spread (360 = full circle). */
  angle: num.positive().max(360),
});

export type RectangularParams = z.infer<typeof rectangularParams>;
export type CircularParams = z.infer<typeof circularParams>;
