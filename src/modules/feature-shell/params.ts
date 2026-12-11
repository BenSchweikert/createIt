import { z } from 'zod';

const num = z.number().finite();

/** Faces to remove are referenced by their centre point. */
export const shellParams = z.object({
  body: z.string().min(1),
  faces: z.array(z.tuple([num, num, num])),
  thickness: num.positive(),
});
export type ShellParams = z.infer<typeof shellParams>;
