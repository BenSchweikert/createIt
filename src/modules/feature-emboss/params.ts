import { z } from 'zod';

const num = z.number().finite();
const vec3 = z.tuple([num, num, num]);

/**
 * Emboss (Inventor: Prägen): text placed at sketch points, raised from or engraved into
 * the part. Without points the text sits on the sketch origin.
 */
export const embossParams = z.object({
  sketchId: z.string().min(1),
  /** Sketch points the text is centred on (one copy each); empty: the sketch origin. */
  points: z.array(z.string().min(1)),
  text: z.string().trim().min(1),
  font: z.enum(['regular', 'bold']),
  /** Height of the capital letters in mm. */
  height: num.positive(),
  align: z.enum(['left', 'center', 'right']),
  /** Rotation in the sketch plane, degrees counter-clockwise. */
  angle: num,
  mode: z.enum(['raised', 'engraved']),
  depth: num.positive(),
  /** Raised text goes along the sketch normal and engraving against it; flip swaps that. */
  flip: z.boolean(),
  /** Wrap onto this cylindrical face (Inventor: Auf Fläche wickeln); the sketch plane must be parallel to its axis. */
  wrap: z.object({ origin: vec3, axis: vec3, radius: num.positive() }).optional(),
});
export type EmbossParams = z.infer<typeof embossParams>;
