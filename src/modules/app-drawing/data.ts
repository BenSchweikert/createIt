/** Drawing settings and dimensions saved with the part (document data under the module id). */
import { z } from 'zod';
import type { ManualDimension, SheetFormat, ViewId } from './sheet';

export const DATA_KEY = 'app-drawing';

const point = z.tuple([z.number(), z.number()]);
const sign = z.union([z.literal(1), z.literal(-1)]);
const view = z.enum(['front', 'top', 'left']);

export const drawingData = z.object({
  format: z.enum(['A4', 'A3']).catch('A4'),
  scale: z.number().positive().nullable().catch(null),
  views: z.array(z.enum(['front', 'top', 'left', 'iso'])).catch(['front', 'top', 'left', 'iso']),
  hidden: z.boolean().catch(true),
  section: z.boolean().catch(false),
  centerLines: z.boolean().catch(true),
  dimensions: z.boolean().catch(true),
  holeDimensions: z.boolean().catch(true),
  manual: z
    .array(
      z.union([
        z.object({
          kind: z.literal('linear').optional(),
          view,
          a: point,
          b: point,
          orientation: z.enum(['horizontal', 'vertical', 'aligned']),
          side: sign,
          distance: z.number(),
        }),
        z.object({ kind: z.enum(['radius', 'diameter']), view, center: point, radius: z.number().positive(), angle: z.number(), distance: z.number() }),
        z.object({ kind: z.literal('angle'), view, lines: z.tuple([z.tuple([point, point]), z.tuple([point, point])]), signs: z.tuple([sign, sign]), radius: z.number() }),
      ]),
    )
    .catch([]),
  /** Section A–A: cutting plane moved from the middle of the part along X (mm). */
  sectionOffset: z.number().catch(0),
});

export interface DrawingData {
  format: SheetFormat;
  scale: number | null;
  views: ViewId[];
  hidden: boolean;
  section: boolean;
  centerLines: boolean;
  dimensions: boolean;
  holeDimensions: boolean;
  manual: ManualDimension[];
  sectionOffset: number;
}

/** Reads the stored drawing; missing or damaged values fall back to the defaults. */
export function readDrawing(raw: unknown): DrawingData {
  const parsed = drawingData.safeParse(raw && typeof raw === 'object' ? raw : {});
  return parsed.success ? (parsed.data as DrawingData) : (drawingData.parse({}) as DrawingData);
}
