import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type FeatureOperation, type P2, type PanelProps } from '@core/api';
import { DialogForm, Field, OperationPicker } from '@ui/kit';
import type { RevolveParams } from './params';

type Direction = RevolveParams['direction'];
type Mode = 'profile' | 'axis';

const same = (a: P2, b: P2) => a[0] === b[0] && a[1] === b[1];

/**
 * Revolution dialog as in Inventor: select profiles and an axis (a sketch line,
 * typically a construction line), full circle or an angle, with live preview.
 */
export function RevolveDialog({ props, onClose }: PanelProps) {
  const { services } = useModule();
  const { t } = useTranslation();
  const document = services.get('document');
  const sketch = services.get('sketch');
  const editId = typeof props.featureId === 'string' ? props.featureId : null;
  const params = useRef(editId ? (document.getFeature(editId)?.params as RevolveParams | undefined) : undefined).current;
  const sketchId = params?.sketchId ?? String(props.sketchId);

  const [profiles, setProfiles] = useState<P2[]>(() => {
    if (params) return params.profiles.flatMap((p): P2[] => { const r = sketch.regionContaining(sketchId, p); return r ? [r.sample] : []; });
    const regions = sketch.regions(sketchId);
    return regions.length === 1 ? [regions[0]!.sample] : [];
  });
  // Inventor picks the axis automatically when the sketch has exactly one construction line.
  const [axis, setAxis] = useState<string | null>(() => {
    if (params) return params.axis;
    const construction = sketch.lines(sketchId).filter((l) => l.construction);
    return construction.length === 1 ? construction[0]!.id : null;
  });
  const [mode, setMode] = useState<Mode>(() => (profiles.length > 0 && !axis ? 'axis' : 'profile'));
  const [hoveredRegion, setHoveredRegion] = useState<P2 | null>(null);
  const [hoveredLine, setHoveredLine] = useState<string | null>(null);
  const [extent, setExtent] = useState<RevolveParams['extent']>(params?.extent ?? 'full');
  const [angle, setAngle] = useState<number>(params?.angle ?? 90);
  const [direction, setDirection] = useState<Direction>(params?.direction ?? 'normal');
  const [operation, setOperation] = useState<FeatureOperation>(params?.operation ?? 'join');
  const [error, setError] = useState<string | null>(null);
  const featureId = useRef<string | null>(editId);
  const transaction = useRef<{ commit(): void; cancel(): void } | null>(null);

  useEffect(() => {
    transaction.current = document.transaction();
    return () => transaction.current?.cancel();
  }, [document]);

  useEffect(() => {
    if (profiles.length === 0 || !axis || !(angle > 0 && angle <= 360)) {
      if (featureId.current && !editId && document.getFeature(featureId.current)) {
        document.removeFeature(featureId.current);
        featureId.current = null;
      }
      return;
    }
    const next: RevolveParams = { sketchId, profiles, axis, extent, angle, direction, operation };
    if (featureId.current && document.getFeature(featureId.current)) document.updateFeature(featureId.current, next);
    else featureId.current = document.addFeature('feature-revolve.revolve', next).id;
  }, [profiles, axis, extent, angle, direction, operation]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const lines = [axis, hoveredLine].filter((x): x is string => !!x);
    sketch.highlightRegions({ featureId: sketchId, selected: profiles, hovered: mode === 'profile' ? hoveredRegion : null, lines });
  }, [sketch, sketchId, profiles, hoveredRegion, hoveredLine, axis, mode]);

  useEffect(() => {
    const view = services.get('view');
    view.setInteraction({
      cursor: 'pointer',
      pointerMove: (e) => {
        if (mode === 'axis') setHoveredLine(sketch.lineAt(sketchId, e.ray)?.id ?? null);
        else setHoveredRegion(sketch.regionAt(sketchId, e.ray)?.sample ?? null);
      },
      pointerUp: (e) => {
        if (mode === 'axis') {
          const line = sketch.lineAt(sketchId, e.ray);
          if (line) {
            setAxis(line.id);
            setHoveredLine(null);
            setMode('profile');
          }
          return;
        }
        const region = sketch.regionAt(sketchId, e.ray);
        if (!region) return;
        setProfiles((prev) => (prev.some((p) => same(p, region.sample)) ? prev.filter((p) => !same(p, region.sample)) : [...prev, region.sample]));
      },
    });
    return () => view.setInteraction(null);
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => sketch.highlightRegions(null), [sketch]);

  const ok = () => {
    if (profiles.length === 0) return setError(t('feature-revolve.noProfile'));
    if (!axis) return setError(t('feature-revolve.noAxis'));
    transaction.current?.commit();
    onClose();
  };

  const selector = (which: Mode, text: string) => (
    <button
      type="button"
      className={`selector${mode === which ? ' active' : ''}`}
      aria-pressed={mode === which}
      data-select={which}
      onClick={() => setMode(which)}
    >
      ↖ {text}
    </button>
  );

  return (
    <DialogForm onOk={ok} onCancel={onClose} error={error}>
      <Field label={t('feature-revolve.profile')}>{selector('profile', t('feature-revolve.profiles', { count: profiles.length }))}</Field>
      <Field label={t('feature-revolve.axis')}>{selector('axis', axis ? t('feature-revolve.axisSelected') : t('feature-revolve.axisMissing'))}</Field>
      <Field label={t('feature-revolve.extent')}>
        <select name="extent" value={extent} onChange={(e) => setExtent(e.target.value as RevolveParams['extent'])}>
          <option value="full">{t('feature-revolve.extent.full')}</option>
          <option value="angle">{t('feature-revolve.extent.angle')}</option>
        </select>
      </Field>
      {extent === 'angle' && (
        <>
          <Field label={t('feature-revolve.angle')}>
            <input name="angle" type="number" min={1} max={360} step={1} value={angle} onChange={(e) => setAngle(Number(e.target.value))} />
          </Field>
          <Field label={t('feature-revolve.direction')}>
            <select name="direction" value={direction} onChange={(e) => setDirection(e.target.value as Direction)}>
              <option value="normal">{t('feature-revolve.direction.normal')}</option>
              <option value="reversed">{t('feature-revolve.direction.reversed')}</option>
              <option value="symmetric">{t('feature-revolve.direction.symmetric')}</option>
            </select>
          </Field>
        </>
      )}
      <Field label={t('uikit.operation')}>
        <OperationPicker value={operation} onChange={setOperation} />
      </Field>
    </DialogForm>
  );
}
