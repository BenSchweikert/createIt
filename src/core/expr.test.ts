import { describe, expect, it } from 'vitest';
import { evaluate, evaluateLength, evaluateParameters, isFormula, type ExprContext, type Quantity } from './expr';

const params = new Map<string, Quantity>([
  ['breite', { value: 40, length: true }],
  ['anzahl', { value: 4, length: false }],
]);
const ctx: ExprContext = { lookup: (n) => params.get(n), defaultUnit: 'mm' };

describe('expressions', () => {
  it('evaluates numbers, units and arithmetic', () => {
    expect(evaluateLength('12,5', ctx)).toBe(12.5);
    expect(evaluateLength('2 cm + 5', ctx)).toBe(25);
    expect(evaluateLength('(1 in) * 2', ctx)).toBeCloseTo(50.8);
    expect(evaluateLength('2^3', ctx)).toBe(8);
    expect(evaluateLength('-3 + 10', ctx)).toBe(7);
  });

  it('uses parameters and functions', () => {
    expect(evaluateLength('breite / 2', ctx)).toBe(20);
    expect(evaluateLength('breite / anzahl - 1', ctx)).toBe(9);
    expect(evaluateLength('sqrt(3^2 + 4^2)', ctx)).toBe(5);
    expect(evaluateLength('max(breite; 50)', ctx)).toBe(50);
    expect(evaluate('sin(30 deg)', ctx).value).toBeCloseTo(0.5);
    expect(evaluate('breite / breite', ctx)).toEqual({ value: 1, length: false });
  });

  it('counts plain numbers in the default unit', () => {
    expect(evaluateLength('3', { ...ctx, defaultUnit: 'cm' })).toBe(30);
    expect(evaluateLength('breite + 1', { ...ctx, defaultUnit: 'cm' })).toBe(50);
    expect(evaluateLength('breite * 2', { ...ctx, defaultUnit: 'cm' })).toBe(80);
  });

  it('reports errors', () => {
    expect(() => evaluate('höhe * 2', ctx)).toThrow('Unknown parameter "höhe"');
    expect(() => evaluate('1 / 0', ctx)).toThrow('Division by zero');
    expect(() => evaluate('(1 + 2', ctx)).toThrow('")" expected');
    expect(() => evaluate('2 $', ctx)).toThrow('Unexpected "$"');
    expect(() => evaluate('', ctx)).toThrow();
  });

  it('tells formulas from plain values', () => {
    expect(isFormula('12,5 mm')).toBe(false);
    expect(isFormula('-3')).toBe(false);
    expect(isFormula('breite/2')).toBe(true);
    expect(isFormula('2+3')).toBe(true);
  });
});

describe('parameter table', () => {
  it('evaluates parameters that use each other, in any order', () => {
    const { values, errors } = evaluateParameters([
      { name: 'wand', unit: 'mm', expression: 'breite / 20' },
      { name: 'breite', unit: 'mm', expression: '40' },
      { name: 'winkel', unit: 'deg', expression: '45' },
    ]);
    expect(errors.size).toBe(0);
    expect(values.get('wand')).toEqual({ value: 2, length: true });
    expect(values.get('winkel')).toEqual({ value: 45, length: false });
  });

  it('reports cycles, bad names and duplicates', () => {
    const { errors } = evaluateParameters([
      { name: 'a', unit: 'mm', expression: 'b + 1' },
      { name: 'b', unit: 'mm', expression: 'a + 1' },
      { name: '1x', unit: 'mm', expression: '1' },
      { name: 'c', unit: 'mm', expression: '1' },
      { name: 'c', unit: 'mm', expression: '2' },
    ]);
    expect(errors.get('a')).toMatch(/Circular/);
    expect(errors.get('1x')).toBe('Invalid name');
    expect(errors.get('c')).toBe('Duplicate name');
  });

  it('offers built-in values to formulas and reserves their names', () => {
    const builtins = new Map([['clearance', { value: 0.2, length: true }]]);
    const { values, errors } = evaluateParameters(
      [
        { name: 'bolzen', unit: 'mm', expression: '8 - 2 * clearance' },
        { name: 'clearance', unit: 'mm', expression: '1' },
      ],
      builtins,
    );
    expect(values.get('bolzen')!.value).toBeCloseTo(7.6, 9);
    expect(errors.get('clearance')).toBe('Reserved name');
    expect(values.get('clearance')).toEqual({ value: 0.2, length: true });
  });
});

