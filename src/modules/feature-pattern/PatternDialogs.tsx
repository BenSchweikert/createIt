import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type PanelProps } from '@core/api';
import { DialogForm, Field, LengthInput, useDialogTransaction, useSelectedFeatures } from '@ui/kit';
import type { CircularParams, RectangularParams } from './params';

const NO_TOOL = new Set(['sketch-core.sketch', 'feature-workplane.offset']);
const AXES = ['x', 'y', 'z'] as const;

/** Shared logic: source (features from the browser or the whole body) and live preview. */
function usePatternFeature<P extends { mode: 'features' | 'body'; features: string[] }>(type: string, editId: string | null, initial: P) {
  const { services } = useModule();
  const document = services.get('document');
  const commit = useDialogTransaction();
  const selected = useSelectedFeatures((t) => NO_TOOL.has(t) || t === type);
  const [p, setP] = useState<P>(initial);
  const [invalid, setInvalid] = useState(false);
  const featureId = useRef<string | null>(editId);
  const features = editId && selected.length === 0 ? initial.features : selected;
  const ready = !invalid && (p.mode === 'body' || features.length > 0);

  useEffect(() => {
    const next = { ...p, features: p.mode === 'body' ? [] : features };
    if (!ready) {
      if (featureId.current && !editId && document.getFeature(featureId.current)) {
        document.removeFeature(featureId.current);
        featureId.current = null;
      }
      return;
    }
    if (featureId.current && document.getFeature(featureId.current)) document.updateFeature(featureId.current, next);
    else featureId.current = document.addFeature(type, next).id;
  }, [p, ready, features.join()]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof P>(key: K) => (value: P[K] | null) => {
    setInvalid(value === null);
    if (value !== null) setP((prev) => ({ ...prev, [key]: value }));
  };
  return { p, set, features, ready, commit };
}

function SourceFields({ mode, count, onMode }: { mode: 'features' | 'body'; count: number; onMode: (m: 'features' | 'body') => void }) {
  const { t } = useTranslation();
  return (
    <>
      <Field label={t('feature-pattern.source')}>
        <select name="mode" value={mode} onChange={(e) => onMode(e.target.value as 'features' | 'body')}>
          <option value="features">{t('feature-pattern.mode.features')}</option>
          <option value="body">{t('feature-pattern.mode.body')}</option>
        </select>
      </Field>
      {mode === 'features' && (
        <Field label={t('feature-pattern.features')}>
          <span data-testid="feature-count">{t('feature-pattern.featureCount', { count })}</span>
        </Field>
      )}
      {mode === 'features' && <p className="kit-hint">{t('feature-pattern.hint')}</p>}
    </>
  );
}

function AxisSelect({ name, value, onChange }: { name: string; value: 'x' | 'y' | 'z'; onChange: (v: 'x' | 'y' | 'z') => void }) {
  const { t } = useTranslation();
  return (
    <select name={name} value={value} onChange={(e) => onChange(e.target.value as 'x' | 'y' | 'z')}>
      {AXES.map((a) => (
        <option key={a} value={a}>
          {t(`feature-pattern.axis.${a}`)}
        </option>
      ))}
    </select>
  );
}

function Count({ name, value, min, onChange }: { name: string; value: number; min: number; onChange: (v: number | null) => void }) {
  return <input name={name} type="number" min={min} max={500} step={1} value={value} onChange={(e) => onChange(Number.isInteger(Number(e.target.value)) && Number(e.target.value) >= min ? Number(e.target.value) : null)} />;
}

export function RectangularDialog({ props, onClose }: PanelProps) {
  const { services } = useModule();
  const { t } = useTranslation();
  const editId = typeof props.featureId === 'string' ? props.featureId : null;
  const original = editId ? (services.get('document').getFeature(editId)?.params as RectangularParams | undefined) : undefined;
  const { p, set, features, ready, commit } = usePatternFeature<RectangularParams>('feature-pattern.rectangular', editId, original ?? {
    mode: 'features', features: [], axis1: 'x', reverse1: false, count1: 3, spacing1: 20,
    useDirection2: false, axis2: 'y', reverse2: false, count2: 2, spacing2: 20,
  });
  const direction = (n: 1 | 2) => (
    <>
      <Field label={t(`feature-pattern.direction${n}`)}>
        <AxisSelect name={`axis${n}`} value={p[`axis${n}`]} onChange={set(`axis${n}`)} />
      </Field>
      <Field label={t('feature-pattern.reverse')}>
        <input type="checkbox" name={`reverse${n}`} checked={p[`reverse${n}`]} onChange={(e) => set(`reverse${n}`)(e.target.checked)} />
      </Field>
      <Field label={t('feature-pattern.count')}>
        <Count name={`count${n}`} value={p[`count${n}`]} min={1} onChange={set(`count${n}`)} />
      </Field>
      <Field label={t('feature-pattern.spacing')}>
        <LengthInput name={`spacing${n}`} value={p[`spacing${n}`]} positive onChange={set(`spacing${n}`)} />
      </Field>
    </>
  );
  return (
    <DialogForm onOk={() => (commit(), onClose())} onCancel={onClose} okDisabled={!ready}>
      <SourceFields mode={p.mode} count={features.length} onMode={set('mode')} />
      {direction(1)}
      <Field label={t('feature-pattern.useDirection2')}>
        <input type="checkbox" name="useDirection2" checked={p.useDirection2} onChange={(e) => set('useDirection2')(e.target.checked)} />
      </Field>
      {p.useDirection2 && direction(2)}
    </DialogForm>
  );
}

export function CircularDialog({ props, onClose }: PanelProps) {
  const { services } = useModule();
  const { t } = useTranslation();
  const editId = typeof props.featureId === 'string' ? props.featureId : null;
  const original = editId ? (services.get('document').getFeature(editId)?.params as CircularParams | undefined) : undefined;
  const { p, set, features, ready, commit } = usePatternFeature<CircularParams>('feature-pattern.circular', editId, original ?? {
    mode: 'features', features: [], axis: 'z', count: 6, angle: 360,
  });
  return (
    <DialogForm onOk={() => (commit(), onClose())} onCancel={onClose} okDisabled={!ready}>
      <SourceFields mode={p.mode} count={features.length} onMode={set('mode')} />
      <Field label={t('feature-pattern.rotationAxis')}>
        <AxisSelect name="axis" value={p.axis} onChange={set('axis')} />
      </Field>
      <Field label={t('feature-pattern.count')}>
        <Count name="count" value={p.count} min={2} onChange={set('count')} />
      </Field>
      <Field label={t('feature-pattern.angle')}>
        <input name="angle" type="number" min={1} max={360} value={p.angle} onChange={(e) => set('angle')(Number(e.target.value) > 0 && Number(e.target.value) <= 360 ? Number(e.target.value) : null)} />
      </Field>
    </DialogForm>
  );
}
