import type { i18n } from 'i18next';
import type { StoreApi } from 'zustand/vanilla';
import type { DocumentState } from '../core/document';
import { evaluateLength, evaluateParameters, type Quantity } from '../core/expr';
import { parseProject, serializeProject } from '../core/projectFile';
import type { Registry } from '../core/registry';
import type { DocumentService } from '../core/services';

/** Document access for modules: validates parameters against the feature's schema. */
export function createDocumentService(document: StoreApi<DocumentState>, registry: Registry, i18n: i18n): DocumentService {
  const definition = (type: string) => {
    const def = registry.get('features', type);
    if (!def) throw new Error(`Unknown feature type "${type}"`);
    return def;
  };
  const state = () => document.getState();
  const listeners = new Set<(values: Map<string, Quantity>) => void>();
  const builtins = new Map<string, Quantity>();
  const values = () => evaluateParameters(state().parameters, builtins).values;

  /** Formulas behind feature parameters with these values; failures per feature name. */
  const reevaluate = (lookupValues: Map<string, Quantity>) => {
    const lookup = (n: string) => lookupValues.get(n);
    const failures = new Map<string, string>();
    const features = state().features.map((f) => {
      if (!f.expressions) return f;
      const params = { ...f.params };
      let changed = false;
      for (const [key, formula] of Object.entries(f.expressions)) {
        try {
          const value = evaluateLength(formula, { lookup, defaultUnit: 'mm' });
          if (params[key] !== value) (params[key] = value), (changed = true);
        } catch (error) {
          failures.set(f.name, (error as Error).message);
        }
      }
      return changed ? { ...f, params } : f;
    });
    const changed = features.some((f, i) => f !== state().features[i]);
    return { features: changed ? features : null, failures };
  };

  const service: DocumentService = {
    partName: () => state().name,
    listFeatures: () => state().features,
    getFeature: (id) => state().features.find((f) => f.id === id),
    addFeature: (type, params, expressions) => {
      const def = definition(type);
      const parsed = def.params.parse(params) as Record<string, unknown>;
      return state().addFeature(
        { type, version: def.version, params: parsed, ...(expressions && Object.keys(expressions).length > 0 ? { expressions } : {}) },
        i18n.t(def.namePrefixKey),
      );
    },
    updateFeature: (id, params, expressions) => {
      const feature = state().features.find((f) => f.id === id);
      if (!feature) throw new Error(`Unknown feature "${id}"`);
      const parsed = definition(feature.type).params.parse(params) as Record<string, unknown>;
      state().updateFeature(id, parsed, expressions);
    },
    removeFeature: (id) => state().removeFeature(id),
    setSuppressed: (id, suppressed) => state().setSuppressed(id, suppressed),
    getData: (key) => state().data[key],
    setData: (key, value) => {
      const data = { ...state().data };
      if (value === undefined) delete data[key];
      else data[key] = value;
      state().apply({ data });
    },
    isBodyVisible: (id) => !state().hiddenBodies.includes(id),
    setBodyVisible: (id, visible) => state().setBodyVisible(id, visible),
    subscribe: (listener) =>
      document.subscribe((next, previous) => {
        if (next.features !== previous.features || next.parameters !== previous.parameters || next.data !== previous.data) listener();
      }),
    transaction: () => {
      state().beginTransaction();
      let open = true;
      return {
        commit: () => {
          if (open) state().commitTransaction();
          open = false;
        },
        cancel: () => {
          if (open) state().cancelTransaction();
          open = false;
        },
      };
    },
    undo: () => state().undo(),
    redo: () => state().redo(),
    canUndo: () => state().past.length > 0 && state().transactionDepth === 0,
    canRedo: () => state().future.length > 0 && state().transactionDepth === 0,
    parameters: () => state().parameters,
    parameterValues: values,
    evaluateLength: (text, defaultUnit) => evaluateLength(text, { lookup: (n) => values().get(n), defaultUnit }),
    onParametersChanged: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    builtinParameters: () => builtins,
    setBuiltinParameter: (name, value) => {
      const old = builtins.get(name);
      if (old && old.value === value.value && old.length === value.length) return;
      builtins.set(name, value);
      const all = values();
      const { features } = reevaluate(all);
      const tx = service.transaction();
      // Features whose formula fails keep their last value (shown as before).
      if (features) state().apply({ features });
      for (const listener of listeners) listener(all);
      tx.commit();
    },
    setParameters: (parameters) => {
      const result = evaluateParameters(parameters, builtins);
      if (result.errors.size > 0) return result.errors;
      const tx = service.transaction();
      try {
        state().apply({ parameters });
        // Re-evaluate the formulas behind feature parameters (lengths in mm).
        const { features, failures } = reevaluate(result.values);
        if (failures.size > 0) {
          tx.cancel();
          return failures;
        }
        if (features) state().apply({ features });
        for (const listener of listeners) listener(result.values);
        tx.commit();
        return new Map();
      } catch (error) {
        tx.cancel();
        return new Map([['', (error as Error).message]]);
      }
    },
    serialize: () => serializeProject(state().name, state().features, state().parameters, state().data),
    readPart: (json) => {
      const project = parseProject(json, (type) => registry.get('features', type));
      if (project.unknownTypes.length > 0) throw new Error(`unknown-features:${project.unknownTypes.join(', ')}`);
      return { name: project.name, features: project.features };
    },
    load: (json, name) => {
      const project = parseProject(json, (type) => registry.get('features', type));
      state().replace(name ?? project.name, project.features, project.parameters, project.data);
      // Built-in values (print clearance) may differ on this machine: follow them (feature formulas
      // and, through the listeners, sketch dimensions), then start a fresh history.
      const all = values();
      const { features } = reevaluate(all);
      const tx = service.transaction();
      if (features) state().apply({ features });
      for (const listener of listeners) listener(all);
      tx.commit();
      const loaded = state();
      if (loaded.features !== project.features) loaded.replace(loaded.name, loaded.features, loaded.parameters, loaded.data);
    },
    reset: () => state().replace(i18n.t('shell.part.defaultName'), []),
    isDirty: () => state().features !== state().saved.features || state().parameters !== state().saved.parameters || state().data !== state().saved.data,
    markSaved: () => state().markSaved(),
    setName: (name) => state().setName(name),
  };
  return service;
}
