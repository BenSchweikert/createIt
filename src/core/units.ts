/**
 * Units. Internally createIt always works in millimetres and radians; the user's
 * unit only affects display and input.
 */

export type LengthUnit = 'mm' | 'cm' | 'm' | 'in';
export type AngleUnit = 'deg' | 'rad';
export type MassUnit = 'g' | 'kg';

export const LENGTH_UNITS: readonly LengthUnit[] = ['mm', 'cm', 'm', 'in'];
export const ANGLE_UNITS: readonly AngleUnit[] = ['deg', 'rad'];
export const MASS_UNITS: readonly MassUnit[] = ['g', 'kg'];

/** Millimetres per unit. */
export const MM_PER: Record<LengthUnit, number> = { mm: 1, cm: 10, m: 1000, in: 25.4 };
const GRAMS_PER: Record<MassUnit, number> = { g: 1, kg: 1000 };

const LENGTH_ALIASES: Record<string, LengthUnit> = {
  mm: 'mm',
  cm: 'cm',
  m: 'm',
  in: 'in',
  inch: 'in',
  zoll: 'in',
  '"': 'in',
};
const ANGLE_ALIASES: Record<string, AngleUnit> = { deg: 'deg', '°': 'deg', grad: 'deg', rad: 'rad' };

const NUMBER = String.raw`[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)`;
const QUANTITY = new RegExp(String.raw`^\s*(${NUMBER})\s*([a-zA-Z°"]*)\s*$`);

function parseNumber(text: string): number {
  return Number(text.replace(',', '.'));
}

export function toUnit(mm: number, unit: LengthUnit): number {
  return mm / MM_PER[unit];
}

export function fromUnit(value: number, unit: LengthUnit): number {
  return value * MM_PER[unit];
}

/** Parses "12,5", "12.5 mm", "2 in", "1m" into millimetres; `null` if not a length. */
export function parseLength(text: string, defaultUnit: LengthUnit): number | null {
  const match = QUANTITY.exec(text);
  if (!match) return null;
  const unitText = match[2]!.toLowerCase();
  const unit = unitText === '' ? defaultUnit : LENGTH_ALIASES[unitText];
  if (!unit) return null;
  const value = parseNumber(match[1]!);
  return Number.isFinite(value) ? fromUnit(value, unit) : null;
}

/** Parses "45", "45°", "0.5 rad" into radians; `null` if not an angle. */
export function parseAngle(text: string, defaultUnit: AngleUnit): number | null {
  const match = QUANTITY.exec(text);
  if (!match) return null;
  const unitText = match[2]!.toLowerCase();
  const unit = unitText === '' ? defaultUnit : ANGLE_ALIASES[unitText];
  if (!unit) return null;
  const value = parseNumber(match[1]!);
  if (!Number.isFinite(value)) return null;
  return unit === 'deg' ? (value * Math.PI) / 180 : value;
}

function formatNumber(value: number, precision: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: precision,
    maximumFractionDigits: precision,
    useGrouping: false,
  }).format(Number(value.toFixed(precision)) || 0); // "|| 0" turns -0 into 0, so no "-0,00"
}

export function formatLength(mm: number, unit: LengthUnit, precision: number, locale: string): string {
  return `${formatNumber(toUnit(mm, unit), precision, locale)} ${unit}`;
}

export function formatAngle(rad: number, unit: AngleUnit, precision: number, locale: string): string {
  return unit === 'deg'
    ? `${formatNumber((rad * 180) / Math.PI, precision, locale)}°`
    : `${formatNumber(rad, precision, locale)} rad`;
}

/** Volume given in mm³, shown in the cube of the length unit, e.g. "8000,00 mm³". */
export function formatVolume(mm3: number, unit: LengthUnit, precision: number, locale: string): string {
  return `${formatNumber(mm3 / MM_PER[unit] ** 3, precision, locale)} ${unit}³`;
}

export function formatMass(grams: number, unit: MassUnit, precision: number, locale: string): string {
  return `${formatNumber(grams / GRAMS_PER[unit], precision, locale)} ${unit}`;
}
