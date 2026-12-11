/**
 * Drawing sheet model and layout (pure): sheet in mm, origin bottom left, y up – the same
 * coordinates PDF and DXF use. Views follow projection method 1 (ISO first angle, as in
 * German drawings): top view below the front view, view from the left to its right.
 */
import type { ProjectionResult, ProjectionView } from '@core/api';

export type P2 = [number, number];
export type LineStyle = 'visible' | 'hidden' | 'thin' | 'frame' | 'center';

export interface SheetLine {
  a: P2;
  b: P2;
  style: LineStyle;
}
export interface SheetText {
  at: P2;
  text: string;
  /** Character height in mm. */
  size: number;
  /** Degrees, counter-clockwise. */
  angle: number;
  anchor: 'start' | 'middle' | 'end';
  bold?: boolean;
}
export interface Sheet {
  width: number;
  height: number;
  lines: SheetLine[];
  texts: SheetText[];
  /** Filled triangles (dimension arrows). */
  arrows: [P2, P2, P2][];
}

export type DimensionOrientation = 'horizontal' | 'vertical' | 'aligned';
type DimensionView = Exclude<ViewId, 'iso'>;

/**
 * Dimension placed by the user between two points of a view. Points are in the view's model
 * coordinates (mm), so the dimension follows layout and scale; it is dropped from the sheet
 * when a point no longer lies on a corner of the view (the model changed).
 */
export interface LinearDimension {
  kind?: 'linear';
  view: DimensionView;
  a: P2;
  b: P2;
  orientation: DimensionOrientation;
  /** Which outer point the line is measured from (+1: the one further along the normal). */
  side: 1 | -1;
  /** Distance of the dimension line from that point on the sheet (mm). */
  distance: number;
}

/** Radius (arcs) or diameter (whole circles) with a leader from the circle in direction `angle`. */
export interface CircleDimension {
  kind: 'radius' | 'diameter';
  view: DimensionView;
  center: P2;
  radius: number;
  /** Direction of the leader from the centre, degrees counter-clockwise. */
  angle: number;
  /** Length of the leader outside the circle on the sheet (mm). */
  distance: number;
}

/** Angle between two straight edges (each given by its end points); `signs` pick the sector. */
export interface AngleDimension {
  kind: 'angle';
  view: DimensionView;
  lines: [[P2, P2], [P2, P2]];
  signs: [1 | -1, 1 | -1];
  /** Arc radius on the sheet (mm). */
  radius: number;
}

export type ManualDimension = LinearDimension | CircleDimension | AngleDimension;

/** Where a view sits on the sheet: sheet = centre + (model − middle) × scale. */
export interface PlacedView {
  id: ViewId;
  center: P2;
  middle: P2;
  /** Sheet rectangle. */
  min: P2;
  max: P2;
  /** Corners and circle centres one can dimension to (model coordinates). */
  snaps: P2[];
  /** Round edges seen end-on (model coordinates; sweep in degrees). */
  circles: { center: P2; radius: number; sweep: number }[];
  /** Straight edges between two corners (model coordinates). */
  edges: [P2, P2][];
}

export interface LaidOutSheet extends Sheet {
  scale: number;
  views: PlacedView[];
  /** Per manual dimension: where its text sits (for picking), or null when it no longer fits the model. */
  manual: ({ at: P2; radius: number } | null)[];
}
export type SheetFormat = 'A4' | 'A3';
export type ViewId = 'front' | 'top' | 'left' | 'iso';

export const SHEET_SIZES: Record<SheetFormat, P2> = { A4: [297, 210], A3: [420, 297] };

/** Views as seen in our coordinates (Y up, front view looking along −Z). */
export const VIEWS: Record<ViewId, ProjectionView> = {
  front: { id: 'front', direction: [0, 0, 1], xDir: [1, 0, 0] },
  top: { id: 'top', direction: [0, 1, 0], xDir: [1, 0, 0] },
  left: { id: 'left', direction: [-1, 0, 0], xDir: [0, 0, 1] },
  iso: { id: 'iso', direction: [1 / Math.sqrt(3), 1 / Math.sqrt(3), 1 / Math.sqrt(3)], xDir: [Math.SQRT1_2, 0, -Math.SQRT1_2] },
};

/** Standard scales (DIN ISO 5455), largest first. */
export const SCALES = [10, 5, 2, 1, 1 / 2, 1 / 5, 1 / 10, 1 / 20, 1 / 50, 1 / 100];

export function scaleLabel(scale: number): string {
  return scale >= 1 ? `${Math.round(scale)}:1` : `1:${Math.round(1 / scale)}`;
}

export interface TitleBlock {
  title: string;
  material: string;
  date: string;
  labels: { title: string; scale: string; material: string; date: string; format: string; createdWith: string };
}

