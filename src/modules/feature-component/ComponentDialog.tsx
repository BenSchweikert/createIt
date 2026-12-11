import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type PanelProps } from '@core/api';
import { DialogForm, Field, LengthInput, useDialogTransaction } from '@ui/kit';
import { COMPONENT, solveAssembly } from './assembly';
import type { ComponentParams } from './params';
import type { V3 } from './transform';

const AXES = ['x', 'y', 'z'] as const;

/**
 * Places a part (props `part`, `features`) or edits a placed one (`featureId`): position,
 * rotation and whether it is grounded, with live preview. OK re-solves the constraints.
 */
export function ComponentDialog({ props, onClose }: PanelProps) {
  const { services } = useModule();
  const { t } = useTranslation();
  const document = services.get('document');
  const [id, setId] = useState<string | null>(typeof props.featureId === 'string' ? props.featureId : null);
  const original = useRef(id ? (document.getFeature(id)?.params as ComponentParams | undefined) : undefined).current;
  const [params, setParams] = useState<ComponentParams>(
    () =>
      original ?? {
        part: String(props.part ?? 'Part'),
        features: (props.features ?? []) as ComponentParams['features'],
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        // The first component of an empty assembly stays where it is, as in Inventor; with bodies
        // already there, those are the fixed reference.
        grounded: !document.listFeatures().some((f) => !f.suppressed && f.type !== 'sketch-core.sketch'),
      },
  );
  const [message, setMessage] = useState<string | null>(null);
  const commit = useDialogTransaction(() => {
    if (!id) setId(document.addFeature(COMPONENT, params).id);
  });
  if (!original && !props.features) return null;

  const update = (next: Partial<ComponentParams>) => {
    const merged = { ...params, ...next };
    setParams(merged);
    if (id) document.updateFeature(id, merged);
  };
  const setAxis = (key: 'position' | 'rotation', axis: number, value: number) => {
    const v = [...params[key]] as V3;
    v[axis] = value;
    update({ [key]: v });
  };

  const ok = () => {
    const result = solveAssembly(document);
    commit();
    if (!result.ok) services.get('ui').notify(t('feature-component.unsolved'));
    onClose();
  };

  return (
    <DialogForm onOk={ok} onCancel={onClose} error={message}>
      <Field label={t('feature-component.part')}>
        <span data-testid="component-part">{params.part}</span>
      </Field>
      {AXES.map((axis, i) => (
        <Field key={`p${axis}`} label={t(`feature-component.position.${axis}`)}>
          <LengthInput name={`position-${axis}`} value={params.position[i]!} onChange={(mm) => (mm === null ? setMessage(t('feature-component.invalid')) : (setMessage(null), setAxis('position', i, mm)))} />
        </Field>
      ))}
      {AXES.map((axis, i) => (
        <Field key={`r${axis}`} label={t(`feature-component.rotation.${axis}`)}>
          <span className="length-input">
            <input
              type="number"
              name={`rotation-${axis}`}
              step="15"
              value={params.rotation[i]}
              onChange={(e) => Number.isFinite(e.target.valueAsNumber) && setAxis('rotation', i, e.target.valueAsNumber)}
            />
            °
          </span>
        </Field>
      ))}
      <label className="kit-check">
        <input type="checkbox" name="grounded" checked={params.grounded} onChange={(e) => update({ grounded: e.target.checked })} />
        {t('feature-component.grounded')}
      </label>
      <p className="kit-hint">{t('feature-component.placeHint')}</p>
    </DialogForm>
  );
}
