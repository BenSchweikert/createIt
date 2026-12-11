import { z, type ZodType } from 'zod';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { SettingValue, SettingsApi, SettingsFieldDef, SettingsGroupDef } from './extensions';

export type { SettingValue, SettingsApi };

export type SettingsValues = Record<string, SettingValue>;

/** Where settings live. The app uses browser storage; tests use memory. */
export interface SettingsStorage {
  load(): Record<string, unknown> | null;
  save(values: Record<string, unknown>): void;
}

export interface SettingsState {
  values: SettingsValues;
}

export interface ImportReport {
  applied: string[];
  rejected: string[];
}

export interface Settings extends SettingsApi {
  readonly store: StoreApi<SettingsState>;
  readonly fields: ReadonlyMap<string, SettingsFieldDef>;
  readonly groups: readonly SettingsGroupDef[];
  /** Applies all values or none. Returns the keys that failed validation. */
  setMany(values: SettingsValues): string[];
  validate(key: string, value: unknown): boolean;
  resetToDefaults(): void;
  /** JSON of all values except secrets (API keys never leave the browser). */
  exportJson(): string;
  importJson(json: string): ImportReport;
}

export function schemaFor(field: SettingsFieldDef): ZodType {
  switch (field.type) {
    case 'boolean':
      return z.boolean();
    case 'number': {
      let s = z.number().finite();
      if (field.min !== undefined) s = s.min(field.min);
      if (field.max !== undefined) s = s.max(field.max);
      return s;
    }
    case 'enum':
      return field.options ? z.enum(field.options.map((o) => o.value) as [string, ...string[]]) : z.string().min(1);
    case 'string':
    case 'secret':
      return z.string();
  }
}

export function createSettings(groups: SettingsGroupDef[], storage?: SettingsStorage): Settings {
  const fields = new Map<string, SettingsFieldDef>();
  const schemas = new Map<string, ZodType>();
  for (const group of groups) {
    for (const field of group.fields) {
      if (fields.has(field.key)) throw new Error(`Settings key "${field.key}" is defined twice`);
      const schema = schemaFor(field);
      if (!schema.safeParse(field.default).success) {
        throw new Error(`Default of settings key "${field.key}" is invalid`);
      }
      fields.set(field.key, field);
      schemas.set(field.key, schema);
    }
  }

  const defaults: SettingsValues = {};
  for (const [key, field] of fields) defaults[key] = field.default;

  // Unknown keys from newer versions or disabled modules are kept untouched.
  const preserved: Record<string, unknown> = {};
  const initial: SettingsValues = { ...defaults };
  const stored = safeLoad(storage);
  for (const [key, value] of Object.entries(stored ?? {})) {
    if (!fields.has(key)) preserved[key] = value;
    else if (schemas.get(key)!.safeParse(value).success) initial[key] = value as SettingValue;
  }

  const store = createStore<SettingsState>()(() => ({ values: initial }));

  const persist = () => safeSave(storage, { ...preserved, ...store.getState().values });

  const validate = (key: string, value: unknown) => schemas.get(key)?.safeParse(value).success ?? false;

  const setMany = (values: SettingsValues): string[] => {
    const failed = Object.entries(values)
      .filter(([key, value]) => !validate(key, value))
      .map(([key]) => key);
    if (failed.length > 0) return failed;
    store.setState({ values: { ...store.getState().values, ...values } });
    persist();
    return [];
  };

  return {
    store,
    fields,
    groups,
    validate,
    setMany,
    get: <T extends SettingValue = SettingValue>(key: string): T => {
      if (!fields.has(key)) throw new Error(`Unknown settings key "${key}"`);
      return store.getState().values[key] as T;
    },
    set: (key, value) => setMany({ [key]: value }).length === 0,
    subscribe: (listener) => store.subscribe((next, prev) => next.values !== prev.values && listener()),
    resetToDefaults: () => {
      store.setState({ values: { ...defaults } });
      persist();
    },
    exportJson: () => {
      const values = store.getState().values;
      const out: Record<string, SettingValue> = {};
      for (const [key, field] of fields) if (field.type !== 'secret') out[key] = values[key]!;
      return JSON.stringify({ format: 'createit-settings', version: 1, values: out }, null, 2);
    },
    importJson: (json) => {
      const report: ImportReport = { applied: [], rejected: [] };
      let parsed: unknown;
      try {
        parsed = JSON.parse(json);
      } catch {
        return { applied: [], rejected: ['<invalid json>'] };
      }
      const values = (parsed as { values?: unknown })?.values;
      if (!values || typeof values !== 'object') return { applied: [], rejected: ['<missing values>'] };
      const accepted: SettingsValues = {};
      for (const [key, value] of Object.entries(values)) {
        if (fields.get(key)?.type !== 'secret' && validate(key, value)) {
          accepted[key] = value as SettingValue;
          report.applied.push(key);
        } else report.rejected.push(key);
      }
      setMany(accepted);
      return report;
    },
  };
}

function safeLoad(storage?: SettingsStorage): Record<string, unknown> | null {
  try {
    return storage?.load() ?? null;
  } catch {
    return null;
  }
}

function safeSave(storage: SettingsStorage | undefined, values: Record<string, unknown>): void {
  try {
    storage?.save(values);
  } catch {
    // Storage can be unavailable (private window); settings then last for the session.
  }
}

export function memoryStorage(initial: Record<string, unknown> | null = null): SettingsStorage & {
  data: Record<string, unknown> | null;
} {
  const s = {
    data: initial,
    load: () => s.data,
    save: (v: Record<string, unknown>) => {
      s.data = v;
    },
  };
  return s;
}
