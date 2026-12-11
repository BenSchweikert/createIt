import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type AnalysisResult, type BodyMesh, type PanelProps } from '@core/api';
import { Field, useFormatArea, useFormatLength } from '@ui/kit';
import { classAreas } from './analysis';

function colors(result: AnalysisResult): Record<string, Float32Array> {
  const palette = result.classes.map((c) => [((c.color >> 16) & 255) / 255, ((c.color >> 8) & 255) / 255, (c.color & 255) / 255]);
  return Object.fromEntries(
    Object.entries(result.triangleClasses).map(([id, classes]) => {
      const rgb = new Float32Array(classes.length * 3);
      classes.forEach((c, t) => rgb.set(palette[c] ?? palette[0]!, t * 3));
      return [id, rgb];
    }),
  );
}

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/**
 * Floating analysis panel (Prüfen › Druckanalyse): pick an analysis, the part is coloured,
 * the legend shows the area per class. Follows changes to the part while it is open.
 */
export function AnalysisPanel({ onClose }: PanelProps) {
  const ctx = useModule();
  const { services, contributions } = ctx;
  const { t } = useTranslation();
  const formatLength = useFormatLength();
  const formatArea = useFormatArea();
  const analyses = [...contributions.list('analyses')].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const [analysisId, setAnalysisId] = useState(analyses[0]?.id ?? '');
  const [state, setState] = useState<{ result: AnalysisResult; bodies: BodyMesh[] } | null>(null);
  const [computing, setComputing] = useState(true);
  const analysis = analyses.find((a) => a.id === analysisId);
  const latest = useRef({ ctx, analysis });
  latest.current = { ctx, analysis };

  useEffect(() => {
    const view = services.get('view');
    let run = 0;
    const update = () => {
      const id = ++run;
      setComputing(true);
      void services
        .get('kernel')
        .regenerated()
        .then(
          (regenerated) =>
            // Let the "computing" state paint before the (synchronous) analysis.
            new Promise<void>((resolve) =>
              setTimeout(() => {
                const { ctx: context, analysis: current } = latest.current;
                if (id === run && current) {
                  const result = current.run(regenerated.bodies, context);
                  view.setAnalysisColors(colors(result));
                  setState({ result, bodies: regenerated.bodies });
                  setComputing(false);
                }
                resolve();
              }, 0),
            ),
        );
    };
    update();
    const off = services.get('document').subscribe(update);
    return () => {
      run++;
      off();
      view.setAnalysisColors(null);
    };
  }, [analysisId, services]);

  const value = (v: string | number | { mm: number }) => (typeof v === 'object' ? formatLength(v.mm) : v);
  const areas = state
    ? state.result.classes.map((_, i) =>
        state.bodies.reduce((sum, b) => sum + (classAreas(b, state.result.triangleClasses[b.id] ?? new Uint8Array(), state.result.classes.length)[i] ?? 0), 0),
      )
    : [];

  return (
    <div className="kit-form analysis-panel" data-testid="analysis-panel" data-computing={computing}>
      <div className="kit-fields">
        <Field label={t('analysis-print.type')}>
          <select name="analysis" value={analysisId} onChange={(e) => setAnalysisId(e.target.value)}>
            {analyses.map((a) => (
              <option key={a.id} value={a.id}>
                {t(a.labelKey)}
              </option>
            ))}
          </select>
        </Field>
        {analysis?.descriptionKey && <p className="analysis-description">{t(analysis.descriptionKey)}</p>}
        {state && state.bodies.length === 0 && <p>{t('analysis-print.noBody')}</p>}
        {state && state.bodies.length > 0 && (
          <>
            <ul className="analysis-legend">
              {state.result.classes.map((c, i) => (
                <li key={c.labelKey} data-testid={`analysis-class-${i}`} data-area={areas[i]!.toFixed(3)}>
                  <span className="swatch" style={{ background: hex(c.color) }} />
                  <span className="label">{t(c.labelKey)}</span>
                  <span className="value">{formatArea(areas[i]!)}</span>
                </li>
              ))}
            </ul>
            <ul className="analysis-notes">
              {state.result.notes.map((n) => (
                <li key={n.key} className={n.warning ? 'warning' : undefined} data-note={n.key}>
                  {t(n.key, Object.fromEntries(Object.entries(n.values ?? {}).map(([k, v]) => [k, value(v)])))}
                </li>
              ))}
            </ul>
          </>
        )}
        {computing && <p className="analysis-computing">{t('analysis-print.computing')}</p>}
      </div>
      <div className="kit-buttons">
        <button type="button" className="primary" onClick={onClose} data-testid="analysis-close">
          {t('analysis-print.close')}
        </button>
      </div>
    </div>
  );
}