export interface LayoutOptions {
  format: SheetFormat;
  /** null: the largest standard scale that fits. */
  scale: number | null;
  views: ViewId[];
  hidden: boolean;
  /** Overall size. */
  dimensions: boolean;
  /** Diameters of holes and shafts seen end-on ("4× Ø5"). */
  holeDimensions: boolean;
  /** Centre marks and centre lines of round faces. */
  centerLines: boolean;
  /** Label of the section view replacing the side view ("A"), when the projection has one. */
  sectionLabel?: string;
  manualDimensions?: ManualDimension[];
  /** Formats a model length for dimension texts. */
  formatLength: (mm: number) => string;
  /** Formats an angle in degrees (default: one decimal, "°"). */
  formatAngle?: (deg: number) => string;
  titleBlock: TitleBlock;
}

const MARGIN_LEFT = 20;
const MARGIN = 10;
const TITLE_HEIGHT = 28;
const TITLE_WIDTH = 180;
/** Room around each view for dimensions. */
const GAP = 16;
const TEXT = 3.5;

type Projected = ProjectionResult['views'][number];

const extent = (v: Projected | undefined): P2 => (v ? [v.max[0] - v.min[0], v.max[1] - v.min[1]] : [0, 0]);

/** Lays out views, dimensions, frame and title block on the sheet. */
export function layoutSheet(projection: ProjectionResult, options: LayoutOptions): LaidOutSheet {
  const [width, height] = SHEET_SIZES[options.format];
  const sheet: Sheet = { width, height, lines: [], texts: [], arrows: [] };
  const placed: PlacedView[] = [];
  const byId = new Map(projection.views.map((v) => [v.id as ViewId, v]));
  const view = (id: ViewId) => (options.views.includes(id) ? byId.get(id) : undefined);
  const [front, top, left, iso] = (['front', 'top', 'left', 'iso'] as const).map(view);

  // Drawing area: inside the frame, above the title block.
  const area = { x0: MARGIN_LEFT, y0: MARGIN + TITLE_HEIGHT, x1: width - MARGIN, y1: height - MARGIN };
  // Grid: column 1 front/top, column 2 left/iso; row 1 front/left, row 2 top/iso.
  const col1 = Math.max(extent(front)[0], extent(top)[0]);
  const col2 = Math.max(extent(left)[0], extent(iso)[0]);
  const row1 = Math.max(extent(front)[1], extent(left)[1]);
  const row2 = Math.max(extent(top)[1], extent(iso)[1]);
  const cols = [col1, col2].filter((c) => c > 0).length;
  const rows = [row1, row2].filter((r) => r > 0).length;
  const fits = (s: number) => (col1 + col2) * s + (cols + 1) * GAP <= area.x1 - area.x0 && (row1 + row2) * s + (rows + 1) * GAP <= area.y1 - area.y0;
  const scale = options.scale ?? SCALES.find(fits) ?? SCALES.at(-1)!;

  // Spread the free space evenly between and around the cells.
  const freeX = area.x1 - area.x0 - (col1 + col2) * scale;
  const freeY = area.y1 - area.y0 - (row1 + row2) * scale;
  const gapX = freeX / (cols + 1);
  const gapY = freeY / (rows + 1);
  const centerX = [area.x0 + gapX + (col1 * scale) / 2, area.x0 + gapX * (col1 > 0 ? 2 : 1) + col1 * scale + (col2 * scale) / 2];
  const centerY = [area.y1 - gapY - (row1 * scale) / 2, area.y1 - gapY * (row1 > 0 ? 2 : 1) - row1 * scale - (row2 * scale) / 2];

  /** Places a view centred in its cell; returns its sheet rectangle. */
  const place = (v: Projected | undefined, cx: number, cy: number) => {
    if (!v) return null;
    const mx = (v.min[0] + v.max[0]) / 2;
    const my = (v.min[1] + v.max[1]) / 2;
    const map = (x: number, y: number): P2 => [cx + (x - mx) * scale, cy + (y - my) * scale];
    placed.push({
      id: v.id as ViewId,
      center: [cx, cy],
      middle: [mx, my],
      min: map(v.min[0], v.min[1]),
      max: map(v.max[0], v.max[1]),
      snaps: v.id === 'iso' ? [] : snapPoints(v),
      circles: v.id === 'iso' ? [] : v.circles.map((c) => ({ center: c.center, radius: c.radius, sweep: c.sweep })),
      edges: [],
    });
    const pv = placed.at(-1)!;
    if (v.id !== 'iso') pv.edges = straightEdges(v, pv.snaps);
    const add = (list: Float32Array, style: LineStyle) => {
      for (let i = 0; i < list.length; i += 4) sheet.lines.push({ a: map(list[i]!, list[i + 1]!), b: map(list[i + 2]!, list[i + 3]!), style });
    };
    add(v.visible, 'visible');
    // A section shows what lies behind the cut; hidden edges would only clutter it.
    if (options.hidden && v.id !== 'iso' && !v.hatch) add(v.hidden, 'hidden');
    if (v.hatch) hatch(sheet, v.hatch, map);
    if (options.centerLines && v.id !== 'iso') {
      for (const c of v.circles) {
        // Fillets get no centre mark, holes and shafts (at least half round) do.
        if (c.sweep < 179) continue;
        const [x, y] = map(c.center[0], c.center[1]);
        const r = c.radius * scale + 2;
        sheet.lines.push({ a: [x - r, y], b: [x + r, y], style: 'center' }, { a: [x, y - r], b: [x, y + r], style: 'center' });
      }
      for (const axis of v.axes) {
        const a = map(axis.a[0], axis.a[1]);
        const b = map(axis.b[0], axis.b[1]);
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const d: P2 = [((b[0] - a[0]) / len) * 2, ((b[1] - a[1]) / len) * 2];
        sheet.lines.push({ a: [a[0] - d[0], a[1] - d[1]], b: [b[0] + d[0], b[1] + d[1]], style: 'center' });
      }
    }
    if (options.holeDimensions && v.id !== 'iso') holeDimensions(sheet, v, map, scale, options.formatLength);
    return { min: map(v.min[0], v.min[1]), max: map(v.max[0], v.max[1]), model: [v.max[0] - v.min[0], v.max[1] - v.min[1]] as P2, map };
  };
  const f = place(front, centerX[0]!, centerY[0]!);
  const t = place(top, centerX[0]!, centerY[1]!);
  const l = place(left, centerX[1]!, centerY[0]!);
  place(iso, centerX[1]!, centerY[1]!);

  // Section view: title over it and the cutting line in the front view.
  if (left?.hatch && left.sectionOrigin && l && f && options.sectionLabel) {
    const label = options.sectionLabel;
    sheet.texts.push({ at: [(l.min[0] + l.max[0]) / 2, l.max[1] + 4], text: `${label}–${label}`, size: 5, angle: 0, anchor: 'middle' });
    const o = left.sectionOrigin;
    const fv = VIEWS.front;
    const up = cross(fv.direction, fv.xDir);
    const dir = VIEWS.left.direction;
    // The plane's trace in the front view runs across its normal, projected into the view.
    const n2: P2 = [dot(dir, fv.xDir), dot(dir, up)];
    const t2: P2 = [-n2[1], n2[0]];
    const p = f.map(dot(o, fv.xDir), dot(o, up));
    // Just beyond the view (inside the overall dimensions, which sit 10 mm out).
    const reach = Math.abs(t2[0]) * ((f.max[0] - f.min[0]) / 2) + Math.abs(t2[1]) * ((f.max[1] - f.min[1]) / 2) + 5;
    const end = (k: number): P2 => [p[0] + t2[0] * reach * k, p[1] + t2[1] * reach * k];
    sheet.lines.push({ a: end(-1), b: end(1), style: 'center' });
    for (const k of [-1, 1]) {
      const e = end(k);
      const inner: P2 = [e[0] - t2[0] * 5 * k, e[1] - t2[1] * 5 * k];
      sheet.lines.push({ a: e, b: inner, style: 'frame' });
      // Arrows show the viewing direction: away from the viewer of the section.
      const view: P2 = [-n2[0], -n2[1]];
      const tip: P2 = [e[0] + view[0] * 6, e[1] + view[1] * 6];
      sheet.lines.push({ a: e, b: tip, style: 'thin' });
      arrow(sheet, tip, view);
      sheet.texts.push({ at: [tip[0] + view[0] * 3.5, tip[1] + view[1] * 3.5 - 2.5], text: label, size: 5, angle: 0, anchor: 'middle' });
    }
  }

  if (options.dimensions) {
    // Overall size: width and height at the front view, depth at the top view (or the side view).
    if (f) {
      horizontal(sheet, f.min[0], f.max[0], f.max[1], f.max[1] + 10, options.formatLength(f.model[0]));
      vertical(sheet, f.min[1], f.max[1], f.min[0], f.min[0] - 10, options.formatLength(f.model[1]));
    }
    if (t) vertical(sheet, t.min[1], t.max[1], t.min[0], t.min[0] - 10, options.formatLength(t.model[1]));
    else if (l) horizontal(sheet, l.min[0], l.max[0], l.max[1], l.max[1] + 10, options.formatLength(l.model[0]));
  }

  const format = { length: options.formatLength, angle: options.formatAngle ?? ((deg: number) => `${Math.round(deg * 10) / 10}°`) };
  const manual = (options.manualDimensions ?? []).map((d) => {
    const pv = placed.find((p) => p.id === d.view);
    return pv ? drawManual(sheet, pv, scale, d, format) : null;
  });

  frameAndTitle(sheet, options, scale);
  return { ...sheet, scale, views: placed, manual };
}

