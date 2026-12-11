import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { resolvePlaneRef, useModule, type PanelProps, type PickItem, type Vec3 } from '@core/api';
import { DialogForm, Field, LengthInput, planeRefOf, usePicker } from '@ui/kit';

const isPlane = (i: PickItem): i is PickItem => i.kind === 'originPlane' || i.kind === 'workPlane' || (i.kind === 'face' && !!i.plane);

/** Plane of the section: picked plane moved by `offset` along its normal; `flip` keeps the other side. */
export function sectionOf(plane: { origin: Vec3; normal: Vec3 }, offset: number, flip: boolean): { origin: Vec3; normal: Vec3 } {
  const n = plane.normal;
  const origin: Vec3 = [plane.origin[0] + n[0] * offset, plane.origin[1] + n[1] * offset, plane.origin[2] + n[2] * offset];
  // Default: cut away the side the normal points to, so a face's own material stays visible.
  const s = flip ? 1 : -1;
  return { origin, normal: [n[0] * s, n[1] * s, n[2] * s] };
}

/**
 * Half section view (Inventor: Ansicht › Halbschnittansicht): pick a plane, move it, and
 * the part is shown cut there. Only the display changes; the model stays as it is.
 */
export function SectionDialog({ onClose }: PanelProps) {
  const { services } = useModule();
  const { t } = useTranslation();
  const view = services.get('view');
  const kernel = services.get('kernel');
  const before = useRef(view.getSectionPlane()).current;
  const preselected = useRef(services.get('selection').get().filter((s): s is PickItem => s.kind !== 'feature' && isPlane(s))).current;
  const { items } = usePicker({ kinds: ['originPlane', 'workPlane', 'face'], accept: isPlane, single: true, initial: preselected.slice(0, 1) });
  const [offset, setOffset] = useState<number | null>(0);
  const [flip, setFlip] = useState(false);
  const committed = useRef(false);

  useEffect(() => {
    view.showOriginPlanesForPicking(true);
    return () => {
      view.showOriginPlanesForPicking(false);
      if (!committed.current) view.setSectionPlane(before);
    };
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  const ref = items[0] ? planeRefOf(items[0]) : null;
  useEffect(() => {
    if (!ref || offset === null) return;
    try {
      view.setSectionPlane(sectionOf(resolvePlaneRef(ref, (id) => kernel.workPlane(id)), offset, flip));
    } catch {
      view.setSectionPlane(null);
    }
  }, [JSON.stringify(ref), offset, flip]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <DialogForm
      onOk={() => {
        committed.current = true;
        onClose();
      }}
      onCancel={onClose}
      okDisabled={!ref || offset === null}
    >
      <Field label={t('view-section.plane')}>
        <span data-testid="section-plane">{ref ? t('view-section.planeSelected') : t('view-section.planeMissing')}</span>
      </Field>
      <Field label={t('view-section.offset')}>
        <LengthInput name="offset" value={offset ?? 0} onChange={setOffset} />
      </Field>
      <Field label={t('view-section.flip')}>
        <input type="checkbox" name="flip" checked={flip} onChange={(e) => setFlip(e.target.checked)} />
      </Field>
      <p className="kit-hint">{t('view-section.hint')}</p>
    </DialogForm>
  );
}
