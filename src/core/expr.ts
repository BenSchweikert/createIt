/**
 * Expressions as in Inventor's edit boxes and parameter table:
 * "20", "12,5 mm", "breite / 2", "2 * (b + 3 mm)", "sqrt(a^2 + b^2)", "30 deg".
 * Values carry whether they are a length (mm) or a plain number (degrees,
 * counts). A plain number added to a length counts in the default unit.
 */
import { MM_PER, type LengthUnit } from './units';

export interface Quantity {
  value: number;
  /** true: value in mm; false: unitless (or degrees). */
  length: boolean;
}

export interface ExprContext {
  lookup(name: string): Quantity | undefined;
  /** Unit of plain numbers where a length is needed. */
  defaultUnit: LengthUnit;
}

export class ExprError extends Error {}

const LENGTH_UNITS: Record<string, number> = { mm: 1, cm: 10, m: 1000, in: 25.4 };
const SCALAR_UNITS: Record<string, number> = { deg: 1, '°': 1, rad: 180 / Math.PI, ul: 1 };
const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sqrt: Math.sqrt,
  abs: Math.abs,
  sin: (d) => Math.sin((d * Math.PI) / 180),
  cos: (d) => Math.cos((d * Math.PI) / 180),
  tan: (d) => Math.tan((d * Math.PI) / 180),
  min: Math.min,
  max: Math.max,
  round: Math.round,
  floor: Math.floor,
  ceil: Math.ceil,
};

type Token = { kind: 'num'; value: number } | { kind: 'id'; name: string } | { kind: 'op'; op: string };

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i]!;
    if (/\s/.test(c)) {
      i++;
    } else if (/[0-9.,]/.test(c)) {
      const m = /^(\d+(?:[.,]\d*)?|[.,]\d+)(?:[eE][+-]?\d+)?/.exec(text.slice(i));
      if (!m) throw new ExprError(`Unexpected "${c}"`);
      tokens.push({ kind: 'num', value: Number(m[0].replace(',', '.')) });
      i += m[0].length;
    } else if (/[A-Za-z_À-ɏ°]/.test(c)) {
      const m = /^(°|[A-Za-z_À-ɏ][A-Za-z0-9_À-ɏ]*)/.exec(text.slice(i))!;
      tokens.push({ kind: 'id', name: m[0] });
      i += m[0].length;
    } else if ('+-*/^();'.includes(c)) {
      tokens.push({ kind: 'op', op: c === ';' ? ',' : c });
      i++;
    } else {
      throw new ExprError(`Unexpected "${c}"`);
    }
  }
  return tokens;
}