export const toSheet = (v: PlacedView, scale: number, p: P2): P2 => [v.center[0] + (p[0] - v.middle[0]) * scale, v.center[1] + (p[1] - v.middle[1]) * scale];
export const toModel = (v: PlacedView, scale: number, p: P2): P2 => [v.middle[0] + (p[0] - v.center[0]) / scale, v.middle[1] + (p[1] - v.center[1]) / scale];

export interface DimensionFormat {
  length: (mm: number) => string;
  angle: (deg: number) => string;
}

/**
 * Draws a user dimension on its view; returns where its text sits, or null (drawing nothing)
 * when it no longer fits the model.
 */
export function drawManual(sheet: Sheet, pv: PlacedView, scale: number, d: ManualDimension, format: DimensionFormat): { at: P2; radius: number } | null {
  const at = (p: P2) => toSheet(pv, scale, p);
  if (d.kind === 'radius' || d.kind === 'diameter') {
    if (!pv.circles.some((c) => near(c.center, d.center) && Math.abs(c.radius - d.radius) < 0.01)) return null;
    const text = d.kind === 'radius' ? `R${format.length(d.radius)}` : `Ø${format.length(d.radius * 2)}`;
    return circleDimension(sheet, at(d.center), d.radius * scale, d, text);
  }
  if (d.kind === 'angle') {
    if (!d.lines.flat().every((p) => onCorner(pv, p))) return null;
    const value = angleOf(d);
    if (value === null) return null;
    return angleDimension(sheet, [d.lines[0].map(at) as [P2, P2], d.lines[1].map(at) as [P2, P2]], d, format.angle(value));
  }
  const l = d as LinearDimension;
  if (!onCorner(pv, l.a) || !onCorner(pv, l.b)) return null;
  return linearDimension(sheet, at(l.a), at(l.b), l, format.length(measure(l)));
}

