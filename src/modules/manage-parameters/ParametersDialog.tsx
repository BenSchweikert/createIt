import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { evaluateParameters, useModule, type PanelProps, type Parameter, type ParameterUnit } from '@core/api';
import { useFormatLength } from '@ui/kit';

const UNITS: ParameterUnit[] = ['mm', 'deg', 'ul'];

/** User parameter table (Inventor: Verwalten › Parameter); OK applies all changes as one undo step. */
export function ParametersDialog({ onClose }: PanelProps) {
  const { services } = useModule();
  const { t, i18n } = useTranslation();
  const formatLength = useFormatLength();
  const document = services.get('document');
  const [rows, setRows] = useState<Parameter[]>(() => document.parameters().map((p) => ({ ...p })));
  const [errors, setErrors] = useState<Map<string, string>>(new Map());
  const builtins = document.builtinParameters();
  const preview = useMemo(() => evaluateParameters(rows, builtins), [rows, builtins]);

  const update = (i: number, patch: Partial<Parameter>) => setRows((r) => r.map((row, k) => (k === i ? { ...row, ...patch } : row)));
  const add = () => {
    let n = rows.length + 1;
    while (rows.some((r) => r.name === `${t('manage-parameters.newName')}${n}`)) n++;
    setRows([...rows, { name: `${t('manage-parameters.newName')}${n}`, unit: 'mm', expression: '10' }]);
  };
  const ok = () => {
    const result = document.setParameters(rows);
    if (result.size > 0) return setErrors(result);
    onClose();
  };

  return (
    <div className="kit-form parameters-dialog">
      <div className="kit-fields">
        <table className="param-table">
          <thead>
            <tr>
              <th>{t('manage-parameters.name')}</th>
              <th>{t('manage-parameters.unit')}</th>
              <th>{t('manage-parameters.expression')}</th>
              <th>{t('manage-parameters.value')}</th>
              <th>{t('manage-parameters.comment')}</th>
              <th aria-label={t('manage-parameters.delete')} />
            </tr>
          </thead>
          <tbody>
            {[...builtins].map(([name, value]) => (
              <tr key={`builtin-${name}`} className="builtin" data-parameter={name}>
                <td>{name}</td>
                <td>{t(`manage-parameters.unit.${value.length ? 'mm' : 'ul'}`)}</td>
                <td className="muted">{t('manage-parameters.builtin')}</td>
                <td className="param-value">{value.length ? formatLength(value.value) : value.value.toLocaleString(i18n.language)}</td>
                <td className="muted">{t(`manage-parameters.builtin.${name}`, { defaultValue: '' })}</td>
                <td />
              </tr>
            ))}
            {rows.map((row, i) => {
              const value = preview.values.get(row.name);
              const error = preview.errors.get(row.name) ?? errors.get(row.name);
              return (
                <tr key={i} className={error ? 'invalid' : undefined} data-parameter={row.name}>
                  <td>
                    <input name={`name-${i}`} value={row.name} onChange={(e) => update(i, { name: e.target.value })} />
                  </td>
                  <td>
                    <select name={`unit-${i}`} value={row.unit} onChange={(e) => update(i, { unit: e.target.value as ParameterUnit })}>
                      {UNITS.map((u) => (
                        <option key={u} value={u}>
                          {t(`manage-parameters.unit.${u}`)}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input name={`expression-${i}`} value={row.expression} onChange={(e) => update(i, { expression: e.target.value })} />
                  </td>
                  <td className="param-value" title={error}>
                    {error
                      ? `⚠ ${error}`
                      : value
                        ? row.unit === 'mm'
                          ? formatLength(value.value)
                          : value.value.toLocaleString(i18n.language, { maximumFractionDigits: 4 }) + (row.unit === 'deg' ? '°' : '')
                        : ''}
                  </td>
                  <td>
                    <input name={`comment-${i}`} value={row.comment ?? ''} onChange={(e) => update(i, { comment: e.target.value || undefined })} />
                  </td>
                  <td>
                    <button type="button" className="row-delete" aria-label={t('manage-parameters.delete')} onClick={() => setRows(rows.filter((_, k) => k !== i))}>
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {rows.length === 0 && <p className="kit-hint">{t('manage-parameters.empty')}</p>}
        <div>
          <button type="button" className="add-row" data-testid="add-parameter" onClick={add}>
            {t('manage-parameters.add')}
          </button>
        </div>
        {errors.get('') && <div className="kit-error">{errors.get('')}</div>}
        {errors.size > 0 && !errors.get('') && <div className="kit-error">{t('manage-parameters.failed', { names: [...errors.keys()].join(', ') })}</div>}
      </div>
      <div className="kit-buttons">
        <button type="button" className="primary" data-testid="dialog-ok" disabled={preview.errors.size > 0} onClick={ok}>
          {t('uikit.ok')}
        </button>
        <button type="button" onClick={onClose}>
          {t('uikit.cancel')}
        </button>
      </div>
    </div>
  );
}
