import { describe, expect, it } from 'vitest';
import type { ProjectionResult } from '@core/api';
import manifest from './index';
import { readDrawing } from './data';
import { layoutSheet, placeDimension, scaleLabel, type LayoutOptions, type ManualDimension } from './sheet';
import { sheetToDxf, sheetToPdf, sheetToSvg } from './writers';

/** Rectangle outline as projected segments. */
function rect(id: string, w: number, h: number): ProjectionResult['views'][number] {
  const s = [0, 0, w, 0, w, 0, w, h, w, h, 0, h, 0, h, 0, 0];
  return { id, visible: new Float32Array(s), hidden: new Float32Array([0, h / 2, w, h / 2]), min: [0, 0], max: [w, h], circles: [], axes: [] };
}
/** A 60 × 40 × 15 block: front X×Y, top X×Z, left Z×Y. */
const block: ProjectionResult = { views: [rect('front', 60, 40), rect('top', 60, 15), rect('left', 15, 40), rect('iso', 60, 50)] };

const options = (over: Partial<LayoutOptions> = {}): LayoutOptions => ({
  format: 'A4',
  scale: null,
  views: ['front', 'top', 'left', 'iso'],
  hidden: true,
  dimensions: true,
  holeDimensions: true,
  centerLines: true,
  formatLength: (mm) => String(Math.round(mm * 100) / 100).replace('.', ','),
  titleBlock: {
    title: 'Halter (groß)',
    material: 'PLA',
    date: '10.12.2026',
    labels: { title: 'Benennung', scale: 'Maßstab', material: 'Werkstoff', date: 'Datum', format: 'Format', createdWith: 'createIt' },
  },
  ...over,
});