const near = (p: P2, q: P2) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.01;
const onCorner = (v: PlacedView, p: P2) => v.snaps.some((q) => near(p, q));

/** Straight segments whose both ends are corners: the straight edges of the view. */
function straightEdges(v: Projected, snaps: P2[]): [P2, P2][] {
  const edges: [P2, P2][] = [];
  const corner = (p: P2) => snaps.some((q) => near(p, q));
  for (const list of [v.visible, v.hidden]) {
    for (let i = 0; i < list.length; i += 4) {
      const a: P2 = [list[i]!, list[i + 1]!];
      const b: P2 = [list[i + 2]!, list[i + 3]!];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-3 && corner(a) && corner(b)) edges.push([a, b]);
    }
  }
  return edges;
}

const unit = (a: P2, b: P2): P2 => {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
};

/** Intersection of two lines (null when parallel). */
export function intersect(l1: [P2, P2], l2: [P2, P2]): P2 | null {
  const d1 = unit(l1[0], l1[1]);
  const d2 = unit(l2[0], l2[1]);
  const den = d1[0] * d2[1] - d1[1] * d2[0];
  if (Math.abs(den) < 1e-6) return null;
  const t = ((l2[0][0] - l1[0][0]) * d2[1] - (l2[0][1] - l1[0][1]) * d2[0]) / den;
  return [l1[0][0] + d1[0] * t, l1[0][1] + d1[1] * t];
}

/** Angle in degrees between the chosen rays of an angle dimension (null for parallel lines). */
export function angleOf(d: Pick<AngleDimension, 'lines' | 'signs'>): number | null {
  if (!intersect(d.lines[0], d.lines[1])) return null;
  const r1 = unit(d.lines[0][0], d.lines[0][1]).map((v) => v * d.signs[0]);
  const r2 = unit(d.lines[1][0], d.lines[1][1]).map((v) => v * d.signs[1]);
  return (Math.acos(Math.max(-1, Math.min(1, r1[0]! * r2[0]! + r1[1]! * r2[1]!))) * 180) / Math.PI;
}

/** Sector (ray signs) and arc radius of an angle dimension whose arc goes through `cursor`. */
export function placeAngle(lines: [[P2, P2], [P2, P2]], cursor: P2): Pick<AngleDimension, 'signs' | 'radius'> | null {
  const v = intersect(lines[0], lines[1]);
  if (!v) return null;
  const d1 = unit(lines[0][0], lines[0][1]);
  const d2 = unit(lines[1][0], lines[1][1]);
  const c = unit(v, cursor);
  // The cursor lies in the sector between s1·d1 and s2·d2: its direction is a positive mix of both.
  const den = d1[0] * d2[1] - d1[1] * d2[0];
  const k1 = (c[0] * d2[1] - c[1] * d2[0]) / den;
  const k2 = (d1[0] * c[1] - d1[1] * c[0]) / den;
  return { signs: [k1 >= 0 ? 1 : -1, k2 >= 0 ? 1 : -1], radius: Math.max(4, Math.hypot(cursor[0] - v[0], cursor[1] - v[1])) };
}

