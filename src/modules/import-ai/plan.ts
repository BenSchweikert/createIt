import { z } from 'zod';

/**
 * The build plan Claude returns (structured output). It is deliberately small and
 * geometric: createIt turns it into real sketches with dimensions and features
 * (build.ts), so the result stays parametric and editable like a hand-made part.
 */

const length = z
  .string()
  .describe('Length in mm: a plain number like "40" or a formula with the user parameters like "breite / 2"');

const point = z.object({ x: z.number(), y: z.number() });

export const shapeSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('rectangle'),
    center: point.describe('Centre in sketch coordinates (mm)'),
    width: length.describe('Size along the sketch x axis'),
    height: length.describe('Size along the sketch y axis'),
  }),
  z.object({
    kind: z.literal('circle'),
    center: point.describe('Centre in sketch coordinates (mm)'),
    diameter: length,
  }),
  z.object({
    kind: z.literal('polygon'),
    points: z.array(point).describe('Closed outline, at least 3 corners in order, no self-intersections (mm)'),
  }),
]);

const sketchPlane = z.object({
  base: z.enum(['xy', 'xz', 'yz']),
  offset: z.number().describe('Distance of the sketch plane from the origin plane along its normal, in mm (usually 0)'),
});

const operation = z.enum(['join', 'cut', 'intersect', 'newBody']);

export const stepSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('extrude'),
    name: z.string().describe('Short name of the step in the language of the user'),
    plane: sketchPlane,
    profile: shapeSchema,
    distance: length,
    direction: z.enum(['normal', 'reversed', 'symmetric']),
    operation,
  }),
  z.object({
    type: z.literal('revolve'),
    name: z.string(),
    plane: sketchPlane,
    profile: shapeSchema.describe('Profile on one side of the axis'),
    axis: z.enum(['sketchX', 'sketchY']).describe('Sketch axis through the sketch origin to revolve around'),
    angle: z.number().describe('Degrees; 360 for a full revolution'),
    operation,
  }),
]);

export const planSchema = z.object({
  summary: z.string().describe('One or two sentences: what part this is'),
  parameters: z
    .array(
      z.object({
        name: z.string().describe('Identifier: letters, digits, underscore; no spaces'),
        value: z.number(),
        unit: z.enum(['mm', 'deg', 'ul']),
        comment: z.string(),
      }),
    )
    .describe('Main dimensions as user parameters, so the part can be changed later'),
  steps: z.array(stepSchema),
  assumptions: z.array(z.string()).describe('Dimensions or details that were guessed or simplified'),
});

export type Plan = z.infer<typeof planSchema>;
export type PlanStep = z.infer<typeof stepSchema>;
export type PlanShape = z.infer<typeof shapeSchema>;
