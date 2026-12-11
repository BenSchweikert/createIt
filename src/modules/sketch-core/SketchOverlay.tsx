/**
 * Draws sketches over the graphics window as SVG: the sketch being edited (with
 * constraint symbols, dimensions and the tool preview), visible finished
 * sketches, and profile highlights for feature dialogs.
 */
import { useEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import {
  MM_PER,
  parseLength,
  isFormula,
  toWorld,
  useModule,
  type LengthUnit,
  type P2,
  type SketchData,
  type SketchDimension,
} from '@core/api';
import { loopPolygon, regionContains } from '@kernel/api';
import type { Preview, SessionState } from './controller';
import { arcAngles, dimensionAnchor, measure, mid, pos } from './geometry';
import { getController } from './state';
import { ToolOptions } from './ToolOptions';

type Project = (p: P2) => { x: number; y: number };
const TAU = Math.PI * 2;

function circlePoints(c: P2, r: number, a0 = 0, a1 = TAU): P2[] {
  const steps = Math.max(8, Math.ceil(((a1 - a0) / TAU) * 96));
  return Array.from({ length: steps + 1 }, (_, k) => {
    const a = a0 + ((a1 - a0) * k) / steps;
    return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)] as P2;
  });
}

const polyline = (points: P2[], S: Project) => points.map((p) => `${S(p).x},${S(p).y}`).join(' ');

function useUnit(): { unit: LengthUnit; precision: number } {
  const { settings } = useModule();
  try {
    return { unit: settings.get<LengthUnit>('units.length'), precision: settings.get<number>('units.precision') };
  } catch {
    return { unit: 'mm', precision: 2 };
  }
}

function useFormat() {
  const { unit, precision } = useUnit();
  const { i18n } = useTranslation();
  return (mm: number) =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: precision, useGrouping: false }).format(mm / MM_PER[unit]) || '0';
}

/** Curves of a sketch as SVG elements. */
function SketchCurves({ data, S, className, entityClass }: { data: SketchData; S: Project; className: string; entityClass?: (id: string) => string }) {
  return (
    <g className={className}>
      {data.entities.map((e) => {
        const cls = `${e.construction ? 'construction ' : ''}${entityClass?.(e.id) ?? ''}`;
        if (e.kind === 'line') {
          const a = S(pos(data, e.p1));
          const b = S(pos(data, e.p2));
          return <line key={e.id} data-entity={e.id} className={cls} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
        }
        if (e.kind === 'circle') return <polyline key={e.id} data-entity={e.id} className={cls} points={polyline(circlePoints(pos(data, e.center), e.radius), S)} />;
        const { c, a0, a1 } = arcAngles(data, e);
        return <polyline key={e.id} data-entity={e.id} className={cls} points={polyline(circlePoints(c, e.radius, a0, a1), S)} />;
      })}
    </g>
  );
}

function DimensionView({ dim, data, S, text, className }: { dim: SketchDimension; data: SketchData; S: Project; text: string; className: string }) {
  const anchor = dimensionAnchor(data, dim);
  const label: P2 = [anchor[0] + dim.offset[0], anchor[1] + dim.offset[1]];
  const L = S(label);
  const parts: ReactNode[] = [];
  const seg = (a: P2, b: P2, key: string, cls = 'dim-line') => {
    const A = S(a);
    const B = S(b);
    parts.push(<line key={key} className={cls} x1={A.x} y1={A.y} x2={B.x} y2={B.y} markerEnd={cls === 'dim-line' ? 'url(#sk-arrow)' : undefined} markerStart={cls === 'dim-line' ? 'url(#sk-arrow)' : undefined} />);
  };
  if ('curve' in dim) {
    const entity = data.entities.find((e) => e.id === dim.curve);
    if (entity && entity.kind !== 'line') {
      const c = pos(data, entity.center);
      const len = Math.hypot(...dim.offset) || 1;
      const u: P2 = [dim.offset[0] / len, dim.offset[1] / len];
      const edge: P2 = [c[0] + u[0] * entity.radius, c[1] + u[1] * entity.radius];
      const from: P2 = dim.kind === 'diameter' ? [c[0] - u[0] * entity.radius, c[1] - u[1] * entity.radius] : c;
      seg(from, edge, 'd');
      seg(edge, label, 'leader', 'ext-line');
    }
  } else {
    const a = pos(data, dim.a);
    const b = pos(data, dim.b);
    let A: P2;
    let B: P2;
    if (dim.kind === 'horizontal') {
      A = [a[0], label[1]];
      B = [b[0], label[1]];
    } else if (dim.kind === 'vertical') {
      A = [label[0], a[1]];
      B = [label[0], b[1]];
    } else {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const n: P2 = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
      const m = mid(a, b);
      const off = (label[0] - m[0]) * n[0] + (label[1] - m[1]) * n[1];
      A = [a[0] + n[0] * off, a[1] + n[1] * off];
      B = [b[0] + n[0] * off, b[1] + n[1] * off];
    }
    seg(a, A, 'ea', 'ext-line');
    seg(b, B, 'eb', 'ext-line');
    seg(A, B, 'd');
  }
  return (
    <g className={`dimension ${className}`} data-dimension={dim.id}>
      {parts}
      <text x={L.x} y={L.y} textAnchor="middle" dominantBaseline="middle">
        {text}
      </text>
    </g>
  );
}

