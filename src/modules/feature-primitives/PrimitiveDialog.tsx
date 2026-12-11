import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type FeatureOperation, type PanelProps } from '@core/api';
import { DialogForm, Field, LengthInput, OperationPicker } from '@ui/kit';

type Kind = 'box' | 'cylinder';

const SIZE_FIELDS: Record<Kind, string[]> = {
  box: ['length', 'width', 'height'],
  cylinder: ['diameter', 'height'],
};
const POSITION_FIELDS = ['x', 'y', 'z'];
const DEFAULTS: Record<string, number> = { length: 20, width: 20, height: 20, diameter: 20, x: 0, y: 0, z: 0 };

/** Numeric dialog for a primitive: size, position of the base centre, operation. */
function PrimitiveDialog({ kind, props, onClose }: PanelProps & { kind: Kind }) {
  const { services } = useModule();
  const { t } = useTranslation();
  const featureId = typeof props.featureId === 'string' ? props.featureId : undefined;
  const existing = featureId ? services.get('document').getFeature(featureId) : undefined;
  const fields = [...SIZE_FIELDS[kind], ...POSITION_FIELDS];
  const [values, setValues] = useState<Record<string, number | null>>(() =>
    Object.fromEntries(fields.map((f) => [f, (existing?.params[f] as number | undefined) ?? DEFAULTS[f]!])),
  );
  const [operation, setOperation] = useState<FeatureOperation>(
    (existing?.params.operation as FeatureOperation | undefined) ?? 'join',
  );
  const [error, setError] = useState<string | null>(null);
  const [formulas, setFormulas] = useState<Record<string, string>>(() => ({ ...(existing?.expressions ?? {}) }));
  const invalid = Object.values(values).some((v) => v === null);

  const ok = () => {
    const params = { ...values, operation };
    try {
      const document = services.get('document');
      if (featureId) document.updateFeature(featureId, params, formulas);
      else document.addFeature(`feature-primitives.${kind}`, params, formulas);
      onClose();
    } catch {
      setError(t('feature-primitives.invalid'));
    }
  };

  const input = (field: string, positive: boolean, autoFocus = false) => (
    <Field key={field} label={t(`feature-primitives.${field}`)}>
      <LengthInput
        name={field}
        value={values[field] ?? DEFAULTS[field]!}
        positive={positive}
        autoFocus={autoFocus}
        formula={formulas[field]}
        onChange={(mm, formula) => {
          setValues((v) => ({ ...v, [field]: mm }));
          setFormulas((f) => {
            const next = { ...f };
            if (formula) next[field] = formula;
            else delete next[field];
            return next;
          });
        }}
      />
    </Field>
  );

  return (
    <DialogForm onOk={ok} onCancel={onClose} okDisabled={invalid} error={error}>
      {SIZE_FIELDS[kind].map((f, i) => input(f, true, i === 0))}
      <div className="kit-section">{t('feature-primitives.position')}</div>
      {POSITION_FIELDS.map((f) => input(f, false))}
      <Field label={t('uikit.operation')}>
        <OperationPicker value={operation} onChange={setOperation} />
      </Field>
    </DialogForm>
  );
}

export const BoxDialog = (p: PanelProps) => <PrimitiveDialog kind="box" {...p} />;
export const CylinderDialog = (p: PanelProps) => <PrimitiveDialog kind="cylinder" {...p} />;
