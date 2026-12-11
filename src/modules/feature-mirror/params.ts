import { z } from 'zod';
import { planeRefSchema } from '@kernel/api';

export const mirrorParams = z.object({
  mode: z.enum(['features', 'body']),
  features: z.array(z.string().min(1)),
  plane: planeRefSchema,
});
export type MirrorParams = z.infer<typeof mirrorParams>;