const GLYPH: Record<string, string> = {
  horizontal: 'H',
  vertical: 'V',
  parallel: '∥',
  perpendicular: '⊥',
  equal: '=',
  fix: '⚓',
  tangent: 'T',
  collinear: '⋯',
  concentric: '◎',
  symmetric: '⇹',
};

function ConstraintGlyphs({ data, S }: { data: SketchData; S: Project }) {
  // Several glyphs on one entity are placed side by side.
  const count = new Map<string, number>();
  const glyphs: ReactNode[] = [];
  const place = (key: string, at: P2, text: string, slotKey: string) => {
    const n = count.get(slotKey) ?? 0;
    count.set(slotKey, n + 1);
    const p = S(at);
    glyphs.push(
      <g key={key} className="glyph" transform={`translate(${p.x + 8 + n * 15}, ${p.y + 10})`}>
        <rect x={-6} y={-7} width={13} height={14} rx={2} />
        <text x={0.5} y={0.5} textAnchor="middle" dominantBaseline="middle">
          {text}
        </text>
      </g>,
    );
  };
  const entityMid = (id: string): P2 | null => {
    const e = data.entities.find((x) => x.id === id);
    if (!e) return null;
    if (e.kind === 'line') return mid(pos(data, e.p1), pos(data, e.p2));
    const c = pos(data, e.center);
    return [c[0] + e.radius * Math.SQRT1_2, c[1] + e.radius * Math.SQRT1_2];
  };
  for (const c of data.constraints) {
    if (c.kind === 'horizontal' || c.kind === 'vertical') {
      const at = entityMid(c.line);
      if (at) place(c.id, at, GLYPH[c.kind]!, c.line);
    } else if (c.kind === 'parallel' || c.kind === 'perpendicular' || c.kind === 'equal' || c.kind === 'tangent' || c.kind === 'collinear' || c.kind === 'concentric') {
      for (const id of [c.a, c.b]) {
        const at = entityMid(id);
        if (at) place(`${c.id}-${id}`, at, GLYPH[c.kind]!, id);
      }
    } else if (c.kind === 'fix') {
      place(c.id, pos(data, c.point), GLYPH.fix!, c.point);
    } else if (c.kind === 'symmetric') {
      for (const id of [c.a, c.b]) place(`${c.id}-${id}`, pos(data, id), GLYPH.symmetric!, id);
    }
  }
  return <g className="glyphs">{glyphs}</g>;
}

function PreviewView({ preview, S }: { preview: Preview; S: Project }) {
  return (
    <g className="preview">
      {preview.lines.map(([a, b], i) => {
        const A = S(a);
        const B = S(b);
        return <line key={`l${i}`} x1={A.x} y1={A.y} x2={B.x} y2={B.y} />;
      })}
      {preview.circles.map((c, i) => (
        <polyline key={`c${i}`} points={polyline(circlePoints(c.c, c.r), S)} />
      ))}
      {preview.arcs.map((a, i) => {
        const from = Math.atan2(a.from[1] - a.c[1], a.from[0] - a.c[0]);
        let to = Math.atan2(a.to[1] - a.c[1], a.to[0] - a.c[0]);
        if (a.ccw) while (to <= from) to += TAU;
        else while (to >= from) to -= TAU;
        return <polyline key={`a${i}`} points={polyline(circlePoints(a.c, a.r, from, to), S)} />;
      })}
      {preview.points.map((p, i) => {
        const P = S(p);
        return <circle key={`p${i}`} className="snap" cx={P.x} cy={P.y} r={5} />;
      })}
      {preview.glyph && (
        <text className="glyph-text" x={S(preview.glyph.at).x + 10} y={S(preview.glyph.at).y - 10}>
          {preview.glyph.text}
        </text>
      )}
    </g>
  );
}