/** Leader direction and length of a radius/diameter dimension placed at `cursor`. */
export function placeCircle(center: P2, radius: number, cursor: P2): Pick<CircleDimension, 'angle' | 'distance'> {
  const angle = (Math.atan2(cursor[1] - center[1], cursor[0] - center[0]) * 180) / Math.PI;
  return { angle: Math.round(angle * 1000) / 1000, distance: Math.max(3, Math.hypot(cursor[0] - center[0], cursor[1] - center[1]) - radius) };
}

/** Radius or diameter with a leader and a shoulder under the text; returns where the text sits. */
export function circleDimension(
  sheet: Sheet,
  c: P2,
  r: number,
  d: Pick<CircleDimension, 'kind' | 'angle' | 'distance'>,
  text: string,
): { at: P2; radius: number } {
  const u: P2 = [Math.cos((d.angle * Math.PI) / 180), Math.sin((d.angle * Math.PI) / 180)];
  const tip: P2 = [c[0] + u[0] * r, c[1] + u[1] * r];
  const knee: P2 = [c[0] + u[0] * (r + d.distance), c[1] + u[1] * (r + d.distance)];
  const width = text.length * TEXT * 0.62;
  const dir = u[0] >= 0 ? 1 : -1;
  const end: P2 = [knee[0] + dir * width, knee[1]];
  if (d.kind === 'radius') {
    // From the centre out to the arc, arrow touching it from inside.
    sheet.lines.push({ a: c, b: knee, style: 'thin' });
    arrow(sheet, tip, u);
  } else {
    sheet.lines.push({ a: tip, b: knee, style: 'thin' });
    arrow(sheet, tip, [-u[0], -u[1]]);
  }
  sheet.lines.push({ a: knee, b: end, style: 'thin' });
  const at: P2 = [(knee[0] + end[0]) / 2, knee[1] + 1];
  sheet.texts.push({ at, text, size: TEXT, angle: 0, anchor: 'middle' });
  return { at: [at[0], at[1] + TEXT / 2], radius: Math.max(3, width / 2) };
}

/** Angle dimension: arc between the two rays with arrows, extension lines where the arc lies beyond the edges. */
export function angleDimension(
  sheet: Sheet,
  lines: [[P2, P2], [P2, P2]],
  d: Pick<AngleDimension, 'signs' | 'radius'>,
  text: string,
): { at: P2; radius: number } {
  const v = intersect(lines[0], lines[1])!;
  const rays = lines.map((l, i) => unit(l[0], l[1]).map((x) => x * d.signs[i]!) as P2);
  const a1 = Math.atan2(rays[0]![1], rays[0]![0]);
  let sweep = Math.atan2(rays[1]![1], rays[1]![0]) - a1;
  while (sweep > Math.PI) sweep -= 2 * Math.PI;
  while (sweep < -Math.PI) sweep += 2 * Math.PI;
  const r = d.radius;
  const point = (t: number): P2 => [v[0] + Math.cos(a1 + sweep * t) * r, v[1] + Math.sin(a1 + sweep * t) * r];
  const steps = Math.max(8, Math.ceil((Math.abs(sweep) * r) / 1.5));
  for (let i = 0; i < steps; i++) sheet.lines.push({ a: point(i / steps), b: point((i + 1) / steps), style: 'thin' });
  // Arrows tangent to the arc, pointing at the rays.
  const s = Math.sign(sweep) || 1;
  arrow(sheet, point(0), [Math.sin(a1) * s, -Math.cos(a1) * s]);
  const a2 = a1 + sweep;
  arrow(sheet, point(1), [-Math.sin(a2) * s, Math.cos(a2) * s]);
  lines.forEach((l, i) => {
    const ray = rays[i]!;
    const reach = Math.max(...l.map((p) => (p[0] - v[0]) * ray[0] + (p[1] - v[1]) * ray[1]));
    if (r > reach + 1) {
      const from = Math.max(reach, 0) + 1;
      sheet.lines.push({ a: [v[0] + ray[0] * from, v[1] + ray[1] * from], b: [v[0] + ray[0] * (r + 2), v[1] + ray[1] * (r + 2)], style: 'thin' });
    }
  });
  const mid = a1 + sweep / 2;
  const at: P2 = [v[0] + Math.cos(mid) * (r + 3), v[1] + Math.sin(mid) * (r + 3) - TEXT / 2];
  sheet.texts.push({ at, text, size: TEXT, angle: 0, anchor: 'middle' });
  return { at: [at[0], at[1] + TEXT / 2], radius: Math.max(3, (text.length * TEXT * 0.62) / 2) };
}

