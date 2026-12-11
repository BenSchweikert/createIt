import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type PanelProps, type ProjectionResult, type SettingValue } from '@core/api';
import { useFormatLength } from '@ui/kit';
import { DATA_KEY, readDrawing, type DrawingData } from './data';
import { SCALES, VIEWS, drawManual, layoutSheet, scaleLabel, toSheet, type DimensionFormat, type P2, type Sheet, type SheetFormat, type ViewId } from './sheet';
import { advance, dimensionAt, hitAt, type Step } from './tool';
import { sheetToDxf, sheetToPdf, sheetToSvg, svgContent } from './writers';

const VIEW_IDS: ViewId[] = ['front', 'top', 'left', 'iso'];

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** DXF R12 files are read as Windows-1252; Latin-1 covers the characters used here. */
function latin1(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    bytes[i] = c < 256 ? c : 63;
  }
  return bytes;
}

/**
 * Drawing of the part (Inventor: Zeichnung, simplified): standard views by projection method 1
 * with hidden edges, overall dimensions, frame and title block; saved as PDF, SVG or DXF.
 */
export function DrawingPanel({ onClose }: PanelProps) {
  const { services, settings, contributions } = useModule();
  const { t, i18n } = useTranslation();
  const formatLength = useFormatLength();
  const doc = services.get('document');
  const [data, setData] = useState<DrawingData>(() => readDrawing(doc.getData(DATA_KEY)));
  const [projection, setProjection] = useState<ProjectionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Dimension tool: off (null) or the picks made so far.
  const [tool, setTool] = useState<Step[] | null>(null);
  const [pointer, setPointer] = useState<P2 | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const overlayRef = useRef<SVGSVGElement>(null);

  // Settings and dimensions live in the part: every change is an undo step and saved with it.
  useEffect(() => doc.subscribe(() => setData(readDrawing(doc.getData(DATA_KEY)))), [doc]);
  const update = useCallback(
    (patch: Partial<DrawingData>) => {
      const next = { ...readDrawing(doc.getData(DATA_KEY)), ...patch };
      doc.setData(DATA_KEY, next);
      setData(next);
    },
    [doc],
  );
  const { format, scale, views, hidden, dimensions, holeDimensions, centerLines, section, sectionOffset, manual } = data;

  // The model can change behind the window (undo): draw again after each regeneration.
  const [revision, setRevision] = useState(0);
  useEffect(() => services.get('kernel').onRegenerated(() => setRevision((r) => r + 1)), [services]);

  // Only visible bodies are drawn, as in the graphics window.
  useEffect(() => {
    let cancelled = false;
    const kernel = services.get('kernel');
    const bodyIds = kernel.bodies().filter((b) => doc.isBodyVisible(b.id)).map((b) => b.id);
    kernel
      .project({
        // The side view looks along +X: moving the plane against its direction moves it along +X.
        views: VIEW_IDS.map((id) => (id === 'left' && section ? { ...VIEWS[id], section: true, sectionOffset } : VIEWS[id])),
        tolerance: 0.02,
        bodyIds,
      })
      .then(
        (r) => !cancelled && (setProjection(r), setError(null)),
        (e: Error) => !cancelled && setError(e.message),
      );
    return () => {
      cancelled = true;
    };
  }, [services, doc, section, sectionOffset, revision]);

  const partName = doc.partName();
  const material = (() => {
    try {
      return contributions.get('materials', String(settings.get<SettingValue>('print.material')))?.name ?? '';
    } catch {
      return '';
    }
  })();
  const empty = projection !== null && projection.views.every((v) => v.visible.length === 0);
  const formatDimension = useCallback((mm: number) => formatLength(mm).replace(/\s*mm$/, ''), [formatLength]);
  const formatAngle = useCallback(
    (deg: number) => `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(deg)}°`,
    [i18n.language],
  );
  const dimensionFormat: DimensionFormat = useMemo(() => ({ length: formatDimension, angle: formatAngle }), [formatDimension, formatAngle]);

  const sheet = useMemo(() => {
    if (!projection || empty) return null;
    return layoutSheet(projection, {
      format,
      scale,
      views,
      hidden,
      dimensions,
      holeDimensions,
      centerLines,
      sectionLabel: 'A',
      manualDimensions: manual,
      formatLength: formatDimension,
      formatAngle,
      titleBlock: {
        title: partName,
        material,
        date: new Date().toLocaleDateString(i18n.language),
        labels: {
          title: t('app-drawing.tb.title'),
          scale: t('app-drawing.tb.scale'),
          material: t('app-drawing.tb.material'),
          date: t('app-drawing.tb.date'),
          format: t('app-drawing.tb.format'),
          createdWith: t('app-drawing.tb.createdWith'),
        },
      },
    });
  }, [projection, empty, data, formatDimension, formatAngle, partName, material, i18n.language]); // eslint-disable-line react-hooks/exhaustive-deps
  const svg = useMemo(() => (sheet ? sheetToSvg(sheet) : ''), [sheet]);
  const orphans = sheet ? sheet.manual.filter((m) => m === null).length : 0;

  const toggle = (id: ViewId, on: boolean) => update({ views: on ? VIEW_IDS.filter((x) => x === id || views.includes(x)) : views.filter((x) => x !== id) });
  const removeDimension = useCallback(
    (index: number) => {
      update({ manual: readDrawing(doc.getData(DATA_KEY)).manual.filter((_, i) => i !== index) });
      setSelected(null);
    },
    [doc, update],
  );

  // Escape leaves the dimension tool before it closes the window; Delete removes the picked dimension.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement;
      if (e.key === 'Escape' && (tool || selected !== null)) {
        e.stopImmediatePropagation();
        e.preventDefault();
        if (tool && tool.length > 0) setTool([]);
        else setTool(null), setSelected(null);
      } else if ((e.ctrlKey || e.metaKey) && !typing && ['z', 'y'].includes(e.key.toLowerCase())) {
        // Shortcuts are off behind a modal window; undo and redo still belong to the drawing.
        e.preventDefault();
        if (e.key.toLowerCase() === 'y' || e.shiftKey) doc.redo();
        else doc.undo();
        setTool((current) => (current ? [] : null));
        setSelected(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected !== null && !typing) {
        e.preventDefault();
        removeDimension(selected);
      } else if (e.key.toLowerCase() === 'd' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // The window is modal: D is the drawing's dimension tool here, not the sketch one.
        e.stopImmediatePropagation();
        e.preventDefault();
        setTool((current) => (current ? null : []));
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [tool, selected, removeDimension, doc]);

  const sheetPoint = (e: React.PointerEvent | React.MouseEvent): P2 | null => {
    const svgEl = overlayRef.current;
    const matrix = svgEl?.getScreenCTM();
    if (!svgEl || !matrix || !sheet) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    return [p.x, sheet.height - p.y];
  };

  const onClick = (e: React.MouseEvent) => {
    const p = sheetPoint(e);
    if (!p || !sheet) return;
    if (!tool) {
      const hit = sheet.manual.findIndex((m) => m !== null && Math.hypot(m.at[0] - p[0], m.at[1] - p[1]) < m.radius);
      setSelected(hit >= 0 ? hit : null);
      return;
    }
    const next = advance(sheet, tool, p);
    if (next.dimension) update({ manual: [...manual, next.dimension] });
    setTool(next.steps);
  };

  // Overlay: snap marker, picked points, dimension preview, selected dimension.
  const overlay = useMemo(() => {
    if (!sheet) return '';
    const h = sheet.height;
    const parts: string[] = [];
    const marker = (q: P2, cls: string) => `<circle class="${cls}" cx="${q[0]}" cy="${h - q[1]}" r="1.2" fill="none" stroke="#1565c0" stroke-width="0.4"/>`;
    if (tool && pointer) {
      const blue = '#1565c0';
      const hit = hitAt(sheet, pointer, tool[0]?.view.id);
      const highlight = (step: Step) => {
        if (step.type === 'point') parts.push(marker(step.sheet, 'drawing-snap'));
        else if (step.type === 'edge') {
          parts.push(`<line class="drawing-snap" x1="${step.sheet[0][0]}" y1="${h - step.sheet[0][1]}" x2="${step.sheet[1][0]}" y2="${h - step.sheet[1][1]}" stroke="${blue}" stroke-width="0.8" opacity="0.6"/>`);
        } else {
          const c = toSheet(step.view, sheet.scale, step.center);
          parts.push(`<circle class="drawing-snap" cx="${c[0]}" cy="${h - c[1]}" r="${step.radius * sheet.scale}" fill="none" stroke="${blue}" stroke-width="0.8" opacity="0.6"/>`);
        }
      };
      for (const step of tool) highlight(step);
      if (hit) highlight(hit);
      const d = dimensionAt(sheet, tool, pointer);
      // One edge picked and the pointer over another one: the angle comes after the next click.
      const waiting = tool.length === 1 && tool[0]!.type === 'edge' && hit?.type === 'edge';
      if (d && !waiting) {
        const preview: Sheet = { width: sheet.width, height: h, lines: [], texts: [], arrows: [] };
        const pv = sheet.views.find((v) => v.id === d.view);
        if (pv) drawManual(preview, pv, sheet.scale, d, dimensionFormat);
        parts.push(`<g class="drawing-preview">${svgContent(preview, h, blue)}</g>`);
      }
    }
    const pickedDimension = selected !== null ? sheet.manual[selected] : null;
    if (pickedDimension) {
      parts.push(
        `<circle class="drawing-selected" cx="${pickedDimension.at[0]}" cy="${h - pickedDimension.at[1]}" r="${pickedDimension.radius}" fill="rgba(21,101,192,0.12)" stroke="#1565c0" stroke-width="0.3"/>`,
      );
    }
    return parts.join('');
  }, [sheet, tool, pointer, selected, dimensionFormat]);

  // Dimensions are drawn on views; the tool is pointless without them.
  const dimensionable = sheet?.views.some((v) => v.id !== 'iso') ?? false;
  const toolHint = !tool
    ? null
    : tool.length === 0
      ? t('app-drawing.tool.first')
      : tool[0]!.type === 'point' && tool.length === 1
        ? t('app-drawing.tool.second')
        : tool[0]!.type === 'edge' && tool.length === 1
          ? t('app-drawing.tool.edge')
          : t('app-drawing.tool.place');

  return (
    <div className="drawing">
      <div className="drawing-controls">
        <label>
          {t('app-drawing.format')}
          <select name="format" value={format} onChange={(e) => update({ format: e.target.value as SheetFormat })}>
            <option value="A4">{t('app-drawing.format.A4')}</option>
            <option value="A3">{t('app-drawing.format.A3')}</option>
          </select>
        </label>
        <label>
          {t('app-drawing.scale')}
          <select name="scale" value={scale === null ? 'auto' : String(scale)} onChange={(e) => update({ scale: e.target.value === 'auto' ? null : Number(e.target.value) })}>
            <option value="auto">{sheet && scale === null ? t('app-drawing.scale.autoValue', { scale: scaleLabel(sheet.scale) }) : t('app-drawing.scale.auto')}</option>
            {SCALES.map((s) => (
              <option key={s} value={String(s)}>
                {scaleLabel(s)}
              </option>
            ))}
          </select>
        </label>
        <fieldset>
          <legend>{t('app-drawing.views')}</legend>
          {VIEW_IDS.map((id) => (
            <label key={id}>
              <input type="checkbox" name={`view-${id}`} checked={views.includes(id)} onChange={(e) => toggle(id, e.target.checked)} />
              {t(`app-drawing.view.${id}`)}
            </label>
          ))}
        </fieldset>
        <label>
          <input type="checkbox" name="hidden" checked={hidden} onChange={(e) => update({ hidden: e.target.checked })} />
          {t('app-drawing.hidden')}
        </label>
        <label>
          <input type="checkbox" name="section" checked={section} disabled={!views.includes('left')} onChange={(e) => update({ section: e.target.checked })} />
          {t('app-drawing.section')}
        </label>
        {section && (
          <label className="drawing-indent">
            {t('app-drawing.sectionOffset')}
            <input
              type="number"
              name="sectionOffset"
              step="1"
              value={sectionOffset}
              onChange={(e) => Number.isFinite(e.target.valueAsNumber) && update({ sectionOffset: e.target.valueAsNumber })}
            />
            mm
          </label>
        )}
        <label>
          <input type="checkbox" name="centerLines" checked={centerLines} onChange={(e) => update({ centerLines: e.target.checked })} />
          {t('app-drawing.centerLines')}
        </label>
        <fieldset>
          <legend>{t('app-drawing.dimensioning')}</legend>
          <label>
            <input type="checkbox" name="dimensions" checked={dimensions} onChange={(e) => update({ dimensions: e.target.checked })} />
            {t('app-drawing.dimensions')}
          </label>
          <label>
            <input type="checkbox" name="holeDimensions" checked={holeDimensions} onChange={(e) => update({ holeDimensions: e.target.checked })} />
            {t('app-drawing.holeDimensions')}
          </label>
          <button
            type="button"
            data-testid="drawing-dimension"
            className={tool ? 'active' : undefined}
            aria-pressed={tool !== null}
            disabled={!dimensionable}
            title={t('app-drawing.tool.tooltip')}
            onClick={() => setTool(tool ? null : [])}
          >
            {t('app-drawing.tool')}
          </button>
          {toolHint && <p className="kit-hint" data-testid="drawing-tool-hint">{toolHint}</p>}
          {selected !== null && (
            <button type="button" data-testid="drawing-delete-dimension" onClick={() => removeDimension(selected)}>
              {t('app-drawing.deleteDimension')}
            </button>
          )}
          {orphans > 0 && (
            <p className="kit-error" data-testid="drawing-orphans">
              {t('app-drawing.orphans', { count: orphans })}{' '}
              <button type="button" onClick={() => update({ manual: manual.filter((_, i) => sheet?.manual[i] !== null) })}>
                {t('app-drawing.removeOrphans')}
              </button>
            </p>
          )}
        </fieldset>
        <p className="kit-hint">{t('app-drawing.hint')}</p>
        <div className="kit-buttons">
          <button type="button" className="primary" data-testid="drawing-pdf" disabled={!sheet} onClick={() => sheet && download(`${partName}.pdf`, sheetToPdf(sheet, partName) as BlobPart, 'application/pdf')}>
            PDF
          </button>
          <button type="button" data-testid="drawing-svg" disabled={!sheet} onClick={() => download(`${partName}.svg`, svg, 'image/svg+xml')}>
            SVG
          </button>
          <button type="button" data-testid="drawing-dxf" disabled={!sheet} onClick={() => sheet && download(`${partName}.dxf`, latin1(sheetToDxf(sheet)) as BlobPart, 'application/dxf')}>
            DXF
          </button>
          <button type="button" onClick={onClose}>
            {t('app-drawing.close')}
          </button>
        </div>
      </div>
      <div
        className="drawing-sheet"
        data-testid="drawing-sheet"
        data-scale={sheet ? scaleLabel(sheet.scale) : ''}
        // View rectangles on the sheet (mm, y up), for tests and tools that point at views.
        data-views={sheet ? JSON.stringify(sheet.views.map((v) => ({ id: v.id, min: v.min, max: v.max }))) : ''}
      >
        {error && <div className="kit-error">{error}</div>}
        {!error && !projection && <div>{t('app-drawing.computing')}</div>}
        {empty && <div>{t('app-drawing.empty')}</div>}
        {sheet && (
          <div className={`drawing-canvas${tool ? ' tool' : ''}`}>
            <div dangerouslySetInnerHTML={{ __html: svg }} />
            <svg
              ref={overlayRef}
              className="drawing-overlay"
              data-testid="drawing-overlay"
              viewBox={`0 0 ${sheet.width} ${sheet.height}`}
              onPointerMove={(e) => setPointer(sheetPoint(e))}
              onPointerLeave={() => setPointer(null)}
              onClick={onClick}
              dangerouslySetInnerHTML={{ __html: overlay }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