function DimensionInput({ session, S }: { session: SessionState; S: Project }) {
  const controller = getController()!;
  const { unit } = useUnit();
  const format = useFormat();
  const dim = session.data.dimensions.find((d) => d.id === session.editDim);
  const { services } = useModule();
  const [text, setText] = useState(() => (dim ? (dim.expr ?? format(Math.abs(dim.value))) : ''));
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  if (!dim) return null;
  const label = controller.labelOf(dim);
  const P = S(label);
  return (
    <input
      ref={ref}
      className="dimension-input"
      data-testid="dimension-input"
      style={{ left: P.x, top: P.y }}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          const mm = parseLength(text, unit);
          if (mm !== null) controller.setDimensionValue(dim.id, mm);
          else if (isFormula(text)) {
            try {
              controller.setDimensionValue(dim.id, services.get('document').evaluateLength(text, unit), text.trim());
            } catch (error) {
              services.get('ui').notify((error as Error).message);
            }
          }
        } else if (e.key === 'Escape') {
          e.stopPropagation();
          controller.store.setState((s) => ({ session: s.session && { ...s.session, editDim: null } }));
        }
      }}
    />
  );
}

export function SketchOverlay() {
  const { services, contributions } = useModule();
  const controller = getController()!;
  const state = useStore(controller.store);
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const format = useFormat();
  const { i18n } = useTranslation();
  useEffect(() => services.get('view').onChange(rerender), [services]);
  useEffect(() => services.get('document').subscribe(rerender), [services]);
  useEffect(() => services.get('kernel').onRegenerated(rerender), [services]);

  const view = services.get('view');
  const session = state.session;
  const features = services.get('document').listFeatures();
  const consumed = new Set(features.flatMap((f) => contributions.get('features', f.type)?.consumes?.(f.params) ?? []));
  const finished = features.filter(
    (f) =>
      f.type === 'sketch-core.sketch' &&
      f.id !== session?.featureId &&
      (!consumed.has(f.id) || state.highlight?.featureId === f.id),
  );
  const projectFor = (data: SketchData): Project => {
    const plane = controller.planeOf(data);
    return (p) => view.project(toWorld(plane, p));
  };

  const highlight = state.highlight;
  const regionPaths: ReactNode[] = [];
  if (highlight) {
    const data = controller.sketchOf(highlight.featureId);
    if (data) {
      const S = projectFor(data);
      controller.regionsOf(highlight.featureId).forEach((region, i) => {
        const selected = highlight.selected.some((p) => regionContains(region, p));
        const hovered = highlight.hovered !== null && regionContains(region, highlight.hovered);
        if (!selected && !hovered) return;
        const d = [region.outer, ...region.holes]
          .map((loop) => `M${loopPolygon(loop).map((p) => `${S(p).x},${S(p).y}`).join('L')}Z`)
          .join(' ');
        regionPaths.push(<path key={i} className={`region${selected ? ' selected' : ''}${hovered ? ' hovered' : ''}`} d={d} fillRule="evenodd" data-region={i} />);
      });
      for (const id of highlight.lines ?? []) {
        const line = data.entities.find((e) => e.id === id);
        if (line?.kind !== 'line') continue;
        const a = S(pos(data, line.p1));
        const b = S(pos(data, line.p2));
        regionPaths.push(<line key={`axis-${id}`} className="axis-highlight" data-axis={id} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />);
      }
    }
  }

  let active: ReactNode = null;
  let grid: ReactNode = null;
  if (session) grid = <SketchGrid S={projectFor(session.data)} pixelSize={view.pixelSize()} />;
  if (session) {
    const data = session.data;
    const S = projectFor(data);
    const key = (kind: string, id: string) => `${kind}:${id}`;
    const hovered = session.hover ? key(session.hover.kind, session.hover.id) : '';
    const marked = new Set([...session.selected, ...session.picked].map((h) => key(h.kind, h.id)));
    const cls = (kind: string, id: string) => `${marked.has(key(kind, id)) ? 'selected' : ''} ${hovered === key(kind, id) ? 'hovered' : ''}`;
    const text = (d: SketchDimension) => {
      const value = format(Math.abs(measure(data, d)));
      const prefix = d.kind === 'diameter' ? 'Ø' : d.kind === 'radius' ? 'R' : '';
      if (d.driven) return `(${prefix}${value})`;
      return d.expr ? `fx: ${prefix}${value}` : `${prefix}${value}`;
    };
    active = (
      <g className={`sketch active ${session.dof === 0 ? 'defined' : 'free'}`} data-dof={session.dof}>
        <SketchCurves data={data} S={S} className="curves" entityClass={(id) => cls('entity', id)} />
        {session.showConstraints && <ConstraintGlyphs data={data} S={S} />}
        <g className="points">
          {data.points.map((p) => {
            const P = S([p.x, p.y]);
            return p.id === 'o' ? (
              <circle key={p.id} className={`origin ${cls('point', p.id)}`} cx={P.x} cy={P.y} r={4} />
            ) : (
              <rect key={p.id} data-point={p.id} className={cls('point', p.id)} x={P.x - 2.5} y={P.y - 2.5} width={5} height={5} />
            );
          })}
        </g>
        {data.dimensions.map((d) =>
          d.id === session.editDim ? null : <DimensionView key={d.id} dim={d} data={data} S={S} text={text(d)} className={cls('dimension', d.id)} />,
        )}
        {session.preview && <PreviewView preview={session.preview} S={S} />}
        {session.preview?.dimension && (
          <DimensionView dim={session.preview.dimension} data={data} S={S} text={text(session.preview.dimension)} className="preview-dim" />
        )}
      </g>
    );
  }

  return (
    <>
      <svg className="sketch-overlay" lang={i18n.language} aria-hidden="true">
        <defs>
          <marker id="sk-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 1L10 5L0 9z" />
          </marker>
        </defs>
        {grid}
        <g className="regions">{regionPaths}</g>
        {finished.map((f) => {
          const data = f.params as unknown as SketchData;
          return <SketchCurves key={f.id} data={data} S={projectFor(data)} className="sketch finished" />;
        })}
        {active}
      </svg>
      {session && <ToolOptions key={session.tool} session={session} />}
      {session?.editDim && <DimensionInput key={session.editDim} session={session} S={projectFor(session.data)} />}
    </>
  );
}