describe('app-drawing', () => {
  it('contributes its command', () => {
    expect(manifest.contributes.commands?.map((c) => c.id)).toEqual(['app-drawing.open']);
  });

  it('picks the largest standard scale that fits', () => {
    expect(layoutSheet(block, options()).scale).toBe(1);
    const big: ProjectionResult = { views: [rect('front', 200, 150), rect('top', 200, 50), rect('left', 50, 150), rect('iso', 200, 150)] };
    expect(scaleLabel(layoutSheet(big, options()).scale)).toBe('1:5');
    expect(scaleLabel(layoutSheet(big, options({ format: 'A3' })).scale)).toBe('1:2');
    expect(layoutSheet(block, options({ scale: 2 })).scale).toBe(2);
  });

  it('keeps views in projection: top view below and side view beside the front view, aligned', () => {
    const sheet = layoutSheet(block, options({ scale: 1, dimensions: false, hidden: false, views: ['front', 'top', 'left'] }));
    const view = (lines: typeof sheet.lines) => {
      const xs = lines.flatMap((l) => [l.a[0], l.b[0]]);
      const ys = lines.flatMap((l) => [l.a[1], l.b[1]]);
      return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    };
    const visible = sheet.lines.filter((l) => l.style === 'visible');
    const [front, top, left] = [visible.slice(0, 4), visible.slice(4, 8), visible.slice(8, 12)].map(view);
    expect(top!.x0).toBeCloseTo(front!.x0, 6);
    expect(top!.y1).toBeLessThan(front!.y0);
    expect(left!.y0).toBeCloseTo(front!.y0, 6);
    expect(left!.x0).toBeGreaterThan(front!.x1);
    expect(front!.x1 - front!.x0).toBeCloseTo(60, 6);
  });

  it('dimensions the overall size and fills the title block', () => {
    const sheet = layoutSheet(block, options());
    const texts = sheet.texts.map((t) => t.text);
    expect(texts).toEqual(expect.arrayContaining(['60', '40', '15', '1:1', 'PLA', 'Halter (groß)', 'A4']));
    expect(sheet.arrows).toHaveLength(6);
    expect(sheet.lines.some((l) => l.style === 'hidden')).toBe(true);
    expect(layoutSheet(block, options({ hidden: false })).lines.some((l) => l.style === 'hidden')).toBe(false);
  });

  it('writes SVG, a PDF with a valid cross-reference table, and DXF', () => {
    const sheet = layoutSheet(block, options());
    const svg = sheetToSvg(sheet);
    expect(svg).toContain('viewBox="0 0 297 210"');
    expect(svg).toContain('Halter (groß)');
    expect(svg).toContain('stroke-dasharray');

    const pdf = new TextDecoder('latin1').decode(sheetToPdf(sheet, 'Halter (groß)'));
    expect(pdf.startsWith('%PDF-1.4')).toBe(true);
    const xref = Number(pdf.match(/startxref\n(\d+)/)![1]);
    expect(pdf.slice(xref, xref + 4)).toBe('xref');
    const offsets = [...pdf.slice(xref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
    offsets.forEach((o, i) => expect(pdf.slice(o, o + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
    expect(pdf).toContain('(Halter \\(gro\\337\\))');
    expect(pdf).toMatch(/MediaBox \[0 0 841\.89\d* 595\.27\d*\]/);

    const dxf = sheetToDxf(sheet);
    expect(dxf).toContain('VERDECKT');
    expect(dxf.match(/\nLINE\n/g)!.length).toBe(sheet.lines.length);
    expect(dxf.trim().endsWith('EOF')).toBe(true);
  });

  it('marks centres, dimensions equal holes once and skips half-round faces', () => {
    const front = {
      ...rect('front', 60, 40),
      circles: [
        { center: [10, 20] as [number, number], radius: 2.5, sweep: 360, full: true },
        { center: [50, 20] as [number, number], radius: 2.5, sweep: 360, full: true },
        { center: [30, 20] as [number, number], radius: 6, sweep: 360, full: true },
        { center: [0, 0] as [number, number], radius: 3, sweep: 270, full: false },
      ],
      axes: [],
    };
    const top = { ...rect('top', 60, 15), axes: [{ a: [10, 0] as [number, number], b: [10, 15] as [number, number] }] };
    const sheet = layoutSheet({ views: [front, top] }, options({ scale: 1, views: ['front', 'top'] }));
    const texts = sheet.texts.map((t) => t.text);
    expect(texts).toContain('2× Ø5');
    expect(texts).toContain('Ø12');
    expect(texts.some((t) => t.includes('Ø6'))).toBe(false);
    // Four circles get crosses (two lines each), the axis one line 2 mm longer at each end.
    const centre = sheet.lines.filter((l) => l.style === 'center');
    expect(centre).toHaveLength(9);
    const axis = centre.at(-1)!;
    expect(Math.abs(axis.b[1] - axis.a[1])).toBeCloseTo(19, 6);
    expect(layoutSheet({ views: [front, top] }, options({ scale: 1, views: ['front', 'top'], centerLines: false, holeDimensions: false })).lines.some((l) => l.style === 'center')).toBe(false);
  });

  it('hatches a section inside its boundary only and draws the cutting line in the front view', () => {
    // Section: a 15 × 40 rectangle with a 4 × 10 hole in the middle.
    const boundary = [0, 0, 15, 0, 15, 0, 15, 40, 15, 40, 0, 40, 0, 40, 0, 0, 5, 15, 9, 15, 9, 15, 9, 25, 9, 25, 5, 25, 5, 25, 5, 15];
    const left = { ...rect('left', 15, 40), hatch: new Float32Array(boundary), sectionOrigin: [0, 20, 7.5] as [number, number, number] };
    const sheet = layoutSheet({ views: [rect('front', 60, 40), left] }, options({ scale: 1, views: ['front', 'left'], sectionLabel: 'A' }));
    expect(sheet.texts.map((t) => t.text)).toEqual(expect.arrayContaining(['A–A', 'A']));
    expect(sheet.lines.some((l) => l.style === 'hidden')).toBe(true); // front view keeps its hidden edges
    const hatchLines = sheet.lines.filter((l) => l.style === 'thin' && Math.abs(Math.abs(l.b[1] - l.a[1]) - Math.abs(l.b[0] - l.a[0])) < 1e-6 && l.a[0] !== l.b[0]);
    expect(hatchLines.length).toBeGreaterThan(10);
    // The section view sits right of the front view; no hatch line passes through the hole's middle.
    const xs = sheet.lines.filter((l) => l.style === 'visible').flatMap((l) => [l.a[0], l.b[0]]);
    const hole = { x: Math.max(...xs) - 15 + 7, y: 0 };
    const leftLines = sheet.lines.filter((l) => l.style === 'visible' && l.a[0] > Math.max(...xs) - 15.5);
    hole.y = (Math.min(...leftLines.map((l) => l.a[1])) + Math.max(...leftLines.map((l) => l.a[1]))) / 2;
    for (const l of hatchLines) {
      const t = (hole.x - l.a[0]) / (l.b[0] - l.a[0]);
      if (t < 0 || t > 1) continue;
      expect(Math.abs(l.a[1] + t * (l.b[1] - l.a[1]) - hole.y)).toBeGreaterThan(1e-3);
    }
  });

  it('places manual dimensions from model points and drops them when a point left the model', () => {
    const dims: ManualDimension[] = [
      { view: 'front', a: [0, 0], b: [60, 40], orientation: 'horizontal', side: -1, distance: 8 },
      { view: 'front', a: [0, 0], b: [60, 40], orientation: 'vertical', side: 1, distance: 8 },
      { view: 'front', a: [0, 0], b: [60, 40], orientation: 'aligned', side: 1, distance: 5 },
      { view: 'front', a: [0, 0], b: [61, 40], orientation: 'horizontal', side: 1, distance: 8 },
      { view: 'left', a: [0, 0], b: [15, 0], orientation: 'horizontal', side: 1, distance: 8 },
    ];
    const sheet = layoutSheet(block, options({ scale: 1, dimensions: false, holeDimensions: false, manualDimensions: dims }));
    const texts = sheet.texts.map((t) => t.text);
    expect(texts.filter((t) => t === '60')).toHaveLength(1);
    expect(texts).toContain('40');
    expect(texts).toContain('72,11'); // √(60² + 40²)
    expect(texts).toContain('15');
    expect(sheet.manual.map((m) => m !== null)).toEqual([true, true, true, false, true]);
    // The horizontal one sits 8 mm below the view, text upright; the vertical one reads from the right.
    const front = sheet.views.find((v) => v.id === 'front')!;
    const sixty = sheet.texts.find((t) => t.text === '60')!;
    expect(sixty.at[1]).toBeCloseTo(front.min[1] - 8 + 1, 6);
    expect(sixty.angle).toBe(0);
    expect(sheet.texts.find((t) => t.text === '40')!.angle).toBe(90);
    // Picking: the text position is reported.
    expect(Math.hypot(sheet.manual[0]!.at[0] - sixty.at[0], sheet.manual[0]!.at[1] - sixty.at[1])).toBeLessThan(3);
    // Corners of the hidden line's ends count as snap points too, mid-points of straight edges not.
    expect(front.snaps).toEqual(expect.arrayContaining([[0, 0], [60, 40], [0, 20], [60, 20]]));
    expect(front.snaps).not.toContainEqual([30, 0]);
  });

  it('chooses the orientation from where the dimension is placed', () => {
    const a: [number, number] = [0, 0];
    const b: [number, number] = [30, 20];
    expect(placeDimension(a, b, [15, -10])).toEqual({ orientation: 'horizontal', side: -1, distance: 10 });
    expect(placeDimension(a, b, [15, 26])).toEqual({ orientation: 'horizontal', side: 1, distance: 6 });
    expect(placeDimension(a, b, [40, 10])).toMatchObject({ orientation: 'vertical', distance: 10 });
    expect(placeDimension(a, b, [40, 30]).orientation).toBe('aligned');
    // Points on one level are always measured horizontally.
    expect(placeDimension([0, 0], [30, 0], [-5, 3]).orientation).toBe('horizontal');
  });

  it('reads stored drawing data defensively', () => {
    expect(readDrawing(undefined)).toMatchObject({ format: 'A4', scale: null, manual: [] });
    expect(readDrawing({ format: 'A0', scale: 0.5, manual: 'x' })).toMatchObject({ format: 'A4', scale: 0.5, manual: [] });
  });
});

