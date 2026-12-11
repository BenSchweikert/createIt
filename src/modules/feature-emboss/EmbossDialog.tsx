import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type PanelProps, type PickItem, type SketchData } from '@core/api';
import { DialogForm, Field, LengthInput, useDialogTransaction, useFormatLength, usePicker, useShowAsSelection } from '@ui/kit';
import type { EmbossParams } from './params';

/** Points of a sketch that belong to no curve: where the text goes. */
export function freePoints(sketch: SketchData): string[] {
  const used = new Set<string>(['o']);
  for (const e of sketch.entities) {
    if (e.kind === 'line') used.add(e.p1).add(e.p2);
    else if (e.kind === 'circle') used.add(e.center);
    else used.add(e.center).add(e.start).add(e.end);
  }
  return sketch.points.filter((p) => !used.has(p.id)).map((p) => p.id);
}

type Face = Extract<PickItem, { kind: 'face' }>;
const isRound = (i: PickItem): i is Face => i.kind === 'face' && !!i.cylinder;

const DEFAULTS: Omit<EmbossParams, 'sketchId' | 'points' | 'wrap'> = {
  text: 'Text',
  font: 'bold',
  height: 5,
  align: 'center',
  angle: 0,
  mode: 'raised',
  depth: 0.6,
  flip: false,
};

/** Emboss: text, font, size, alignment and depth, raised or engraved, with live preview. */
export function EmbossDialog({ props, onClose }: PanelProps) {
  const { services } = useModule();
  const { t } = useTranslation();
  const document = services.get('document');
  const editId = typeof props.featureId === 'string' ? props.featureId : null;
  const original = useRef(editId ? (document.getFeature(editId)?.params as EmbossParams | undefined) : undefined).current;
  const sketchId = original?.sketchId ?? String(props.sketchId);
  const sketch = document.getFeature(sketchId)?.params as unknown as SketchData | undefined;
  const points = original?.points ?? (sketch ? freePoints(sketch) : []);
  const [p, setP] = useState(() => ({ ...DEFAULTS, ...original }));
  const [invalid, setInvalid] = useState(false);
  const featureId = useRef<string | null>(editId);
  const commit = useDialogTransaction();
  const empty = p.text.trim() === '';
  const formatLength = useFormatLength();
  // Wrapping onto a cylinder (Inventor: Auf Fläche wickeln): pick the cylindrical face.
  const [wrapOn, setWrapOn] = useState(!!original?.wrap);
  const { items } = usePicker({ kinds: ['face'], accept: isRound, single: true, active: wrapOn });
  useShowAsSelection(wrapOn ? items : []);
  const picked = items[0]?.cylinder;
  const wrap = wrapOn ? (picked ? { origin: picked.origin, axis: picked.axis, radius: picked.radius } : original?.wrap) : undefined;
  const wrapKey = wrap ? `${wrap.radius}:${wrap.origin.join(',')}:${wrap.axis.join(',')}` : '';
  const waiting = wrapOn && !wrap;

  useEffect(() => {
    if (invalid || empty || waiting) return;
    const { wrap: _old, ...rest } = p as EmbossParams;
    const next: EmbossParams = { ...rest, sketchId, points, ...(wrap ? { wrap } : {}) };
    if (featureId.current && document.getFeature(featureId.current)) document.updateFeature(featureId.current, next);
    else featureId.current = document.addFeature('feature-emboss.emboss', next).id;
  }, [p, invalid, wrapKey, waiting]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = <K extends keyof typeof p>(key: K) => (value: (typeof p)[K] | null) => {
    setInvalid(value === null);
    if (value !== null) setP((prev) => ({ ...prev, [key]: value }));
  };
  const select = <K extends 'font' | 'align' | 'mode'>(key: K, values: readonly (typeof p)[K][]) => (
    <Field label={t(String(`feature-emboss.${key}`))}>
      <select name={key} value={p[key]} onChange={(e) => set(key)(e.target.value as (typeof p)[K])}>
        {values.map((v) => (
          <option key={v} value={v}>
            {t(String(`feature-emboss.${key}.${v}`))}
          </option>
        ))}
      </select>
    </Field>
  );

  return (
    <DialogForm
      onOk={() => {
        commit();
        onClose();
      }}
      onCancel={onClose}
      okDisabled={invalid || empty || waiting}
    >
      <Field label={t('feature-emboss.text')}>
        <textarea className="emboss-text" name="text" rows={2} value={p.text} autoFocus onChange={(e) => setP((prev) => ({ ...prev, text: e.target.value }))} />
      </Field>
      <Field label={t('feature-emboss.position')}>
        <span data-testid="emboss-points">
          {points.length > 0 ? t('feature-emboss.pointCount', { count: points.length }) : t('feature-emboss.atOrigin')}
        </span>
      </Field>
      {select('font', ['regular', 'bold'])}
      <Field label={t('feature-emboss.height')}>
        <LengthInput name="height" value={p.height} positive onChange={set('height')} />
      </Field>
      {select('align', ['left', 'center', 'right'])}
      <Field label={t('feature-emboss.angle')}>
        <input
          name="angle"
          type="number"
          step={15}
          value={p.angle}
          onChange={(e) => set('angle')(Number.isFinite(e.target.valueAsNumber) ? e.target.valueAsNumber : null)}
        />
      </Field>
      {select('mode', ['raised', 'engraved'])}
      <Field label={t('feature-emboss.depth')}>
        <LengthInput name="depth" value={p.depth} positive onChange={set('depth')} />
      </Field>
      <Field label={t('feature-emboss.wrap')}>
        <span>
          <input type="checkbox" name="wrap" checked={wrapOn} onChange={(e) => setWrapOn(e.target.checked)} />{' '}
          {wrapOn && (
            <span className="muted" data-testid="emboss-wrap">
              {wrap ? t('feature-emboss.wrapFace', { diameter: formatLength(wrap.radius * 2) }) : t('feature-emboss.wrapPick')}
            </span>
          )}
        </span>
      </Field>
      {!wrapOn && (
        <Field label={t('feature-emboss.flip')}>
          <input type="checkbox" name="flip" checked={p.flip} onChange={(e) => set('flip')(e.target.checked)} />
        </Field>
      )}
    </DialogForm>
  );
}
