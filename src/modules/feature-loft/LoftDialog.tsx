import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type FeatureOperation, type PanelProps } from '@core/api';
import { DialogForm, Field, OperationPicker } from '@ui/kit';
import type { LoftParams } from './params';

/**
 * Loft dialog: the sections are sketches (each with its largest closed profile), taken in
 * the order of the model browser; ruled or smooth; live preview.
 */
export function LoftDialog({ props, onClose }: PanelProps) {
  const { services } = useModule();
  const { t } = useTranslation();
  const document = services.get('document');
  const sketch = services.get('sketch');
  const editId = typeof props.featureId === 'string' ? props.featureId : null;
  const params = useRef(editId ? (document.getFeature(editId)?.params as LoftParams | undefined) : undefined).current;

  const sketches = document
    .listFeatures()
    .filter((f) => f.type === 'sketch-core.sketch' && sketch.regions(f.id).length > 0 && (!editId || document.listFeatures().indexOf(f) < document.listFeatures().findIndex((g) => g.id === editId)));
  const initial = params?.sections.map((s) => s.sketchId) ?? (Array.isArray(props.sketchIds) ? (props.sketchIds as string[]) : []);
  const [chosen, setChosen] = useState<string[]>(initial);
  const [ruled, setRuled] = useState(params?.ruled ?? false);
  const [operation, setOperation] = useState<FeatureOperation>(params?.operation ?? 'newBody');
  const [error, setError] = useState<string | null>(null);
  const featureId = useRef<string | null>(editId);
  const transaction = useRef<{ commit(): void; cancel(): void } | null>(null);

  useEffect(() => {
    transaction.current = document.transaction();
    return () => transaction.current?.cancel();
  }, [document]);

  // Sections in model browser order; each with its largest profile (kept when editing).
  const sections = sketches
    .filter((s) => chosen.includes(s.id))
    .map((s) => {
      const kept = params?.sections.find((x) => x.sketchId === s.id);
      const region = (kept && sketch.regionContaining(s.id, kept.profile)) ?? [...sketch.regions(s.id)].sort((a, b) => b.area - a.area)[0]!;
      return { sketchId: s.id, profile: region.sample };
    });

  useEffect(() => {
    if (sections.length < 2) {
      if (featureId.current && !editId && document.getFeature(featureId.current)) {
        document.removeFeature(featureId.current);
        featureId.current = null;
      }
      return;
    }
    const next: LoftParams = { sections, ruled, operation };
    if (featureId.current && document.getFeature(featureId.current)) document.updateFeature(featureId.current, next);
    else featureId.current = document.addFeature('feature-loft.loft', next).id;
  }, [JSON.stringify(sections), ruled, operation]); // eslint-disable-line react-hooks/exhaustive-deps

  const ok = () => {
    if (sections.length < 2) return setError(t('feature-loft.tooFew'));
    transaction.current?.commit();
    onClose();
  };

  return (
    <DialogForm onOk={ok} onCancel={onClose} error={error}>
      <Field label={t('feature-loft.sections')}>
        <div className="loft-sections" data-testid="loft-sections">
          {sketches.map((s) => (
            <label key={s.id}>
              <input
                type="checkbox"
                name={`section-${s.name}`}
                checked={chosen.includes(s.id)}
                onChange={(e) => setChosen((prev) => (e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id)))}
              />
              {s.name}
            </label>
          ))}
        </div>
      </Field>
      <Field label={t('feature-loft.ruled')}>
        <input type="checkbox" name="ruled" checked={ruled} onChange={(e) => setRuled(e.target.checked)} />
      </Field>
      <Field label={t('uikit.operation')}>
        <OperationPicker value={operation} onChange={setOperation} />
      </Field>
    </DialogForm>
  );
}
