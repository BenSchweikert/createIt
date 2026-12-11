import { z } from 'zod';

const num = z.number().finite();

/** Coil: sketch profiles turned around a line of the same sketch while moving along it. */
export const coilParams = z.object({
  sketchId: z.string().min(1),
  profiles: z.array(z.tuple([num, num])).min(1),
  /** Id of the sketch line used as axis. */
  axis: z.string().min(1),
  /** Moves the coil the other way along the axis. */
  flip: z.boolean(),
  /** Which two of pitch, revolutions and height define the coil (Inventor "Typ"). */
  method: z.enum(['pitchRevolution', 'revolutionHeight', 'pitchHeight']),
  /** mm per turn. */
  pitch: num.positive(),
  revolutions: num.positive(),
  /** mm along the axis. */
  height: num.positive(),
  /** Right-handed = counterclockwise seen from the end it moves towards (normal screw thread). */
  rotation: z.enum(['right', 'left']),
  operation: z.enum(['join', 'cut', 'intersect', 'newBody']),
});

export type CoilParams = z.infer<typeof coilParams>;

/** Pitch and number of turns from the two values the method uses. */
export function coilSize(p: Pick<CoilParams, 'method' | 'pitch' | 'revolutions' | 'height'>): { pitch: number; turns: number } {
  if (p.method === 'pitchRevolution') return { pitch: p.pitch, turns: p.revolutions };
  if (p.method === 'revolutionHeight') return { pitch: p.height / p.revolutions, turns: p.revolutions };
  return { pitch: p.pitch, turns: p.height / p.pitch };
}