export function evaluate(text: string, ctx: ExprContext): Quantity {
  if (!text.trim()) throw new ExprError('Empty expression');
  // Commas are decimal separators in numbers; argument lists use ";" as in German Inventor.
  const tokens = tokenize(text);
  let pos = 0;
  const peek = () => tokens[pos];
  const isOp = (op: string) => {
    const t = peek();
    return t?.kind === 'op' && t.op === op;
  };
  const expect = (op: string) => {
    if (!isOp(op)) throw new ExprError(`"${op}" expected`);
    pos++;
  };
  const asLength = (q: Quantity): number => (q.length ? q.value : q.value * MM_PER[ctx.defaultUnit]);

  const add = (a: Quantity, b: Quantity, sign: 1 | -1): Quantity => {
    if (a.length || b.length) return { value: asLength(a) + sign * asLength(b), length: true };
    return { value: a.value + sign * b.value, length: false };
  };

  function expr(): Quantity {
    let left = term();
    while (isOp('+') || isOp('-')) {
      const sign = (peek() as { op: string }).op === '+' ? 1 : -1;
      pos++;
      left = add(left, term(), sign);
    }
    return left;
  }
  function term(): Quantity {
    let left = power();
    while (isOp('*') || isOp('/')) {
      const op = (peek() as { op: string }).op;
      pos++;
      const right = power();
      if (op === '*') left = { value: left.value * right.value, length: left.length || right.length };
      else {
        if (right.value === 0) throw new ExprError('Division by zero');
        if (right.length && !left.length) throw new ExprError('A number cannot be divided by a length');
        left = { value: left.value / right.value, length: left.length && !right.length };
      }
    }
    return left;
  }
  function power(): Quantity {
    const base = unary();
    if (!isOp('^')) return base;
    pos++;
    const exponent = power();
    if (exponent.length) throw new ExprError('An exponent must be a number');
    return { value: base.value ** exponent.value, length: base.length };
  }
  function unary(): Quantity {
    if (isOp('-')) {
      pos++;
      const q = unary();
      return { ...q, value: -q.value };
    }
    if (isOp('+')) {
      pos++;
      return unary();
    }
    return primary();
  }
  function primary(): Quantity {
    const t = peek();
    if (!t) throw new ExprError('Unexpected end');
    if (t.kind === 'num') {
      pos++;
      const unit = peek();
      if (unit?.kind === 'id' && unit.name in LENGTH_UNITS) {
        pos++;
        return { value: t.value * LENGTH_UNITS[unit.name]!, length: true };
      }
      if (unit?.kind === 'id' && unit.name in SCALAR_UNITS) {
        pos++;
        return { value: t.value * SCALAR_UNITS[unit.name]!, length: false };
      }
      return { value: t.value, length: false };
    }
    if (t.kind === 'id') {
      pos++;
      const fn = FUNCTIONS[t.name.toLowerCase()];
      if (fn && isOp('(')) {
        pos++;
        const args = [expr()];
        while (isOp(',')) {
          pos++;
          args.push(expr());
        }
        expect(')');
        const length = args.some((a) => a.length) && !['sin', 'cos', 'tan'].includes(t.name.toLowerCase());
        return { value: fn(...args.map((a) => a.value)), length };
      }
      if (t.name.toLowerCase() === 'pi') return { value: Math.PI, length: false };
      const value = ctx.lookup(t.name);
      if (!value) throw new ExprError(`Unknown parameter "${t.name}"`);
      return value;
    }
    if (t.op === '(') {
      pos++;
      const q = expr();
      expect(')');
      return q;
    }
    throw new ExprError(`Unexpected "${t.op}"`);
  }

  const result = expr();
  if (pos < tokens.length) throw new ExprError('Unexpected text at the end');
  if (!Number.isFinite(result.value)) throw new ExprError('The result is not a finite number');
  return result;
}

/** A length in mm (plain numbers count in the default unit). */
export function evaluateLength(text: string, ctx: ExprContext): number {
  const q = evaluate(text, ctx);
  return q.length ? q.value : q.value * MM_PER[ctx.defaultUnit];
}

/** Whether the text is more than a single number with an optional unit. */
export function isFormula(text: string): boolean {
  return !/^\s*[+-]?(\d+([.,]\d*)?|[.,]\d+)\s*(mm|cm|m|in|deg|°|rad|ul)?\s*$/i.test(text);
}

export type ParameterUnit = 'mm' | 'deg' | 'ul';

export interface Parameter {
  name: string;
  unit: ParameterUnit;
  expression: string;
  comment?: string;
}

export const PARAMETER_NAME = /^[A-Za-z_À-ɏ][A-Za-z0-9_À-ɏ]*$/;

/**
 * Evaluates a parameter table (parameters may use each other); reports cycles and errors per name.
 * `builtins` are fixed values provided by modules (e.g. the print clearance); their names are reserved.
 */
export function evaluateParameters(
  parameters: Parameter[],
  builtins: ReadonlyMap<string, Quantity> = new Map(),
): { values: Map<string, Quantity>; errors: Map<string, string> } {
  const byName = new Map(parameters.map((p) => [p.name, p]));
  const values = new Map<string, Quantity>(builtins);
  const errors = new Map<string, string>();
  const visiting = new Set<string>();
  const resolve = (name: string): Quantity | undefined => {
    if (values.has(name)) return values.get(name);
    const p = byName.get(name);
    if (!p || errors.has(name)) return undefined;
    if (visiting.has(name)) throw new ExprError(`Circular reference through "${name}"`);
    visiting.add(name);
    try {
      const ctx: ExprContext = { lookup: resolve, defaultUnit: 'mm' };
      const q = p.unit === 'mm' ? { value: evaluateLength(p.expression, ctx), length: true } : { value: evaluate(p.expression, ctx).value, length: false };
      values.set(name, q);
      return q;
    } finally {
      visiting.delete(name);
    }
  };
  for (const p of parameters) {
    try {
      if (!PARAMETER_NAME.test(p.name)) throw new ExprError('Invalid name');
      if (builtins.has(p.name)) throw new ExprError('Reserved name');
      if (parameters.filter((q) => q.name === p.name).length > 1) throw new ExprError('Duplicate name');
      resolve(p.name);
    } catch (error) {
      errors.set(p.name, (error as Error).message);
    }
  }
  return { values, errors };
}
