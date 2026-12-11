import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type PanelProps, type PickItem } from '@core/api';
import { DialogForm, Field, LengthInput, useDialogTransaction, usePicker, useShowAsSelection } from '@ui/kit';
import { CONSTRAINT, geometryOf, sideOf, solveAssembly } from './assembly';
import type { ConstraintParams, ConstraintSide } from './params';
import { constraintProblem } from './solve';

const KINDS: ConstraintParams['kind'][] = ['mate', 'flush', 'angle'];
const pickable = (item: PickItem): item is PickItem => geometryOf(item) !== null;

/**
 * Assembly constraint (Inventor: Abhängig machen): pick two faces (planar or round) or planes,
 * choose mate, flush or angle; the components move live, OK keeps it.
 */
export function ConstraintDialog({ props, onClose }: PanelProps) {
  const { services } = useModule();
  const { t } = useTranslation();
  const document = services.get('document');
  const editId = typeof props.featureId === 'string' ? props.featureId : null;
  const original = useRef(editId ? (document.getFeature(editId)?.params as ConstraintParams | undefined) : undefined).current;
  const [id, setId] = useState<string | null>(editId);
  const [kind, setKind] = useState<ConstraintParams['kind']>(original?.kind ?? 'mate');
  const [offset, setOffset] = useState(original?.offset ?? 0);
  const [angle, setAngle] = useState(original?.angle ?? 90);
  const [sides, setSides] = useState<[ConstraintSide | null, ConstraintSide | null]>([original?.a ?? null, original?.b ?? null]);
  const [step, setStep] = useState<0 | 1>(original ? 1 : 0);
  const [error, setError] = useState<string | null>(null);
  const commit = useDialogTransaction();

  const first = usePicker({ kinds: ['face', 'originPlane', 'workPlane'], accept: pickable, single: true, active: step === 0 });
  const second = usePicker({ kinds: ['face', 'originPlane', 'workPlane'], accept: pickable, single: true, active: step === 1 });
  useShowAsSelection([...first.items, ...second.items]);

  // A pick becomes a side in the component's own coordinates at once (later moves keep it attached).
  useEffect(() => {
    const item = first.items[0];
    if (!item) return;
    setSides((s) => [sideOf(document, item), s[1]]);
    setStep(1);
  }, [first.items]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const item = second.items[0];
    if (item) setSides((s) => [s[0], sideOf(document, item)]);
  }, [second.items]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live: write the constraint and move the components.
  useEffect(() => {
    const [a, b] = sides;
    if (!a || !b) return;
    const params: ConstraintParams = { kind, a, b, offset, angle };
    const problem = constraintProblem(params);
    if (problem) {
      setError(t(`feature-component.problem.${problem}`));
      return;
    }
    if (id) document.updateFeature(id, params);
    else setId(document.addFeature(CONSTRAINT, params).id);
    const result = solveAssembly(document);
    setError(result.ok ? null : t('feature-component.unsolved'));
  }, [sides, kind, offset, angle]); // eslint-disable-line react-hooks/exhaustive-deps

  const complete = sides[0] !== null && sides[1] !== null && !(error && error !== t('feature-component.unsolved'));
  return (
    <DialogForm onOk={() => (commit(), onClose())} onCancel={onClose} okDisabled={!complete || !id} error={error}>
      <Field label={t('feature-component.type')}>
        <span className="kit-segmented" role="radiogroup">
          {KINDS.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} data-kind={k} className={kind === k ? 'active' : undefined} onClick={() => setKind(k)}>
              {t(`feature-component.kind.${k}`)}
            </button>
          ))}
        </span>
      </Field>
      <Field label={t('feature-component.select')}>
        <span className="kit-segmented">
          <button type="button" data-testid="constraint-first" className={step === 0 ? 'active' : undefined} onClick={() => setStep(0)}>
            1 {sides[0] ? '✓' : ''}
          </button>
          <button type="button" data-testid="constraint-second" className={step === 1 ? 'active' : undefined} onClick={() => setStep(1)}>
            2 {sides[1] ? '✓' : ''}
          </button>
        </span>
      </Field>
      {kind === 'angle' ? (
        <Field label={t('feature-component.angle')}>
          <span className="length-input">
            <input type="number" name="angle" min={0} max={180} value={angle} onChange={(e) => Number.isFinite(e.target.valueAsNumber) && setAngle(Math.max(0, Math.min(180, e.target.valueAsNumber)))} />°
          </span>
        </Field>
      ) : (
        <Field label={t('feature-component.offset')}>
          <LengthInput name="offset" value={offset} onChange={(mm) => mm !== null && setOffset(mm)} />
        </Field>
      )}
      <p className="kit-hint">{t(step === 0 ? 'feature-component.pickFirst' : 'feature-component.pickSecond')}</p>
    </DialogForm>
  );
}
