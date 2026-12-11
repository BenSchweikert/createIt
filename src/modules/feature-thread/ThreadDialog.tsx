import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type CylinderData, type PanelProps, type PickItem } from '@core/api';
import { DialogForm, Field, LengthInput, useDialogTransaction, usePicker, useShowAsSelection } from '@ui/kit';
import type { ThreadParams } from './params';
import { ISO_COARSE, isoSizeFor, minorDiameter } from './sizes';

type Face = Extract<PickItem, { kind: 'face' }>;
const isRound = (i: PickItem): i is Face => i.kind === 'face' && !!i.cylinder;
const round3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * Modelled thread (Inventor: Gewinde, here cut as real geometry for printing): pick a
 * shaft or a bore, the ISO size is suggested from its diameter; live preview.
 */
export function ThreadDialog({ props, onClose }: PanelProps) {
  const { services } = useModule();
  const { t, i18n } = useTranslation();
  const document = services.get('document');
  const editId = typeof props.featureId === 'string' ? props.featureId : null;
  const original = useRef(editId ? (document.getFeature(editId)?.params as ThreadParams | undefined) : undefined).current;
  const commit = useDialogTransaction();
  const preselected = useRef(editId ? [] : services.get('selection').get().filter((s): s is Face => s.kind === 'face' && isRound(s))).current;
  const { items } = usePicker({ kinds: ['face'], accept: isRound, single: true, initial: preselected.slice(0, 1) });
  useShowAsSelection(items);
  const picked = items[0];
  const face: { bodyId?: string; cylinder: CylinderData } | null = picked?.cylinder
    ? { bodyId: picked.bodyId, cylinder: picked.cylinder }
    : original
      ? { ...(original.bodyId ? { bodyId: original.bodyId } : {}), cylinder: original.cylinder }
      : null;
  const internal = face ? !face.cylinder.convex : false;

  const [nominal, setNominal] = useState<number>(original?.nominal ?? 8);
  const [pitch, setPitch] = useState<number | null>(original?.pitch ?? 1.25);
  const [fullLength, setFullLength] = useState(original?.fullLength ?? true);
  const [length, setLength] = useState<number | null>(original?.length ?? 10);
  const [offset, setOffset] = useState<number | null>(original?.offset ?? 0);
  const [flip, setFlip] = useState(original?.flip ?? false);
  const [rotation, setRotation] = useState<ThreadParams['rotation']>(original?.rotation ?? 'right');
  // New threads follow the central print clearance (built-in parameter "clearance") by formula.
  const [clearanceFormula, setClearanceFormula] = useState<string | undefined>(() => {
    if (editId) return document.getFeature(editId)?.expressions?.clearance;
    return document.parameterValues().has('clearance') ? 'clearance' : undefined;
  });
  const [clearance, setClearance] = useState<number | null>(
    () => original?.clearance ?? document.parameterValues().get('clearance')?.value ?? 0.15,
  );
  const featureId = useRef<string | null>(editId);

  // A newly picked face suggests the matching ISO size.
  const faceKey = face ? `${face.bodyId}:${face.cylinder.radius}:${face.cylinder.convex}:${face.cylinder.origin.join(',')}` : '';
  const lastFace = useRef(editId ? faceKey : '');
  useEffect(() => {
    if (!face || faceKey === lastFace.current) return;
    lastFace.current = faceKey;
    const size = isoSizeFor(face.cylinder.radius * 2, internal);
    setNominal(size.nominal);
    setPitch(size.pitch);
  }, [faceKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const ready = !!face && pitch !== null && clearance !== null && (fullLength || (length !== null && offset !== null));
  useEffect(() => {
    if (!ready) return;
    const next: ThreadParams = {
      ...(face!.bodyId ? { bodyId: face!.bodyId } : {}),
      cylinder: { origin: face!.cylinder.origin, axis: face!.cylinder.axis, radius: face!.cylinder.radius, convex: face!.cylinder.convex },
      flip,
      fullLength,
      length: length ?? 10,
      offset: offset ?? 0,
      nominal,
      pitch: pitch!,
      rotation,
      clearance: clearance!,
    };
    const expressions: Record<string, string> = clearanceFormula ? { clearance: clearanceFormula } : {};
    if (featureId.current && document.getFeature(featureId.current)) document.updateFeature(featureId.current, next, expressions);
    else featureId.current = document.addFeature('feature-thread.thread', next, expressions).id;
  }, [faceKey, flip, fullLength, length, offset, nominal, pitch, rotation, clearance, clearanceFormula]); // eslint-disable-line react-hooks/exhaustive-deps

  const number = (v: number) => v.toLocaleString(i18n.language, { maximumFractionDigits: 3 });
  const core = pitch ? minorDiameter(nominal, pitch) : null;
  return (
    <DialogForm onOk={() => (commit(), onClose())} onCancel={onClose} okDisabled={!ready}>
      <Field label={t('feature-thread.face')}>
        <span data-testid="thread-face" data-internal={internal}>
          {face
            ? t(internal ? 'feature-thread.faceInner' : 'feature-thread.faceOuter', { diameter: number(round3(face.cylinder.radius * 2)) })
            : t('feature-thread.faceMissing')}
        </span>
      </Field>
      <Field label={t('feature-thread.size')}>
        <select
          name="size"
          value={nominal}
          onChange={(e) => {
            const size = ISO_COARSE.find((s) => s.nominal === Number(e.target.value))!;
            setNominal(size.nominal);
            setPitch(size.pitch);
          }}
        >
          {ISO_COARSE.map((s) => (
            <option key={s.nominal} value={s.nominal}>
              M{number(s.nominal)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('feature-thread.pitch')}>
        <LengthInput name="pitch" value={pitch ?? 1} positive onChange={(mm) => setPitch(mm)} />
      </Field>
      {face && core !== null && (
        <p className="kit-hint" data-testid="thread-hint">
          {internal ? t('feature-thread.coreHint', { core: number(round3(core)) }) : t('feature-thread.shaftHint', { nominal: number(nominal) })}
        </p>
      )}
      <Field label={t('feature-thread.fullLength')}>
        <input type="checkbox" name="fullLength" checked={fullLength} onChange={(e) => setFullLength(e.target.checked)} />
      </Field>
      {!fullLength && (
        <>
          <Field label={t('feature-thread.length')}>
            <LengthInput name="length" value={length ?? 10} positive onChange={(mm) => setLength(mm)} />
          </Field>
          <Field label={t('feature-thread.offset')}>
            <LengthInput name="offset" value={offset ?? 0} onChange={(mm) => setOffset(mm !== null && mm >= 0 ? mm : null)} />
          </Field>
        </>
      )}
      <Field label={t('feature-thread.flip')}>
        <input type="checkbox" name="flip" checked={flip} onChange={(e) => setFlip(e.target.checked)} />
      </Field>
      <Field label={t('feature-thread.rotation')}>
        <select name="rotation" value={rotation} onChange={(e) => setRotation(e.target.value as ThreadParams['rotation'])}>
          <option value="right">{t('feature-thread.rotation.right')}</option>
          <option value="left">{t('feature-thread.rotation.left')}</option>
        </select>
      </Field>
      <Field label={t('feature-thread.clearance')}>
        <LengthInput
          name="clearance"
          value={clearance ?? 0.15}
          formula={clearanceFormula}
          onChange={(mm, formula) => {
            const ok = mm !== null && mm >= 0 && mm <= 1;
            setClearance(ok ? mm : null);
            if (ok) setClearanceFormula(formula);
          }}
        />
      </Field>
      <p className="kit-hint">{t('feature-thread.hint')}</p>
    </DialogForm>
  );
}
