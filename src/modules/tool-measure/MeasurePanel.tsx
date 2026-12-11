import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type MaterialDef, type MeasureRef, type MeasureResult, type PanelProps, type PickItem } from '@core/api';
import { Field, useFormatArea, useFormatLength, usePicker, useShowAsSelection } from '@ui/kit';

type Element = Extract<PickItem, { kind: 'face' | 'edge' }>;
const isElement = (i: PickItem): i is Element => i.kind === 'face' || i.kind === 'edge';

/** The last two picked elements as measure references. */
export function refsOf(items: Element[]): MeasureRef[] {
  return items.slice(-2).map((i) => (i.kind === 'face' ? { kind: 'face', bodyId: i.bodyId, index: i.face } : { kind: 'edge', bodyId: i.bodyId, index: i.edge }));
}

/**
 * Measure (Inventor: Prüfen › Messen): click one or two faces or edges for their size,
 * the shortest distance and the angle between them; the body's volume and mass.
 */
export function MeasurePanel({ onClose }: PanelProps) {
  const { services, settings, contributions } = useModule();
  const { t, i18n } = useTranslation();
  const formatLength = useFormatLength();
  const formatArea = useFormatArea();
  const { items, setItems } = usePicker({ kinds: ['face', 'edge'], accept: isElement });
  useShowAsSelection(items);
  const [result, setResult] = useState<MeasureResult | null>(null);
  const [body, setBody] = useState<MeasureResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  // Keep the last two picks: a third click starts a new pair.
  useEffect(() => {
    if (items.length > 2) setItems(items.slice(-1));
  }, [items, setItems]);
  useEffect(() => services.get('kernel').onRegenerated(() => setRevision((r) => r + 1)), [services]);

  const kernel = services.get('kernel');
  const refs = refsOf(items.length > 2 ? items.slice(-1) : items);
  const key = JSON.stringify(refs);
  useEffect(() => {
    let current = true;
    setError(null);
    if (refs.length === 0) setResult(null);
    else
      kernel.measure(refs).then(
        (r) => current && setResult(r),
        (e: unknown) => current && (setResult(null), setError(e instanceof Error ? e.message : String(e))),
      );
    return () => {
      current = false;
    };
  }, [key, revision]); // eslint-disable-line react-hooks/exhaustive-deps

  // Volume and mass of the body of the first pick, or of the part's first body.
  const bodyId = refs[0]?.bodyId;
  useEffect(() => {
    let current = true;
    kernel.regenerated().then((regen) => {
      const id = bodyId ?? regen.bodies[0]?.id;
      if (!id) return current && setBody(null);
      return kernel.measure([{ kind: 'body', bodyId: id }]).then((r) => current && setBody(r), () => current && setBody(null));
    });
    return () => {
      current = false;
    };
  }, [bodyId, revision]); // eslint-disable-line react-hooks/exhaustive-deps

  let materialId = 'pla';
  try {
    materialId = String(settings.get('print.material'));
  } catch {
    // no printer settings module: default material
  }
  const material: MaterialDef | undefined = contributions.get('materials', materialId);
  const number = (v: number, digits = 2) => new Intl.NumberFormat(i18n.language, { maximumFractionDigits: digits }).format(v);
  const angle = (deg: number) => `${number(deg, 2)}°`;

  const row = (label: string, value: string, testId: string) => (
    <Field label={label}>
      <span data-testid={testId}>{value}</span>
    </Field>
  );
  const element = (e: MeasureResult['elements'][number], n: number) => (
    <div key={n} className="measure-element">
      {e.kind === 'face' && e.area !== undefined && row(t('tool-measure.area'), formatArea(e.area), `measure-area-${n}`)}
      {e.kind === 'edge' && e.length !== undefined && row(t('tool-measure.length'), formatLength(e.length), `measure-length-${n}`)}
      {e.radius !== undefined && row(t('tool-measure.diameter'), `Ø ${formatLength(e.radius * 2)}`, `measure-diameter-${n}`)}
    </div>
  );

  const b = body?.elements[0];
  return (
    <div className="kit-form measure" data-testid="measure">
      <div className="kit-fields">
        <p className="kit-hint">{t('tool-measure.hint')}</p>
        {result?.elements.map(element)}
        {result?.distance && row(t('tool-measure.distance'), formatLength(result.distance.value), 'measure-distance')}
        {result?.axisDistance !== undefined && row(t('tool-measure.axisDistance'), formatLength(result.axisDistance), 'measure-axis-distance')}
        {result?.angle !== undefined && row(t('tool-measure.angle'), angle(result.angle), 'measure-angle')}
        {error && <div className="kit-error">{error}</div>}
        {b?.volume !== undefined && (
          <>
            <h4>{t('tool-measure.body')}</h4>
            {row(t('tool-measure.volume'), `${number(b.volume / 1000, 3)} cm³`, 'measure-volume')}
            {material && row(t('tool-measure.mass', { material: material.name }), `${number((b.volume / 1000) * material.density, 1)} g`, 'measure-mass')}
            {b.area !== undefined && row(t('tool-measure.surface'), formatArea(b.area), 'measure-surface')}
            {b.size && row(t('tool-measure.size'), b.size.map((v) => formatLength(v)).join(' × '), 'measure-size')}
          </>
        )}
      </div>
      <div className="kit-buttons">
        <button type="button" onClick={() => setItems([])}>
          {t('tool-measure.restart')}
        </button>
        <button type="button" className="primary" data-testid="dialog-ok" onClick={onClose}>
          {t('tool-measure.close')}
        </button>
      </div>
    </div>
  );
}
