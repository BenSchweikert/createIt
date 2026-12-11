import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type PanelProps, type SketchData } from '@core/api';
import { DialogForm, Field, LengthInput, useDialogTransaction, useFormatLength } from '@ui/kit';
import type { HoleParams } from './params';

/** Points of a sketch that belong to no curve: the hole centres. */
export function holeCenters(sketch: SketchData): string[] {
  const used = new Set<string>(['o']);
  for (const e of sketch.entities) {
    if (e.kind === 'line') used.add(e.p1).add(e.p2);
    else if (e.kind === 'circle') used.add(e.center);
    else used.add(e.center).add(e.start).add(e.end);
  }
  return sketch.points.filter((p) => !used.has(p.id)).map((p) => p.id);
}

const DEFAULTS: Omit<HoleParams, 'sketchId' | 'points' | 'clearance'> = {
  kind: 'simple',
  diameter: 5,
  extent: 'throughAll',
  depth: 10,
  counterboreDiameter: 9,
  counterboreDepth: 3,
  countersinkDiameter: 10,
  countersinkAngle: 90,
  fit: false,
};

/** Hole at sketch points: simple, counterbore or countersink, depth or through all, with preview. */
export function HoleDialog({ props, onClose }: PanelProps) {
  const { services } = useModule();
  const { t } = useTranslation();
  const document = services.get('document');
  const editId = typeof props.featureId === 'string' ? props.featureId : null;
  const original = useRef(editId ? (document.getFeature(editId)?.params as HoleParams | undefined) : undefined).current;
  const sketchId = original?.sketchId ?? String(props.sketchId);
  const sketch = document.getFeature(sketchId)?.params as unknown as SketchData | undefined;
  const points = original?.points ?? (sketch ? holeCenters(sketch) : []);
  const formatLength = useFormatLength();
  const [p, setP] = useState(() => ({ ...DEFAULTS, ...original }));
  // The fit clearance follows the print setting (built-in parameter "clearance").
  const clearance = document.parameterValues().get('clearance')?.value ?? original?.clearance ?? 0;
  const [invalid, setInvalid] = useState(false);
  const featureId = useRef<string | null>(editId);
  const commit = useDialogTransaction();

  useEffect(() => {
    if (invalid || points.length === 0) return;
    const next: HoleParams = { ...p, sketchId, points, clearance: p.fit ? clearance : 0 };
    const expressions: Record<string, string> = p.fit && document.parameterValues().has('clearance') ? { clearance: 'clearance' } : {};
    if (featureId.current && document.getFeature(featureId.current)) document.updateFeature(featureId.current, next, expressions);
    else featureId.current = document.addFeature('feature-hole.hole', next, expressions).id;
  }, [p, invalid]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof typeof p>(key: K) => (value: (typeof p)[K] | null) => {
    setInvalid(value === null);
    if (value !== null) setP((prev) => ({ ...prev, [key]: value }));
  };
  const length = (key: 'diameter' | 'depth' | 'counterboreDiameter' | 'counterboreDepth' | 'countersinkDiameter', autoFocus = false) => (
    <Field label={t(`feature-hole.${key}`)}>
      <LengthInput name={key} value={p[key]} positive autoFocus={autoFocus} onChange={set(key)} />
    </Field>
  );

  return (
    <DialogForm
      onOk={() => {
        commit();
        onClose();
      }}
      onCancel={onClose}
      okDisabled={invalid}
    >
      <Field label={t('feature-hole.centers')}>
        <span data-testid="hole-count">{t('feature-hole.centerCount', { count: points.length })}</span>
      </Field>
      <Field label={t('feature-hole.kind')}>
        <select name="kind" value={p.kind} onChange={(e) => set('kind')(e.target.value as HoleParams['kind'])}>
          {(['simple', 'counterbore', 'countersink'] as const).map((k) => (
            <option key={k} value={k}>
              {t(`feature-hole.kind.${k}`)}
            </option>
          ))}
        </select>
      </Field>
      {length('diameter', true)}
      <Field label={t('feature-hole.fit')}>
        <span>
          <input type="checkbox" name="fit" checked={p.fit} onChange={(e) => set('fit')(e.target.checked)} />{' '}
          {p.fit && (
            <span className="muted" data-testid="hole-fit">
              {t('feature-hole.fitResult', { diameter: formatLength(p.diameter + 2 * clearance), clearance: formatLength(clearance) })}
            </span>
          )}
        </span>
      </Field>
      {p.kind === 'counterbore' && (
        <>
          {length('counterboreDiameter')}
          {length('counterboreDepth')}
        </>
      )}
      {p.kind === 'countersink' && (
        <>
          {length('countersinkDiameter')}
          <Field label={t('feature-hole.countersinkAngle')}>
            <input name="countersinkAngle" type="number" min={30} max={150} value={p.countersinkAngle} onChange={(e) => set('countersinkAngle')(Number(e.target.value) || null)} />
          </Field>
        </>
      )}
      <Field label={t('feature-hole.extent')}>
        <select name="extent" value={p.extent} onChange={(e) => set('extent')(e.target.value as HoleParams['extent'])}>
          <option value="distance">{t('feature-hole.extent.distance')}</option>
          <option value="throughAll">{t('feature-hole.extent.throughAll')}</option>
        </select>
      </Field>
      {p.extent === 'distance' && length('depth')}
    </DialogForm>
  );
}
