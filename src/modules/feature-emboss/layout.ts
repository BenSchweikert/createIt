import type { Outline2D, OutlineSegment, P2 } from '@kernel/api';
import type { Font } from 'opentype.js';

export interface TextLayout {
  height: number;
  align: 'left' | 'center' | 'right';
  /** Degrees, counter-clockwise. */
  angle: number;
  anchor: P2;
}

/** Line distance as a multiple of the capital height. */
const LINE_SPACING = 1.6;

/** Height of a capital letter in font units (OS/2 table, or the "H" glyph as fallback). */
function capHeight(font: Font): number {
  const os2 = font.tables.os2 as { sCapHeight?: number } | undefined;
  if (os2?.sCapHeight) return os2.sCapHeight;
  const box = font.charToGlyph('H').getBoundingBox();
  return box.y2 - box.y1 || font.unitsPerEm * 0.7;
}

/**
 * Outlines of `text` in sketch coordinates, one group per glyph: capital height `height`, lines
 * aligned left, centred or right of the anchor, the block centred vertically on it, then turned
 * by `angle`.
 */
export function textGlyphs(font: Font, text: string, layout: TextLayout): Outline2D[][] {
  const fontSize = (layout.height * font.unitsPerEm) / capHeight(font);
  const lines = text.split(/\r?\n/);
  const gap = layout.height * LINE_SPACING;
  // Block from the top of the first line's capitals to the last baseline.
  const middle = (layout.height - (lines.length - 1) * gap) / 2;
  const cos = Math.cos((layout.angle * Math.PI) / 180);
  const sin = Math.sin((layout.angle * Math.PI) / 180);
  const glyphs: Outline2D[][] = [];
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    const width = font.getAdvanceWidth(line, fontSize);
    const x0 = layout.align === 'left' ? 0 : layout.align === 'center' ? -width / 2 : -width;
    const y0 = -i * gap - middle;
    // Font paths are y-down; sketch coordinates are y-up.
    const place = (x: number, y: number): P2 => {
      const px = x0 + x;
      const py = y0 - y;
      return [layout.anchor[0] + px * cos - py * sin, layout.anchor[1] + px * sin + py * cos];
    };
    for (const path of font.getPaths(line, 0, 0, fontSize)) {
      const outlines: Outline2D[] = [];
      let current: Outline2D | null = null;
      for (const c of path.commands) {
        if (c.type === 'M') {
          if (current) outlines.push(current);
          current = { start: place(c.x, c.y), segments: [] };
          continue;
        }
        if (c.type === 'Z') {
          if (current) outlines.push(current);
          current = null;
          continue;
        }
        if (!current) continue;
        let segment: OutlineSegment;
        if (c.type === 'L') segment = { kind: 'line', to: place(c.x, c.y) };
        else if (c.type === 'Q') segment = { kind: 'quad', c: place(c.x1, c.y1), to: place(c.x, c.y) };
        else segment = { kind: 'cubic', c1: place(c.x1, c.y1), c2: place(c.x2, c.y2), to: place(c.x, c.y) };
        current.segments.push(segment);
      }
      if (current) outlines.push(current);
      if (outlines.length > 0) glyphs.push(outlines);
    }
  });
  return glyphs;
}

/** All glyph outlines of `text` (see `textGlyphs`). */
export function textOutlines(font: Font, text: string, layout: TextLayout): Outline2D[] {
  return textGlyphs(font, text, layout).flat();
}