/** Measured model length of a manual dimension. */
export function measure(d: Pick<LinearDimension, 'a' | 'b' | 'orientation'>): number {
  const dx = Math.abs(d.b[0] - d.a[0]);
  const dy = Math.abs(d.b[1] - d.a[1]);
  return d.orientation === 'horizontal' ? dx : d.orientation === 'vertical' ? dy : Math.hypot(dx, dy);
}

/** Unit vector along what is measured and the normal on which the dimension line is offset. */
function frame(a: P2, b: P2, orientation: DimensionOrientation): { u: P2; n: P2 } {
  let u: P2 = orientation === 'horizontal' ? [1, 0] : orientation === 'vertical' ? [0, 1] : [b[0] - a[0], b[1] - a[1]];
  const len = Math.hypot(u[0], u[1]) || 1;
  u = [u[0] / len, u[1] / len];
  // Read from below or from the right, as on drawings.
  if (u[0] < -1e-9 || (Math.abs(u[0]) <= 1e-9 && u[1] < 0)) u = [-u[0], -u[1]];
  return { u, n: [-u[1], u[0]] };
}

/**
 * Orientation and offset of a dimension between sheet points a and b whose line goes through
 * `cursor`, as Inventor's general dimension: above or below the points horizontal, beside them
 * vertical, elsewhere aligned.
 */
export function placeDimension(a: P2, b: P2, cursor: P2): Pick<LinearDimension, 'orientation' | 'side' | 'distance'> {
  const insideX = cursor[0] > Math.min(a[0], b[0]) && cursor[0] < Math.max(a[0], b[0]);
  const insideY = cursor[1] > Math.min(a[1], b[1]) && cursor[1] < Math.max(a[1], b[1]);
  const flat = Math.abs(a[1] - b[1]) < 1e-6;
  const upright = Math.abs(a[0] - b[0]) < 1e-6;
  let orientation: DimensionOrientation;
  if (flat) orientation = 'horizontal';
  else if (upright) orientation = 'vertical';
  else if (insideX && !insideY) orientation = 'horizontal';
  else if (insideY && !insideX) orientation = 'vertical';
  else orientation = 'aligned';
  const { n } = frame(a, b, orientation);
  const da = a[0] * n[0] + a[1] * n[1];
  const db = b[0] * n[0] + b[1] * n[1];
  const dc = cursor[0] * n[0] + cursor[1] * n[1];
  const side = dc >= (da + db) / 2 ? 1 : -1;
  const extreme = side > 0 ? Math.max(da, db) : Math.min(da, db);
  return { orientation, side, distance: (dc - extreme) * side };
}

/** Draws a linear dimension between sheet points; returns where its text sits. */
export function linearDimension(
  sheet: Sheet,
  a: P2,
  b: P2,
  d: Pick<LinearDimension, 'orientation' | 'side' | 'distance'>,
  text: string,
): { at: P2; radius: number } {
  const { u, n } = frame(a, b, d.orientation);
  const da = a[0] * n[0] + a[1] * n[1];
  const db = b[0] * n[0] + b[1] * n[1];
  const line = (d.side > 0 ? Math.max(da, db) : Math.min(da, db)) + d.side * d.distance;
  const foot = (p: P2, dp: number): P2 => [p[0] + n[0] * (line - dp), p[1] + n[1] * (line - dp)];
  const fa = foot(a, da);
  const fb = foot(b, db);
  for (const [p, f, dp] of [[a, fa, da], [b, fb, db]] as const) {
    const s = Math.sign(line - dp) || 1;
    if (Math.abs(line - dp) > 1) {
      sheet.lines.push({ a: [p[0] + n[0] * s, p[1] + n[1] * s], b: [f[0] + n[0] * 2 * s, f[1] + n[1] * 2 * s], style: 'thin' });
    }
  }
  sheet.lines.push({ a: fa, b: fb, style: 'thin' });
  const ta = (fa[0] - fb[0]) * u[0] + (fa[1] - fb[1]) * u[1] < 0 ? -1 : 1;
  arrow(sheet, fa, [u[0] * ta, u[1] * ta]);
  arrow(sheet, fb, [-u[0] * ta, -u[1] * ta]);
  const angle = (Math.atan2(u[1], u[0]) * 180) / Math.PI;
  const at: P2 = [(fa[0] + fb[0]) / 2 + n[0], (fa[1] + fb[1]) / 2 + n[1]];
  sheet.texts.push({ at, text, size: TEXT, angle: Math.round(angle * 1000) / 1000, anchor: 'middle' });
  const centre: P2 = [at[0] + n[0] * TEXT * 0.5, at[1] + n[1] * TEXT * 0.5];
  return { at: centre, radius: Math.max(3, (text.length * TEXT * 0.62) / 2) };
}

