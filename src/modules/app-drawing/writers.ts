/** Sheet writers: SVG (preview and file), PDF 1.4 and DXF R12, all vector, units mm. */
import type { LineStyle, Sheet, SheetText } from './sheet';

const WIDTH: Record<LineStyle, number> = { visible: 0.5, hidden: 0.25, thin: 0.25, frame: 0.7, center: 0.25 };
const DASH: Partial<Record<LineStyle, number[]>> = { hidden: [3, 1.5], center: [6, 1, 1, 1] };
const STYLES: LineStyle[] = ['frame', 'visible', 'hidden', 'thin', 'center'];

const escapeXml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v: number) => (Math.round(v * 1000) / 1000).toString();

export function sheetToSvg(sheet: Sheet): string {
  const { width: w, height: h } = sheet;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">`,
    `<rect width="${w}" height="${h}" fill="#fff"/>`,
    svgContent(sheet, h),
    '</svg>',
  ].join('\n');
}

/** Lines, arrows and texts as SVG elements in a viewBox of height `h` (sheet y turned down). */
export function svgContent(sheet: Pick<Sheet, 'lines' | 'texts' | 'arrows'>, h: number, color = '#000'): string {
  const y = (v: number) => n(h - v);
  const parts: string[] = [];
  for (const style of STYLES) {
    const lines = sheet.lines.filter((l) => l.style === style);
    if (lines.length === 0) continue;
    const d = lines.map((l) => `M${n(l.a[0])} ${y(l.a[1])}L${n(l.b[0])} ${y(l.b[1])}`).join('');
    const dash = DASH[style] ? ` stroke-dasharray="${DASH[style]!.join(' ')}"` : '';
    parts.push(`<path class="${style}" d="${d}" fill="none" stroke="${color}" stroke-width="${WIDTH[style]}" stroke-linecap="round"${dash}/>`);
  }
  if (sheet.arrows.length > 0) {
    parts.push(`<path class="arrows" d="${sheet.arrows.map((t) => `M${t.map((p) => `${n(p[0])} ${y(p[1])}`).join('L')}Z`).join('')}" fill="${color}"/>`);
  }
  for (const t of sheet.texts) {
    const anchor = t.anchor === 'start' ? 'start' : t.anchor === 'middle' ? 'middle' : 'end';
    const rotate = t.angle ? ` transform="rotate(${-t.angle} ${n(t.at[0])} ${y(t.at[1])})"` : '';
    parts.push(
      `<text x="${n(t.at[0])}" y="${y(t.at[1])}" font-family="Liberation Sans, Arial, Helvetica, sans-serif" font-size="${n(t.size / 0.716)}" fill="${color}"${t.bold ? ' font-weight="bold"' : ''} text-anchor="${anchor}"${rotate}>${escapeXml(t.text)}</text>`,
    );
  }
  return parts.join('\n');
}

// ---- PDF -------------------------------------------------------------------

const PT = 72 / 25.4;
/** Helvetica capital height is 0.718 em; texts are given by capital height. */
const CAP = 0.718;

/** Helvetica advance widths (per 1000 em) for the characters drawings use; others 556. */
function helveticaWidth(ch: string): number {
  if (/[0-9]/.test(ch)) return 556;
  if (/[ ,.:;!|il]/.test(ch)) return 278;
  if (/[ijlft]/.test(ch)) return 278;
  if (/[mwMW]/.test(ch)) return 833;
  if (/[A-Z]/.test(ch)) return 667;
  if (ch === '×') return 584;
  return 556;
}

function textWidth(t: SheetText): number {
  return ([...t.text].reduce((s, c) => s + helveticaWidth(c), 0) / 1000) * (t.size / CAP);
}

/** PDF literal string in WinAnsi (Latin-1 for the characters used here). */
function pdfString(text: string): string {
  let out = '(';
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    if (ch === '(' || ch === ')' || ch === '\\') out += `\\${ch}`;
    else if (code >= 32 && code < 127) out += ch;
    else if (code >= 160 && code < 256) out += `\\${code.toString(8).padStart(3, '0')}`;
    else out += '?';
  }
  return `${out})`;
}

