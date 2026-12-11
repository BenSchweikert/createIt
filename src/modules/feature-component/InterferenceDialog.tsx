import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type InterferenceResult, type PanelProps } from '@core/api';
import { useLengthUnit } from '@ui/kit';

/**
 * Analyze interference (Inventor: Überlagerung analysieren): lists bodies that overlap with the
 * shared volume and colours them red in the graphics window while the dialog is open.
 */
export function InterferenceDialog({ onClose }: PanelProps) {
  const { services } = useModule();
  const { t, i18n } = useTranslation();
  const { unit } = useLengthUnit();
  const [result, setResult] = useState<InterferenceResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const kernel = services.get('kernel');
    const document = services.get('document');
    const ids = kernel.bodies().filter((b) => document.isBodyVisible(b.id)).map((b) => b.id);
    let cancelled = false;
    kernel.interference(ids).then(
      (r) => !cancelled && setResult(r),
      (e: Error) => !cancelled && setError(e.message),
    );
    return () => {
      cancelled = true;
    };
  }, [services]);

  // Bodies involved in red, the others pale.
  useEffect(() => {
    if (!result) return;
    const view = services.get('view');
    const involved = new Set(result.pairs.flatMap((p) => [p.a, p.b]));
    let active = true;
    void services
      .get('kernel')
      .regenerated()
      .then(({ bodies }) => {
        if (!active) return;
        const colors: Record<string, Float32Array> = {};
        for (const body of bodies) {
          const triangles = body.indices.length / 3;
          const c = involved.has(body.id) ? [0.85, 0.15, 0.12] : [0.82, 0.84, 0.86];
          const list = new Float32Array(triangles * 3);
          for (let i = 0; i < triangles; i++) list.set(c, i * 3);
          colors[body.id] = list;
        }
        view.setAnalysisColors(colors);
      });
    return () => {
      active = false;
      view.setAnalysisColors(null);
    };
  }, [result, services]);

  const name = (bodyId: string) => {
    const feature = services.get('document').getFeature(bodyId);
    return feature?.name ?? services.get('kernel').bodies().find((b) => b.id === bodyId)?.name ?? bodyId;
  };
  const volume = (mm3: number) => {
    const k = unit === 'in' ? 25.4 ** 3 : unit === 'cm' ? 1000 : 1;
    const label = unit === 'in' ? 'in³' : unit === 'cm' ? 'cm³' : 'mm³';
    return `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 3 }).format(mm3 / k)} ${label}`;
  };

  return (
    <div className="kit-form">
      {error && <div className="kit-error">{error}</div>}
      {!result && !error && <p>{t('feature-component.interference.computing')}</p>}
      {result && result.pairs.length === 0 && <p data-testid="interference-none">{t('feature-component.interference.none')}</p>}
      {result && result.pairs.length > 0 && (
        <table className="kit-table" data-testid="interference-list">
          <thead>
            <tr>
              <th>{t('feature-component.interference.bodies')}</th>
              <th>{t('feature-component.interference.volume')}</th>
            </tr>
          </thead>
          <tbody>
            {result.pairs.map((p) => (
              <tr key={`${p.a}-${p.b}`}>
                <td>
                  {name(p.a)} ↔ {name(p.b)}
                </td>
                <td>{volume(p.volume)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="kit-buttons">
        <button type="button" className="primary" onClick={onClose}>
          {t('feature-component.close')}
        </button>
      </div>
    </div>
  );
}