/**
 * Points worth dimensioning in a view: ends of edges where the outline turns (not the points of
 * discretised curves) and circle centres.
 */
function snapPoints(v: Projected): P2[] {
  const ends = new Map<string, { p: P2; dirs: P2[] }>();
  const key = (x: number, y: number) => `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
  for (const list of [v.visible, v.hidden]) {
    for (let i = 0; i < list.length; i += 4) {
      const a: P2 = [list[i]!, list[i + 1]!];
      const b: P2 = [list[i + 2]!, list[i + 3]!];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-6) continue;
      const d: P2 = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
      for (const [p, dir] of [[a, d], [b, [-d[0], -d[1]] as P2]] as const) {
        const k = key(p[0], p[1]);
        const entry = ends.get(k) ?? { p, dirs: [] };
        entry.dirs.push(dir);
        ends.set(k, entry);
      }
    }
  }
  const snaps: P2[] = [];
  for (const { p, dirs } of ends.values()) {
    // A point inside a smooth curve: all directions lie on one line, both ways (overlapping
    // visible and hidden curves, e.g. a hole's front and back rim, give it four).
    const cos = Math.cos((15 * Math.PI) / 180);
    const d0 = dirs[0]!;
    const along = dirs.map((d) => d[0] * d0[0] + d[1] * d0[1]);
    const smooth = dirs.length >= 2 && along.every((c) => Math.abs(c) > cos) && along.some((c) => c < -cos);
    if (!smooth) snaps.push(p);
  }
  for (const c of v.circles) snaps.push(c.center);
  return snaps;
}

const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const cross = (a: readonly number[], b: readonly number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];

/** 45° hatching of the cut faces, clipped by their boundary with the even-odd rule. */
function hatch(sheet: Sheet, boundary: Float32Array, map: (x: number, y: number) => P2) {
  const segments: [P2, P2][] = [];
  for (let i = 0; i < boundary.length; i += 4) segments.push([map(boundary[i]!, boundary[i + 1]!), map(boundary[i + 2]!, boundary[i + 3]!)]);
  if (segments.length === 0) return;
  // Rotate by −45° so hatch lines become horizontal: u = (x + y)/√2, v = (y − x)/√2.
  const rot = (p: P2): P2 => [(p[0] + p[1]) * Math.SQRT1_2, (p[1] - p[0]) * Math.SQRT1_2];
  const back = (u: number, v: number): P2 => [(u - v) * Math.SQRT1_2, (u + v) * Math.SQRT1_2];
  const segs = segments.map(([a, b]) => [rot(a), rot(b)] as [P2, P2]);
  const vs = segs.flatMap(([a, b]) => [a[1], b[1]]);
  const spacing = 2.5;
  for (let v = Math.ceil(Math.min(...vs) / spacing) * spacing; v < Math.max(...vs); v += spacing) {
    const us: number[] = [];
    for (const [a, b] of segs) {
      // Half-open rule so a line through a vertex is counted once.
      if ((a[1] <= v && b[1] > v) || (b[1] <= v && a[1] > v)) us.push(a[0] + ((v - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    us.sort((x, y) => x - y);
    for (let i = 0; i + 1 < us.length; i += 2) sheet.lines.push({ a: back(us[i]!, v), b: back(us[i + 1]!, v), style: 'thin' });
  }
}

/** "Ø d" (or "n× Ø d" for several equal circles) with a leader at 45° to one of the circles. */
function holeDimensions(
  sheet: Sheet,
  v: Projected,
  map: (x: number, y: number) => P2,
  scale: number,
  formatLength: (mm: number) => string,
) {
  const groups = new Map<string, { center: P2; radius: number }[]>();
  for (const c of v.circles) {
    if (!c.full) continue;
    const key = c.radius.toFixed(4);
    groups.set(key, [...(groups.get(key) ?? []), { center: c.center, radius: c.radius }]);
  }
  for (const circles of groups.values()) {
    // The circle furthest up and right gets the leader, pointing away from the part.
    const c = circles.reduce((best, x) => (x.center[0] + x.center[1] > best.center[0] + best.center[1] ? x : best));
    const [cx, cy] = map(c.center[0], c.center[1]);
    const r = c.radius * scale;
    const dir: P2 = [Math.SQRT1_2, Math.SQRT1_2];
    const tip: P2 = [cx + dir[0] * r, cy + dir[1] * r];
    const knee: P2 = [tip[0] + dir[0] * 8, tip[1] + dir[1] * 8];
    const text = `${circles.length > 1 ? `${circles.length}× ` : ''}Ø${formatLength(c.radius * 2)}`;
    const width = text.length * TEXT * 0.62;
    sheet.lines.push({ a: tip, b: knee, style: 'thin' }, { a: knee, b: [knee[0] + width, knee[1]], style: 'thin' });
    arrow(sheet, tip, [-dir[0], -dir[1]]);
    sheet.texts.push({ at: [knee[0] + 0.5, knee[1] + 1], text, size: TEXT, angle: 0, anchor: 'start' });
  }
}

function arrow(sheet: Sheet, tip: P2, dir: P2) {
  const len = 3;
  const half = 0.6;
  const base: P2 = [tip[0] - dir[0] * len, tip[1] - dir[1] * len];
  sheet.arrows.push([tip, [base[0] - dir[1] * half, base[1] + dir[0] * half], [base[0] + dir[1] * half, base[1] - dir[0] * half]]);
}

/** Horizontal dimension between x0 and x1, measured from `from` (y) with the line at `at`. */
function horizontal(sheet: Sheet, x0: number, x1: number, from: number, at: number, text: string) {
  const s = Math.sign(at - from);
  sheet.lines.push({ a: [x0, from + s], b: [x0, at + 2 * s], style: 'thin' }, { a: [x1, from + s], b: [x1, at + 2 * s], style: 'thin' });
  sheet.lines.push({ a: [x0, at], b: [x1, at], style: 'thin' });
  arrow(sheet, [x0, at], [-1, 0]);
  arrow(sheet, [x1, at], [1, 0]);
  sheet.texts.push({ at: [(x0 + x1) / 2, at + 1], text, size: TEXT, angle: 0, anchor: 'middle' });
}

/** Vertical dimension between y0 and y1, read from the right (text turned 90°). */
function vertical(sheet: Sheet, y0: number, y1: number, from: number, at: number, text: string) {
  const s = Math.sign(at - from);
  sheet.lines.push({ a: [from + s, y0], b: [at + 2 * s, y0], style: 'thin' }, { a: [from + s, y1], b: [at + 2 * s, y1], style: 'thin' });
  sheet.lines.push({ a: [at, y0], b: [at, y1], style: 'thin' });
  arrow(sheet, [at, y0], [0, -1]);
  arrow(sheet, [at, y1], [0, 1]);
  sheet.texts.push({ at: [at - 1, (y0 + y1) / 2], text, size: TEXT, angle: 90, anchor: 'middle' });
}

function frameAndTitle(sheet: Sheet, options: LayoutOptions, scale: number) {
  const { width, height } = sheet;
  const box = (x0: number, y0: number, x1: number, y1: number, style: LineStyle) => {
    sheet.lines.push(
      { a: [x0, y0], b: [x1, y0], style },
      { a: [x1, y0], b: [x1, y1], style },
      { a: [x1, y1], b: [x0, y1], style },
      { a: [x0, y1], b: [x0, y0], style },
    );
  };
  box(MARGIN_LEFT, MARGIN, width - MARGIN, height - MARGIN, 'frame');
  const x0 = width - MARGIN - TITLE_WIDTH;
  const y0 = MARGIN;
  const x1 = width - MARGIN;
  const y1 = MARGIN + TITLE_HEIGHT;
  box(x0, y0, x1, y1, 'frame');
  // Two rows: title over the full width; scale | material | date | format below.
  const mid = y0 + 12;
  sheet.lines.push({ a: [x0, mid], b: [x1, mid], style: 'thin' });
  const cells = [x0, x0 + 30, x0 + 95, x0 + 140, x1];
  for (const x of cells.slice(1, -1)) sheet.lines.push({ a: [x, y0], b: [x, mid], style: 'thin' });
  const tb = options.titleBlock;
  const label = (x: number, y: number, text: string) => sheet.texts.push({ at: [x + 1.5, y - 3], text, size: 2, angle: 0, anchor: 'start' });
  const value = (x: number, y: number, text: string, size = 3.5) => sheet.texts.push({ at: [x + 1.5, y + 2], text, size, angle: 0, anchor: 'start' });
  label(x0, y1, tb.labels.title);
  value(x0, mid + 1, tb.title, 5);
  sheet.texts.push({ at: [x1 - 1.5, mid + 3], text: tb.labels.createdWith, size: 2, angle: 0, anchor: 'end' });
  const bottom: [string, string][] = [
    [tb.labels.scale, scaleLabel(scale)],
    [tb.labels.material, tb.material],
    [tb.labels.date, tb.date],
    [tb.labels.format, options.format],
  ];
  bottom.forEach(([l, v], i) => {
    label(cells[i]!, mid, l);
    value(cells[i]!, y0, v);
  });
}
