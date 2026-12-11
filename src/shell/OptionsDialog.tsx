import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import type { SettingsFieldDef } from '../core/extensions';
import type { SettingValue, SettingsValues } from '../core/settings';
import { formatAngle, formatLength, parseAngle, parseLength, type AngleUnit, type LengthUnit } from '../core/units';
import { useApp } from './context';

/**
 * Application options, generated from the settings groups that modules register.
 * Changes stay in a draft until OK or Apply.
 */
export function OptionsDialog({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const { t } = useTranslation();
  const groups = app.settings.groups;
  const committed = useStore(app.settings.store, (s) => s.values);
  const [active, setActive] = useState(groups[0]?.id);
  const [draft, setDraft] = useState<SettingsValues>(() => ({ ...committed }));
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => dialogRef.current?.focus(), []);

  const changed = useMemo(() => {
    const out: SettingsValues = {};
    for (const [key, value] of Object.entries(draft)) if (committed[key] !== value) out[key] = value;
    return out;
  }, [draft, committed]);

  const update = (key: string, value: SettingValue | null) => {
    setInvalid((prev) => {
      const next = new Set(prev);
      if (value === null || !app.settings.validate(key, value)) next.add(key);
      else next.delete(key);
      return next;
    });
    if (value !== null) setDraft((d) => ({ ...d, [key]: value }));
  };

  const apply = () => {
    if (invalid.size > 0) return false;
    const failed = app.settings.setMany(changed);
    setInvalid(new Set(failed));
    return failed.length === 0;
  };

  const exportSettings = () => {
    const url = URL.createObjectURL(new Blob([app.settings.exportJson()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'createit-settings.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const importSettings = async (file: File) => {
    const report = app.settings.importJson(await file.text());
    setDraft({ ...app.settings.store.getState().values });
    setInvalid(new Set());
    setMessage(t('shell.options.importReport', { applied: report.applied.length, rejected: report.rejected.length }));
  };

  const resetDefaults = () => {
    const defaults: SettingsValues = {};
    for (const [key, field] of app.settings.fields) if (field.type !== 'secret') defaults[key] = field.default;
    setDraft((d) => ({ ...d, ...defaults }));
    setInvalid(new Set());
  };

  const group = groups.find((g) => g.id === active);

  return (
    <div className="dialog-backdrop">
      <div
        ref={dialogRef}
        className="dialog options-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="options-title"
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
        }}
      >
        <div className="dialog-title" id="options-title">
          {t('shell.options.title')}
        </div>
        <div className="options-body">
          <div className="options-tabs" role="tablist" aria-orientation="vertical">
            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                role="tab"
                aria-selected={g.id === active}
                data-settings-group={g.id}
                className={g.id === active ? 'active' : ''}
                onClick={() => setActive(g.id)}
              >
                {t(g.labelKey)}
              </button>
            ))}
          </div>
          <div className="options-fields" role="tabpanel">
            {!group && <p>{t('shell.options.empty')}</p>}
            {group?.fields.map((field) => (
              <label key={field.key} className={`field${invalid.has(field.key) ? ' invalid' : ''}`}>
                <span className="field-label">{t(field.labelKey)}</span>
                <FieldInput field={field} value={draft[field.key]!} draft={draft} onChange={(v) => update(field.key, v)} />
                {invalid.has(field.key) && <span className="field-error">{t('shell.options.invalid')}</span>}
              </label>
            ))}
          </div>
        </div>
        {message && <div className="dialog-message">{message}</div>}
        <div className="dialog-buttons">
          <button type="button" onClick={exportSettings}>
            {t('shell.options.export')}
          </button>
          <button type="button" onClick={() => fileInput.current?.click()}>
            {t('shell.options.import')}
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void importSettings(file);
              e.target.value = '';
            }}
          />
          <button type="button" onClick={resetDefaults}>
            {t('shell.options.reset')}
          </button>
          <span className="spacer" />
          <button type="button" className="primary" data-testid="options-ok" onClick={() => apply() && onClose()}>
            {t('shell.options.ok')}
          </button>
          <button type="button" onClick={onClose}>
            {t('shell.options.cancel')}
          </button>
          <button type="button" disabled={Object.keys(changed).length === 0} onClick={apply}>
            {t('shell.options.apply')}
          </button>
        </div>
      </div>
    </div>
  );
}

interface FieldProps {
  field: SettingsFieldDef;
  value: SettingValue;
  draft: SettingsValues;
  /** `null` marks the current text as unparsable. */
  onChange: (value: SettingValue | null) => void;
}

function FieldInput({ field, value, draft, onChange }: FieldProps) {
  const { t } = useTranslation();
  const { registry } = useApp();
  const id = `setting-${field.key}`;
  switch (field.type) {
    case 'boolean':
      return <input id={id} name={field.key} type="checkbox" checked={value === true} onChange={(e) => onChange(e.target.checked)} />;
    case 'enum': {
      const options =
        field.options?.map((o) => ({ value: o.value, label: t(o.labelKey) })) ??
        (field.optionsFrom
          ? registry
              .list(field.optionsFrom)
              .map((o) => ({ value: o.id, label: 'name' in o ? o.name : t(o.labelKey) }))
          : []);
      return (
        <select id={id} name={field.key} value={String(value)} onChange={(e) => onChange(e.target.value)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      );
    }
    case 'number':
      return field.quantity ? (
        <QuantityInput field={field} value={value as number} draft={draft} onChange={onChange} />
      ) : (
        <input
          id={id}
          name={field.key}
          type="number"
          value={String(value)}
          min={field.min}
          max={field.max}
          step={field.step ?? 1}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
        />
      );
    case 'string':
    case 'secret':
      return (
        <input
          id={id}
          name={field.key}
          type={field.type === 'secret' ? 'password' : 'text'}
          autoComplete="off"
          value={String(value)}
          onChange={(e) => onChange(e.target.value)}
        />
      );
  }
}

/** Length (stored in mm) or angle (stored in degrees), shown in the drafted unit. */
function QuantityInput({ field, value, draft, onChange }: Omit<FieldProps, 'value'> & { value: number }) {
  const { i18n } = useTranslation();
  const lengthUnit = (draft['units.length'] as LengthUnit | undefined) ?? 'mm';
  const angleUnit = (draft['units.angle'] as AngleUnit | undefined) ?? 'deg';
  const precision = (draft['units.precision'] as number | undefined) ?? 2;
  const format = () =>
    field.quantity === 'length'
      ? formatLength(value, lengthUnit, precision, i18n.language)
      : formatAngle((value * Math.PI) / 180, angleUnit, precision, i18n.language);
  const [text, setText] = useState(format);
  useEffect(() => setText(format()), [value, lengthUnit, angleUnit, precision, i18n.language]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = () => {
    if (field.quantity === 'length') {
      onChange(parseLength(text, lengthUnit));
    } else {
      const rad = parseAngle(text, angleUnit);
      onChange(rad === null ? null : (rad * 180) / Math.PI);
    }
  };
  return (
    <input
      id={`setting-${field.key}`}
      name={field.key}
      type="text"
      inputMode="decimal"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
    />
  );
}
