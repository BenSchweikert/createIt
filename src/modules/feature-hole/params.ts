import { z } from 'zod';

const num = z.number().finite();

/** Holes at sketch points (Inventor: Bohrung › Platzierung "Von Skizze"). */
export const holeParams = z.object({
  sketchId: z.string().min(1),
  /** Ids of the sketch points used as hole centres. */
  points: z.array(z.string().min(1)).min(1),
  kind: z.enum(['simple', 'counterbore', 'countersink']),
  diameter: num.positive(),
  extent: z.enum(['distance', 'throughAll']),
  depth: num.positive(),
  counterboreDiameter: num.positive(),
  counterboreDepth: num.positive(),
  countersinkDiameter: num.positive(),
  countersinkAngle: num.positive().max(179),
  /** Fit: every diameter grows by twice the clearance, so a part of the nominal size slides in. */
  fit: z.boolean().default(false),
  /** Clearance per side in mm (kept as formula "clearance", the print setting). */
  clearance: num.min(0).max(2).default(0),
});
export type HoleParams = z.infer<typeof holeParams>;
