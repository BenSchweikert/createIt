import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type PanelProps, type PickItem, type PlaneRef } from '@core/api';
import { DialogForm, Field, planeRefOf, useDialogTransaction, usePicker, useSelectedFeatures } from '@ui/kit';
import type { MirrorParams } from './params';

const NO_TOOL = new Set(['sketch-core.sketch', 'feature-workplane.offset', 'feature-mirror.mirror']);
const isPlane = (i: PickItem): i is PickItem => i.kind === 'originPlane' || i.kind === 'workPlane' || (i.kind === 'face' && !!i.plane);

/** Mirror features (selected in the browser) or the whole body across a picked plane. */
export function MirrorDialog({ props, onClose }: PanelProps) {
  const { services } = useModule();
  const { t } = useTranslation();
  const document = services.get('document');
  const editId = typeof props.featureId === 'string' ? props.featureId : null;
  const original = useRef(editId ? (document.getFeature(editId)?.params as MirrorParams | undefined) : undefined).current;
  const commit = useDialogTransaction(() => services.get('view').showOriginPlanesForPicking(true));
  useEffect(() => () => services.get('view').showOriginPlanesForPicking(false), [services]);
  const selected = useSelectedFeatures((type) => NO_TOOL.has(type));
  const features = editId && selected.length === 0 ? (original?.features ?? []) : selected;
  const { items } = usePicker({ kinds: ['originPlane', 'workPlane', 'face'], accept: isPlane, single: true });
  const plane: PlaneRef | null = items[0] ? planeRefOf(items[0]) : (original?.plane ?? null);
  const [mode, setMode] = useState<MirrorParams['mode']>(original?.mode ?? 'features');
  const featureId = useRef<string | null>(editId);
  const ready = !!plane && (mode === 'body' || features.length > 0);

  useEffect(() => {
    if (!ready) return;
    const next: MirrorParams = { mode, features: mode === 'body' ? [] : features, plane: plane! };
    if (featureId.current && document.getFeature(featureId.current)) document.updateFeature(featureId.current, next);
    else featureId.current = document.addFeature('feature-mirror.mirror', next).id;
  }, [ready, mode, features.join(), JSON.stringify(plane)]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <DialogForm onOk={() => (commit(), onClose())} onCancel={onClose} okDisabled={!ready}>
      <Field label={t('feature-mirror.source')}>
        <select name="mode" value={mode} onChange={(e) => setMode(e.target.value as MirrorParams['mode'])}>
          <option value="features">{t('feature-mirror.mode.features')}</option>
          <option value="body">{t('feature-mirror.mode.body')}</option>
        </select>
      </Field>
      {mode === 'features' && (
        <Field label={t('feature-mirror.features')}>
          <span data-testid="feature-count">{t('feature-mirror.featureCount', { count: features.length })}</span>
        </Field>
      )}
      <Field label={t('feature-mirror.plane')}>
        <span data-testid="mirror-plane">{plane ? t('feature-mirror.planeSelected') : t('feature-mirror.planeMissing')}</span>
      </Field>
      <p className="kit-hint">{t('feature-mirror.hint')}</p>
    </DialogForm>
  );
}
