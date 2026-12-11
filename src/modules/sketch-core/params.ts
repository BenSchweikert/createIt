import { z } from 'zod';

const id = z.string().min(1);
const num = z.number().finite();
const p2 = z.tuple([num, num]);
const construction = z.boolean().optional();

/** Schema of a sketch feature's parameters (the solved sketch, see SketchData). */
const vec3 = z.tuple([num, num, num]);

export const sketchParams = z.object({
  plane: z.union([z.enum(['xy', 'xz', 'yz']), z.object({ origin: vec3, xDir: vec3, yDir: vec3, normal: vec3 })]),
  planeRef: id.optional(),
  points: z.array(z.object({ id, x: num, y: num, fixed: z.boolean().optional() })),
  entities: z.array(
    z.discriminatedUnion('kind', [
      z.object({ id, kind: z.literal('line'), p1: id, p2: id, construction }),
      z.object({ id, kind: z.literal('circle'), center: id, radius: num.positive(), construction }),
      z.object({ id, kind: z.literal('arc'), center: id, start: id, end: id, radius: num.positive(), construction }),
    ]),
  ),
  constraints: z.array(
    z.discriminatedUnion('kind', [
      z.object({ id, kind: z.enum(['horizontal', 'vertical']), line: id }),
      z.object({ id, kind: z.enum(['parallel', 'perpendicular', 'equal', 'coincident']), a: id, b: id }),
      z.object({ id, kind: z.literal('pointOnCurve'), point: id, curve: id }),
      z.object({ id, kind: z.literal('fix'), point: id }),
      z.object({ id, kind: z.enum(['tangent', 'collinear', 'concentric']), a: id, b: id }),
      z.object({ id, kind: z.literal('symmetric'), a: id, b: id, line: id }),
    ]),
  ),
  dimensions: z.array(
    z.discriminatedUnion('kind', [
      z.object({ id, kind: z.enum(['distance', 'horizontal', 'vertical']), a: id, b: id, value: num, driven: z.boolean().optional(), offset: p2, expr: z.string().optional() }),
      z.object({ id, kind: z.enum(['diameter', 'radius']), curve: id, value: num, driven: z.boolean().optional(), offset: p2, expr: z.string().optional() }),
    ]),
  ),
});
