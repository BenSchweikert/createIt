import { z } from 'zod';

/** Shared by the UI (validation) and the worker (building). Lengths in mm. */
const operation = z.enum(['join', 'cut', 'intersect', 'newBody']);
const length = z.number().finite().positive();
const coordinate = z.number().finite();

export const boxParams = z.object({
  length,
  width: length,
  height: length,
  x: coordinate,
  y: coordinate,
  z: coordinate,
  operation,
});

export const cylinderParams = z.object({
  diameter: length,
  height: length,
  x: coordinate,
  y: coordinate,
  z: coordinate,
  operation,
});

export type BoxParams = z.infer<typeof boxParams>;
export type CylinderParams = z.infer<typeof cylinderParams>;
