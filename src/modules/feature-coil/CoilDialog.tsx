import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type FeatureOperation, type P2, type PanelProps } from '@core/api';
import { DialogForm, Field, LengthInput, OperationPicker } from '@ui/kit';
import { coilSize, type CoilParams } from './params';

type Mode = 'profile' | 'axis';
type Method = CoilParams['method'];

const same = (a: P2, b: P2) => a[0] === b[0] && a[1] === b[1];

/**
 * Coil dialog as in Inventor (Spirale): profile and axis from one sketch, flip,
 * rotation, and two of pitch / revolutions / height; live preview.
 */
export function CoilDialog({ props, onClose }: PanelProps) {
  const { services } = useModule();
  const { t } = useTranslation();
  const document = services.get('document');
  const sketch = services.get('sketch');
  const editId = typeof props.featureId === 'string' ? props.featureId : null;
  const original = useRef(editId ? document.getFeature(editId) : undefined).current;
  const params = original?.params as CoilParams | undefined;
  const sketchId = params?.sketchId ?? String(props.sketchId);

  const [profiles, setProfiles] = useState<P2[]>(() => {
    if (params) return params.profiles.flatMap((p): P2[] => { const r = sketch.regionContaining(sketchId, p); return r ? [r.sample] : []; });
    const regions = sketch.regions(sketchId);
    return regions.length === 1 ? [regions[0]!.sample] : [];
  });
  const [axis, setAxis] = useState<string | null>(() => {
    if (params) return params.axis;
    const construction = sketch.lines(sketchId).filter((l) => l.construction);
    return construction.length === 1 ? construction[0]!.id : null;
  });
  const [mode, setMode] = useState<Mode>(() => (profiles.length > 0 && !axis ? 'axis' : 'profile'));
  const [hoveredRegion, setHoveredRegion] = useState<P2 | null>(null);
  const [hoveredLine, setHoveredLine] = useState<string | null>(null);
  const [flip, setFlip] = useState(params?.flip ?? false);
  const [rotation, setRotation] = useState<CoilParams['rotation']>(params?.rotation ?? 'right');
  const [method, setMethod] = useState<Method>(params?.method ?? 'pitchRevolution');
  const [pitch, setPitch] = useState<number | null>(params?.pitch ?? 5);
  const [revolutions, setRevolutions] = useState<number>(params?.revolutions ?? 3);
  const [height, setHeight] = useState<number | null>(params?.height ?? 15);
  const [formulas, setFormulas] = useState<Record<string, string>>(() => ({ ...(original?.expressions ?? {}) }));
  const [operation, setOperation] = useState<FeatureOperation>(params?.operation ?? 'join');
  const [error, setError] = useState<string | null>(null);
  const featureId = useRef<string | null>(editId);
  const transaction = useRef<{ commit(): void; cancel(): void } | null>(null);

  useEffect(() => {
    transaction.current = document.transaction();
    return () => transaction.current?.cancel();
  }, [document]);

  const valid = profiles.length > 0 && !!axis && pitch !== null && pitch > 0 && height !== null && height > 0 && revolutions > 0;

  useEffect(() => {
    if (!valid) {
      if (featureId.current && !editId && document.getFeature(featureId.current)) {
        document.removeFeature(featureId.current);
        featureId.current = null;
      }
      return;
    }
    const next: CoilParams = { sketchId, profiles, axis: axis!, flip, method, pitch: pitch!, revolutions, height: height!, rotation, operation };
    // Only the values the method uses keep their formula.
    const used = method === 'pitchRevolution' ? ['pitch'] : method === 'revolutionHeight' ? ['height'] : ['pitch', 'height'];
    const expressions = Object.fromEntries(Object.entries(formulas).filter(([k]) => used.includes(k)));
    if (featureId.current && document.getFeature(featureId.current)) document.updateFeature(featureId.current, next, expressions);
    else featureId.current = document.addFeature('feature-coil.coil', next, expressions).id;
  }, [profiles, axis, flip, method, pitch, revolutions, height, rotation, operation, formulas]); // eslint-disable-line react-hooks/exhaustive-deps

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
    if (profiles.length === 0) return setError(t('feature-coil.noProfile'));
    if (!axis) return setError(t('feature-coil.noAxis'));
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

  const length = (name: 'pitch' | 'height', value: number | null, set: (v: number | null) => void) => (
    <LengthInput
      name={name}
      value={value ?? 1}
      formula={formulas[name]}
      positive
      onChange={(mm, f) => {
        set(mm);
        setFormulas((prev) => {
          const next = { ...prev };
          if (f) next[name] = f;
          else delete next[name];
          return next;
        });
      }}
    />
  );

  const derived = valid ? coilSize({ method, pitch: pitch!, revolutions, height: height! }) : null;

  return (
    <DialogForm onOk={ok} onCancel={onClose} okDisabled={!valid} error={error}>
      <Field label={t('feature-coil.profile')}>{selector('profile', t('feature-coil.profiles', { count: profiles.length }))}</Field>
      <Field label={t('feature-coil.axis')}>{selector('axis', axis ? t('feature-coil.axisSelected') : t('feature-coil.axisMissing'))}</Field>
      <Field label={t('feature-coil.flip')}>
        <input type="checkbox" name="flip" checked={flip} onChange={(e) => setFlip(e.target.checked)} />
      </Field>
      <Field label={t('feature-coil.rotation')}>
        <select name="rotation" value={rotation} onChange={(e) => setRotation(e.target.value as CoilParams['rotation'])}>
          <option value="right">{t('feature-coil.rotation.right')}</option>
          <option value="left">{t('feature-coil.rotation.left')}</option>
        </select>
      </Field>
      <Field label={t('feature-coil.method')}>
        <select name="method" value={method} onChange={(e) => setMethod(e.target.value as Method)}>
          <option value="pitchRevolution">{t('feature-coil.method.pitchRevolution')}</option>
          <option value="revolutionHeight">{t('feature-coil.method.revolutionHeight')}</option>
          <option value="pitchHeight">{t('feature-coil.method.pitchHeight')}</option>
        </select>
      </Field>
      {method !== 'revolutionHeight' && <Field label={t('feature-coil.pitch')}>{length('pitch', pitch, setPitch)}</Field>}
      {method !== 'pitchHeight' && (
        <Field label={t('feature-coil.revolutions')}>
          <input
            name="revolutions"
            type="number"
            min={0.1}
            step={0.5}
            value={revolutions}
            onChange={(e) => Number(e.target.value) > 0 && setRevolutions(Number(e.target.value))}
          />
        </Field>
      )}
      {method !== 'pitchRevolution' && <Field label={t('feature-coil.height')}>{length('height', height, setHeight)}</Field>}
      {derived && (
        <p className="kit-hint" data-testid="coil-size">
          {t('feature-coil.size', { pitch: Math.round(derived.pitch * 1000) / 1000, turns: Math.round(derived.turns * 1000) / 1000 })}
        </p>
      )}
      <Field label={t('uikit.operation')}>
        <OperationPicker value={operation} onChange={setOperation} />
      </Field>
    </DialogForm>
  );
}
