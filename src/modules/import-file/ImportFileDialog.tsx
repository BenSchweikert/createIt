import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useModule, type FeatureOperation, type PanelProps } from '@core/api';
import { DialogForm, Field, OperationPicker, useDialogTransaction } from '@ui/kit';
import type { ImportParams } from './params';

/** Edits an imported body: unit of an STL file and the operation. */
export function ImportFileDialog({ props, onClose }: PanelProps) {
  const { services } = useModule();
  const { t } = useTranslation();
  const document = services.get('document');
  const id = String(props.featureId);
  const original = useRef(document.getFeature(id)?.params as ImportParams | undefined).current;
  const commit = useDialogTransaction();
  const [unit, setUnit] = useState<ImportParams['unit']>(original?.unit ?? 'mm');
  const [operation, setOperation] = useState<FeatureOperation>(original?.operation ?? 'newBody');
  if (!original) return null;
  const update = (next: Partial<ImportParams>) => document.updateFeature(id, { ...original, unit, operation, ...next });
  return (
    <DialogForm onOk={() => (commit(), onClose())} onCancel={onClose}>
      <Field label={t('import-file.file')}>
        <span data-testid="import-file-name">{original.fileName}</span>
      </Field>
      {original.format === 'stl' && (
        <Field label={t('import-file.unit')}>
          <select
            name="unit"
            value={unit}
            onChange={(e) => {
              const next = e.target.value as ImportParams['unit'];
              setUnit(next);
              update({ unit: next });
            }}
          >
            {(['mm', 'cm', 'm', 'in'] as const).map((u) => (
              <option key={u} value={u}>
                {t(`import-file.unit.${u}`)}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label={t('uikit.operation')}>
        <OperationPicker
          value={operation}
          onChange={(op) => {
            setOperation(op);
            update({ operation: op });
          }}
        />
      </Field>
      <p className="kit-hint">{t(original.format === 'stl' ? 'import-file.stlHint' : 'import-file.stepHint')}</p>
    </DialogForm>
  );
}
