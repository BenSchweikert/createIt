import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type CylinderData, type PanelProps, type PickItem, type PlaneRef } from '@core/api';
import { DialogForm, Field, LengthInput, planeRefOf, useDialogTransaction, usePicker } from '@ui/kit';
import type { TangentPlaneParams, WorkPlaneParams } from './params';

const isPlane = (i: PickItem) => i.kind === 'originPlane' || i.kind === 'workPlane' || (i.kind === 'face' && !!i.plane);
const isCylinder = (i: PickItem) => i.kind === 'face' && !!i.cylinder;
const accept = (i: PickItem): i is PickItem => isPlane(i) || isCylinder(i);

/**
 * Work plane: offset from an origin plane, work plane or planar face; or tangent to a
 * cylindrical face at an angle around its axis (e.g. for a branch on a pipe).
 */
export function WorkPlaneDialog({ props, onClose }: PanelProps) {
  const { services } = useModule();
  const { t } = useTranslation();
  const document = services.get('document');
  const editId = typeof props.featureId === 'string' ? props.featureId : null;
  const edited = useRef(editId ? document.getFeature(editId) : undefined).current;
  const original = edited?.type === 'feature-workplane.offset' ? (edited.params as WorkPlaneParams) : undefined;
  const originalTangent = edited?.type === 'feature-workplane.tangent' ? (edited.params as TangentPlaneParams) : undefined;
  const commit = useDialogTransaction(() => services.get('view').showOriginPlanesForPicking(true));
  useEffect(() => () => services.get('view').showOriginPlanesForPicking(false), [services]);
  const preselected = useRef(services.get('selection').get().filter((s): s is PickItem => s.kind !== 'feature' && accept(s))).current;
  const { items } = usePicker({ kinds: ['originPlane', 'workPlane', 'face'], accept, single: true, initial: preselected.slice(0, 1) });
  const picked = items[0];

  const base: PlaneRef | null = picked && isPlane(picked) ? planeRefOf(picked) : picked ? null : (original?.base ?? null);
  const cylinder: { bodyId?: string; data: CylinderData } | null =
    picked?.kind === 'face' && picked.cylinder
      ? { bodyId: picked.bodyId, data: picked.cylinder }
      : picked
        ? null
        : originalTangent
          ? { ...(originalTangent.bodyId ? { bodyId: originalTangent.bodyId } : {}), data: originalTangent.cylinder }
          : null;

  const [offset, setOffset] = useState<number | null>(original?.offset ?? originalTangent?.offset ?? (cylinder ? 0 : 10));
  const [angle, setAngle] = useState<number>(originalTangent?.angle ?? 0);
  const [position, setPosition] = useState<number | null>(originalTangent?.position ?? 0);
  const featureId = useRef<string | null>(editId);
  // Switching between a plane and a round face: default offset 10 mm resp. 0 (on the surface).
  const mode = cylinder ? 'tangent' : 'offset';
  const lastMode = useRef(mode);
  useEffect(() => {
    if (lastMode.current !== mode && !editId) setOffset(mode === 'tangent' ? 0 : 10);
    lastMode.current = mode;
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (offset === null) return;
    let type: string;
    let next: Record<string, unknown>;
    if (cylinder) {
      if (position === null || !Number.isFinite(angle)) return;
      type = 'feature-workplane.tangent';
      next = { ...(cylinder.bodyId ? { bodyId: cylinder.bodyId } : {}), cylinder: cylinder.data, angle, position, offset } satisfies TangentPlaneParams;
    } else if (base) {
      type = 'feature-workplane.offset';
      next = { base, offset } satisfies WorkPlaneParams;
    } else return;
    const existing = featureId.current ? document.getFeature(featureId.current) : undefined;
    if (existing?.type === type) document.updateFeature(existing.id, next);
    else {
      if (existing) document.removeFeature(existing.id);
      featureId.current = document.addFeature(type, next).id;
    }
  }, [JSON.stringify(base), JSON.stringify(cylinder), offset, angle, position]); // eslint-disable-line react-hooks/exhaustive-deps

  const vertical = cylinder ? Math.abs(cylinder.data.axis[2]) > 0.999 : false;
  const ready = offset !== null && (cylinder ? position !== null && Number.isFinite(angle) : !!base);
  return (
    <DialogForm onOk={() => (commit(), onClose())} onCancel={onClose} okDisabled={!ready}>
      <Field label={t('feature-workplane.base')}>
        <span data-testid="base-plane" data-mode={mode}>
          {cylinder
            ? t(cylinder.data.convex ? 'feature-workplane.cylinderOuter' : 'feature-workplane.cylinderInner', {
                diameter: Math.round(cylinder.data.radius * 2 * 1000) / 1000,
              })
            : base
              ? t('feature-workplane.baseSelected')
              : t('feature-workplane.baseMissing')}
        </span>
      </Field>
      {cylinder && (
        <>
          <Field label={t('feature-workplane.angle')}>
            <input name="angle" type="number" step={15} value={angle} onChange={(e) => setAngle(e.target.value === '' ? NaN : Number(e.target.value))} />
          </Field>
          <p className="kit-hint">{t(vertical ? 'feature-workplane.angleHintVertical' : 'feature-workplane.angleHint')}</p>
          <Field label={t('feature-workplane.position')}>
            <LengthInput name="position" value={position ?? 0} onChange={setPosition} />
          </Field>
        </>
      )}
      <Field label={t(cylinder ? 'feature-workplane.distance' : 'feature-workplane.offset')}>
        <LengthInput name="offset" value={offset ?? 0} autoFocus={!cylinder} onChange={setOffset} />
      </Field>
    </DialogForm>
  );
}
