import { describe, expect, it } from 'vitest';
import { evaluateLength, evaluateParameters } from '@core/api';
import { buildActions, interiorPoint, planParameters } from './build';
import { planSchema, type Plan } from './plan';

const plan: Plan = {
  summary: 'Plate with a hole',
  parameters: [
    { name: 'breite', value: 40, unit: 'mm', comment: 'Plattenbreite' },
    { name: 'dicke', value: 5, unit: 'mm', comment: '' },
  ],
  steps: [
    {
      type: 'extrude',
      name: 'Platte',
      plane: { base: 'xy', offset: 0 },
      profile: { kind: 'rectangle', center: { x: 0, y: 0 }, width: 'breite', height: '30' },
      distance: 'dicke',
      direction: 'normal',
      operation: 'newBody',
    },
    {
      type: 'extrude',
      name: 'Bohrung',
      plane: { base: 'xy', offset: 5 },
      profile: { kind: 'circle', center: { x: 10, y: 0 }, diameter: 'breite / 8' },
      distance: '10',
      direction: 'reversed',
      operation: 'cut',
    },
    {
      type: 'revolve',
      name: 'Zapfen',
      plane: { base: 'xz', offset: 0 },
      profile: { kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: -12 }, { x: 0, y: -12 }] },
      axis: 'sketchY',
      angle: 360,
      operation: 'join',
    },
  ],
  assumptions: [],
};

const { values } = evaluateParameters(planParameters(plan));
const evaluate = (text: string) => evaluateLength(text, { defaultUnit: 'mm', lookup: (name) => values.get(name) });

describe('build plan → features', () => {
  it('accepts the example as a valid plan', () => {
    expect(planSchema.parse(plan)).toEqual(plan);
  });

  it('makes a dimensioned rectangle sketch and an extrusion with formulas', () => {
    const actions = buildActions(plan, evaluate);
    expect(actions.map((a) => a.kind)).toEqual(['sketch', 'feature', 'sketch', 'feature', 'sketch', 'feature']);
    const a0 = actions[0]!;
    const sketch = a0.kind === 'sketch' ? a0.data : null;
    expect(sketch!.plane).toBe('xy');
    expect(sketch!.entities).toHaveLength(4);
    expect(sketch!.dimensions).toEqual([
      expect.objectContaining({ kind: 'horizontal', value: 40, expr: 'breite' }),
      expect.objectContaining({ kind: 'vertical', value: 30 }),
    ]);
    expect(sketch!.dimensions[1]).not.toHaveProperty('expr');
    const extrude = actions[1]!.kind === 'feature' ? actions[1] : null;
    expect(extrude!.type).toBe('feature-extrude.extrude');
    expect(extrude!.params('s1')).toEqual(
      expect.objectContaining({ sketchId: 's1', profiles: [[0, 0]], distance: 5, direction: 'normal', operation: 'newBody' }),
    );
    expect(extrude!.expressions).toEqual({ distance: 'dicke' });
  });

  it('puts offset sketches on a parallel plane and dimensions circles by diameter', () => {
    const actions = buildActions(plan, evaluate);
    const a2 = actions[2]!;
    const sketch = a2.kind === 'sketch' ? a2.data : null;
    expect(sketch!.plane).toEqual({ origin: [0, 0, 5], xDir: [1, 0, 0], yDir: [0, 1, 0], normal: [0, 0, 1] });
    expect(sketch!.dimensions).toEqual([expect.objectContaining({ kind: 'diameter', value: 5, expr: 'breite / 8' })]);
  });

  it('revolves around a construction line on the chosen sketch axis', () => {
    const actions = buildActions(plan, evaluate);
    const a4 = actions[4]!;
    const sketch = a4.kind === 'sketch' ? a4.data : null;
    expect(sketch!.entities.find((e) => e.id === 'axis')).toEqual(expect.objectContaining({ kind: 'line', p1: 'o', construction: true }));
    const revolve = actions[5]!.kind === 'feature' ? actions[5] : null;
    expect(revolve!.params('s3')).toEqual(expect.objectContaining({ axis: 'axis', extent: 'full', profiles: [[2, -6]] }));
  });

  it('reports bad lengths with the step name', () => {
    const bad: Plan = { ...plan, steps: [{ ...plan.steps[0]!, distance: 'unbekannt * 2' } as Plan['steps'][number]] };
    expect(() => buildActions(bad, evaluate)).toThrow(/1\. Platte, distance/);
    const negative: Plan = { ...plan, steps: [{ ...plan.steps[0]!, distance: '-3' } as Plan['steps'][number]] };
    expect(() => buildActions(negative, evaluate)).toThrow(/not a positive length/);
  });
});

describe('interior point', () => {
  it('lies inside concave outlines', () => {
    // L shape: the centroid (around 3.3, 3.3) would be inside, but a U shape's is not.
    const u: [number, number][] = [[0, 0], [30, 0], [30, 20], [20, 20], [20, 5], [10, 5], [10, 20], [0, 20]];
    const [x, y] = interiorPoint(u);
    const inside = (x > 0 && x < 10 && y > 0 && y < 20) || (x > 20 && x < 30 && y > 0 && y < 20) || (x > 0 && x < 30 && y > 0 && y < 5);
    expect(inside).toBe(true);
  });
});