/**
 * Sketch grid with the sketch axes (red X, green Y), as in Inventor's sketch environment.
 * Spacing 1/2/5 × 10ⁿ mm so lines are at least 20 px apart; every 5th or 10th line is major.
 */
function SketchGrid({ S, pixelSize }: { S: Project; pixelSize: number }) {
  if (!(pixelSize > 0)) return null;
  const minStep = pixelSize * 20;
  const decade = 10 ** Math.floor(Math.log10(minStep));
  const factor = [1, 2, 5, 10].find((f) => f * decade >= minStep) ?? 10;
  const step = factor * decade;
  const majorEvery = factor === 2 ? 5 : 10;
  const o = S([0, 0]);
  // Large enough to cover the window around the sketch origin (screen size is at most a few thousand px).
  const halfPx = Math.hypot(o.x, o.y) + 2400;
  const n = Math.min(400, Math.ceil((halfPx * pixelSize) / step));
  const lines: ReactNode[] = [];
  const extent = n * step;
  for (let i = -n; i <= n; i++) {
    const c = i * step;
    const cls = i === 0 ? null : i % majorEvery === 0 ? 'major' : undefined;
    if (cls === null) continue;
    const a = S([c, -extent]);
    const b = S([c, extent]);
    const d = S([-extent, c]);
    const e = S([extent, c]);
    lines.push(<line key={`v${i}`} className={cls} x1={a.x} y1={a.y} x2={b.x} y2={b.y} />);
    lines.push(<line key={`h${i}`} className={cls} x1={d.x} y1={d.y} x2={e.x} y2={e.y} />);
  }
  const xa = S([-extent, 0]);
  const xb = S([extent, 0]);
  const ya = S([0, -extent]);
  const yb = S([0, extent]);
  return (
    <g className="grid" data-testid="sketch-grid" data-step={step}>
      {lines}
      <line className="axis-x" x1={xa.x} y1={xa.y} x2={xb.x} y2={xb.y} />
      <line className="axis-y" x1={ya.x} y1={ya.y} x2={yb.x} y2={yb.y} />
    </g>
  );
}
