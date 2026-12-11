import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type PanelProps, type PickItem } from '@core/api';
import { DialogForm, Field, LengthInput, useDialogTransaction, usePicker, useShowAsSelection } from '@ui/kit';
import type { ShellParams } from './params';

type Face = Extract<PickItem, { kind: 'face' }>;
const isFace = (i: PickItem): i is Face => i.kind === 'face';

/** Shell: faces to remove (open), wall thickness inwards. */
export function ShellDialog({ props, onClose }: PanelProps) {
  const { services } = useModule();
  const { t } = useTranslation();
  const document = services.get('document');
  const editId = typeof props.featureId === 'string' ? props.featureId : null;
  const params = useRef(editId ? (document.getFeature(editId)?.params as ShellParams | undefined) : undefined).current;
  const commit = useDialogTransaction(() => editId && document.setSuppressed(editId, true));
  const preselected = useRef(editId ? [] : services.get('selection').get().filter((s): s is Face => s.kind === 'face')).current;
  const { items } = usePicker({ kinds: ['face'], accept: isFace, initial: preselected });
  useShowAsSelection(items);
  const [thickness, setThickness] = useState<number | null>(params?.thickness ?? 2);
  const [error, setError] = useState<string | null>(null);

  const ok = () => {
    if (thickness === null) return;
    const body = items[0]?.bodyId ?? params?.body ?? document.listFeatures().find((f) => !f.suppressed && f.type !== 'sketch-core.sketch')?.id;
    if (!body) return setError(t('feature-shell.noBody'));
    const faces = items.length > 0 ? items.filter((f) => f.bodyId === body).map((f) => f.center) : (params?.faces ?? []);
    const next: ShellParams = { body, faces, thickness };
    if (editId) {
      document.updateFeature(editId, next);
      document.setSuppressed(editId, false);
    } else document.addFeature('feature-shell.shell', next);
    commit();
    onClose();
  };

  return (
    <DialogForm onOk={ok} onCancel={onClose} okDisabled={thickness === null} error={error}>
      <Field label={t('feature-shell.remove')}>
        <span data-testid="face-count">{t('feature-shell.faceCount', { count: items.length || params?.faces.length || 0 })}</span>
      </Field>
      <Field label={t('feature-shell.thickness')}>
        <LengthInput name="thickness" value={thickness ?? 2} positive autoFocus onChange={setThickness} />
      </Field>
      <p className="kit-hint">{t('feature-shell.hint')}</p>
    </DialogForm>
  );
}
