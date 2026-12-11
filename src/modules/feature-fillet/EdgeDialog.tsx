import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type PanelProps, type PickItem } from '@core/api';
import { DialogForm, Field, LengthInput, useDialogTransaction, usePicker, useShowAsSelection } from '@ui/kit';

type Edge = Extract<PickItem, { kind: 'edge' }>;
const isEdge = (i: PickItem): i is Edge => i.kind === 'edge';

/** Fillet or chamfer: pick edges in the graphics window, set radius or distance. */
function EdgeDialog({ kind, props, onClose }: PanelProps & { kind: 'fillet' | 'chamfer' }) {
  const { services } = useModule();
  const { t } = useTranslation();
  const document = services.get('document');
  const valueKey = kind === 'fillet' ? 'radius' : 'distance';
  const editId = typeof props.featureId === 'string' ? props.featureId : null;
  const params = useRef(editId ? (document.getFeature(editId)?.params as { body: string; edges: number[][]; [k: string]: unknown } | undefined) : undefined).current;
  const preselected = useRef(editId ? [] : services.get('selection').get().filter((s): s is Edge => s.kind === 'edge')).current;
  // While editing, the feature is suppressed so its original edges can be picked again.
  const commit = useDialogTransaction(() => editId && document.setSuppressed(editId, true));
  const { items } = usePicker({ kinds: ['edge'], accept: isEdge, initial: preselected });
  useShowAsSelection(items);
  const [value, setValue] = useState<number | null>((params?.[valueKey] as number | undefined) ?? (kind === 'fillet' ? 2 : 1));
  const [error, setError] = useState<string | null>(null);
  const kept = items.length === 0 && params ? params.edges.length : 0;

  const ok = () => {
    if (value === null) return;
    const body = items[0]?.bodyId ?? params?.body;
    const edges = items.length > 0 ? items.filter((e) => e.bodyId === body).map((e) => e.mid) : (params?.edges ?? []);
    if (!body || edges.length === 0) return setError(t('feature-fillet.noEdges'));
    const next = { body, edges, [valueKey]: value };
    if (editId) {
      document.updateFeature(editId, next);
      document.setSuppressed(editId, false);
    } else {
      document.addFeature(`feature-fillet.${kind}`, next);
    }
    commit();
    onClose();
  };

  return (
    <DialogForm onOk={ok} onCancel={onClose} okDisabled={value === null} error={error}>
      <Field label={t('feature-fillet.edges')}>
        <span data-testid="edge-count">
          {kept > 0 ? t('feature-fillet.keptEdges', { count: kept }) : t('feature-fillet.edgeCount', { count: items.length })}
        </span>
      </Field>
      <Field label={t(`feature-fillet.${valueKey}`)}>
        <LengthInput name={valueKey} value={value ?? 1} positive autoFocus onChange={setValue} />
      </Field>
      <p className="kit-hint">{t('feature-fillet.hint')}</p>
    </DialogForm>
  );
}

export const FilletDialog = (p: PanelProps) => <EdgeDialog kind="fillet" {...p} />;
export const ChamferDialog = (p: PanelProps) => <EdgeDialog kind="chamfer" {...p} />;
