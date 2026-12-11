import { z } from 'zod';

/** A body read from a STEP or STL file; the file is kept (compressed) in the part. */
export const importParams = z.object({
  fileName: z.string().min(1),
  format: z.enum(['step', 'stl']),
  /** Deflated file bytes as base64 (see codec.ts). */
  data: z.string().min(1),
  /** Unit of an STL file; STEP files are converted from their own unit. */
  unit: z.enum(['mm', 'cm', 'm', 'in']),
  operation: z.enum(['join', 'cut', 'intersect', 'newBody']),
});

export type ImportParams = z.infer<typeof importParams>;