export function sheetToPdf(sheet: Sheet, title: string): Uint8Array {
  const ops: string[] = ['1 J 1 j'];
  const p = (v: number) => n(v * PT);
  for (const style of STYLES) {
    const lines = sheet.lines.filter((l) => l.style === style);
    if (lines.length === 0) continue;
    ops.push(`${p(WIDTH[style])} w`, DASH[style] ? `[${DASH[style]!.map(p).join(' ')}] 0 d` : '[] 0 d');
    for (const l of lines) ops.push(`${p(l.a[0])} ${p(l.a[1])} m ${p(l.b[0])} ${p(l.b[1])} l`);
    ops.push('S');
  }
  for (const t of sheet.arrows) ops.push(`${t.map((q, i) => `${p(q[0])} ${p(q[1])} ${i === 0 ? 'm' : 'l'}`).join(' ')} h f`);
  for (const t of sheet.texts) {
    const size = (t.size / CAP) * PT;
    const shift = t.anchor === 'start' ? 0 : t.anchor === 'middle' ? textWidth(t) / 2 : textWidth(t);
    const rad = (t.angle * Math.PI) / 180;
    const [c, s] = [Math.cos(rad), Math.sin(rad)];
    const x = t.at[0] - shift * c;
    const y = t.at[1] - shift * s;
    ops.push(`BT /F${t.bold ? 2 : 1} ${n(size)} Tf ${n(c)} ${n(s)} ${n(-s)} ${n(c)} ${p(x)} ${p(y)} Tm ${pdfString(t.text)} Tj ET`);
  }
  const content = ops.join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p(sheet.width)} ${p(sheet.height)}] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Title ${pdfString(title)} /Producer (createIt) >>`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${objects.length} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  // Everything above is ASCII, so string length = byte length.
  return new TextEncoder().encode(pdf);
}

// ---- DXF -------------------------------------------------------------------

const LAYERS: Record<LineStyle | 'text', { name: string; color: number; ltype: string }> = {
  visible: { name: 'SICHTBAR', color: 7, ltype: 'CONTINUOUS' },
  hidden: { name: 'VERDECKT', color: 8, ltype: 'HIDDEN' },
  thin: { name: 'MASSE', color: 3, ltype: 'CONTINUOUS' },
  frame: { name: 'RAHMEN', color: 7, ltype: 'CONTINUOUS' },
  center: { name: 'MITTELLINIE', color: 1, ltype: 'CENTER' },
  text: { name: 'TEXT', color: 7, ltype: 'CONTINUOUS' },
};

export function sheetToDxf(sheet: Sheet): string {
  const out: (string | number)[] = [];
  const g = (code: number, value: string | number) => out.push(code, typeof value === 'number' ? n(value) : value);
  g(0, 'SECTION'), g(2, 'HEADER'), g(9, '$ACADVER'), g(1, 'AC1009'), g(9, '$DWGCODEPAGE'), g(3, 'ANSI_1252'), g(9, '$INSUNITS'), g(70, 4);
  g(9, '$EXTMIN'), g(10, 0), g(20, 0), g(9, '$EXTMAX'), g(10, sheet.width), g(20, sheet.height), g(0, 'ENDSEC');
  g(0, 'SECTION'), g(2, 'TABLES');
  g(0, 'TABLE'), g(2, 'LTYPE'), g(70, 3);
  g(0, 'LTYPE'), g(2, 'CONTINUOUS'), g(70, 0), g(3, 'Solid line'), g(72, 65), g(73, 0), g(40, 0);
  g(0, 'LTYPE'), g(2, 'HIDDEN'), g(70, 0), g(3, '__ __ __'), g(72, 65), g(73, 2), g(40, 4.5), g(49, 3), g(49, -1.5);
  g(0, 'LTYPE'), g(2, 'CENTER'), g(70, 0), g(3, '____ . ____'), g(72, 65), g(73, 4), g(40, 9), g(49, 6), g(49, -1), g(49, 0), g(49, -2);
  g(0, 'ENDTAB');
  const layers = Object.values(LAYERS);
  g(0, 'TABLE'), g(2, 'LAYER'), g(70, layers.length);
  for (const l of layers) g(0, 'LAYER'), g(2, l.name), g(70, 0), g(62, l.color), g(6, l.ltype);
  g(0, 'ENDTAB'), g(0, 'ENDSEC');
  g(0, 'SECTION'), g(2, 'ENTITIES');
  for (const l of sheet.lines) {
    g(0, 'LINE'), g(8, LAYERS[l.style].name), g(10, l.a[0]), g(20, l.a[1]), g(30, 0), g(11, l.b[0]), g(21, l.b[1]), g(31, 0);
  }
  for (const t of sheet.arrows) {
    // SOLID takes four corners in "Z" order; a triangle repeats the last one.
    g(0, 'SOLID'), g(8, LAYERS.thin.name);
    [t[0], t[1], t[2], t[2]].forEach((q, i) => (g(10 + i, q[0]), g(20 + i, q[1]), g(30 + i, 0)));
  }
  for (const t of sheet.texts) {
    const align = t.anchor === 'start' ? 0 : t.anchor === 'middle' ? 1 : 2;
    // %%c is the diameter sign in DXF texts.
    g(0, 'TEXT'), g(8, LAYERS.text.name), g(10, t.at[0]), g(20, t.at[1]), g(30, 0), g(40, t.size), g(1, t.text.replace(/Ø/g, '%%c'));
    if (t.angle) g(50, t.angle);
    if (align) g(72, align), g(11, t.at[0]), g(21, t.at[1]), g(31, 0);
  }
  g(0, 'ENDSEC'), g(0, 'EOF');
  return out.join('\n') + '\n';
}
