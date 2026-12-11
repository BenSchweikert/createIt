import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Parameter } from './expr';
import type { FeatureInstance } from './geometry';

/** Origin work features shown in the model browser, as in Inventor. */
export type OriginItem = 'yz' | 'xz' | 'xy' | 'x' | 'y' | 'z' | 'center';
export const ORIGIN_ITEMS: readonly OriginItem[] = ['yz', 'xz', 'xy', 'x', 'y', 'z', 'center'];

const HISTORY_LIMIT = 100;

/** What an undo step restores. */
export interface Snapshot {
  features: FeatureInstance[];
  parameters: Parameter[];
  /** Module data saved with the part (key = module id, e.g. the drawing's sheet and dimensions). */
  data: Record<string, unknown>;
}

/**
 * The part document: name, origin visibility, user parameters and the ordered
 * feature list. Geometry is never stored; it is rebuilt from the features. Every
 * change is an undo step, except inside a transaction (one step in total).
 */
export interface DocumentState {
  name: string;
  originVisible: Record<OriginItem, boolean>;
  /** Bodies hidden in the graphics window (ids as in `BodyMesh.id`); display only, no undo step. */
  hiddenBodies: string[];
  features: FeatureInstance[];
  /** User parameters (Verwalten › Parameter). */
  parameters: Parameter[];
  data: Record<string, unknown>;
  past: Snapshot[];
  future: Snapshot[];
  /** Open transactions; changes inside them are recorded as one step. */
  transactionDepth: number;
  transactionStart: Snapshot | null;
  /** State at the last save/load, for the "unsaved changes" check. */
  saved: Snapshot;
  setOriginVisible(item: OriginItem, visible: boolean): void;
  setBodyVisible(id: string, visible: boolean): void;
  /** Appends a feature; `namePrefix` + running number gives "Quader1", "Quader2" … */
  addFeature(feature: Omit<FeatureInstance, 'id' | 'name'>, namePrefix: string): FeatureInstance;
  /** `expressions` replaces the feature's formulas when given (an empty object clears them). */
  updateFeature(id: string, params: Record<string, unknown>, expressions?: Record<string, string>): void;
  removeFeature(id: string): void;
  setSuppressed(id: string, suppressed: boolean): void;
  /** Replaces several features and/or the parameters in one change. */
  apply(next: Partial<Snapshot>): void;
  beginTransaction(): void;
  commitTransaction(): void;
  cancelTransaction(): void;
  undo(): void;
  redo(): void;
  /** Replaces the whole part (new or opened file); clears the history. */
  replace(name: string, features: FeatureInstance[], parameters?: Parameter[], data?: Record<string, unknown>): void;
  setName(name: string): void;
  markSaved(): void;
}

let idCounter = 0;
const newId = () => `f${Date.now().toString(36)}${(idCounter++).toString(36)}`;

export function nextFeatureName(features: FeatureInstance[], prefix: string): string {
  const used = new Set(features.map((f) => f.name));
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

export function createDocumentStore(name: string): StoreApi<DocumentState> {
  return createStore<DocumentState>()((set, get) => {
    const snapshot = (): Snapshot => ({ features: get().features, parameters: get().parameters, data: get().data });
    /** Applies a change, recording the previous state as an undo step. */
    const change = (next: Partial<Snapshot>) => {
      const state = get();
      if (state.transactionDepth > 0) {
        set(next);
        return;
      }
      set({ ...next, past: [...state.past, snapshot()].slice(-HISTORY_LIMIT), future: [] });
    };
    const empty: Snapshot = { features: [], parameters: [], data: {} };
    return {
      name,
      // Inventor hides the origin of a new part.
      originVisible: { yz: false, xz: false, xy: false, x: false, y: false, z: false, center: false },
      hiddenBodies: [],
      features: empty.features,
      parameters: empty.parameters,
      data: empty.data,
      past: [],
      future: [],
      transactionDepth: 0,
      transactionStart: null,
      saved: empty,
      setOriginVisible: (item, visible) => set((state) => ({ originVisible: { ...state.originVisible, [item]: visible } })),
      setBodyVisible: (id, visible) =>
        set((state) => ({ hiddenBodies: visible ? state.hiddenBodies.filter((b) => b !== id) : [...new Set([...state.hiddenBodies, id])] })),
      addFeature: (feature, namePrefix) => {
        const instance: FeatureInstance = { ...feature, id: newId(), name: nextFeatureName(get().features, namePrefix) };
        change({ features: [...get().features, instance] });
        return instance;
      },
      updateFeature: (id, params, expressions) =>
        change({
          features: get().features.map((f) => {
            if (f.id !== id) return f;
            const next = { ...f, params };
            if (expressions) {
              if (Object.keys(expressions).length > 0) next.expressions = expressions;
              else delete next.expressions;
            }
            return next;
          }),
        }),
      removeFeature: (id) => change({ features: get().features.filter((f) => f.id !== id) }),
      setSuppressed: (id, suppressed) =>
        change({ features: get().features.map((f) => (f.id === id ? { ...f, suppressed: suppressed || undefined } : f)) }),
      apply: (next) => change(next),
      beginTransaction: () => {
        const state = get();
        set({ transactionDepth: state.transactionDepth + 1, transactionStart: state.transactionDepth === 0 ? snapshot() : state.transactionStart });
      },
      commitTransaction: () => {
        const state = get();
        if (state.transactionDepth === 0) return;
        if (state.transactionDepth > 1) {
          set({ transactionDepth: state.transactionDepth - 1 });
          return;
        }
        const start = state.transactionStart!;
        const changed = start.features !== state.features || start.parameters !== state.parameters || start.data !== state.data;
        set({
          transactionDepth: 0,
          transactionStart: null,
          ...(changed ? { past: [...state.past, start].slice(-HISTORY_LIMIT), future: [] } : {}),
        });
      },
      cancelTransaction: () => {
        const state = get();
        if (state.transactionDepth === 0) return;
        set({ transactionDepth: 0, transactionStart: null, ...(state.transactionStart ?? {}) });
      },
      undo: () => {
        const state = get();
        const previous = state.past.at(-1);
        if (!previous || state.transactionDepth > 0) return;
        set({ ...previous, past: state.past.slice(0, -1), future: [snapshot(), ...state.future] });
      },
      redo: () => {
        const state = get();
        const next = state.future[0];
        if (!next || state.transactionDepth > 0) return;
        set({ ...next, future: state.future.slice(1), past: [...state.past, snapshot()] });
      },
      replace: (newName, features, parameters = [], data = {}) =>
        set({ name: newName, features, parameters, data, hiddenBodies: [], past: [], future: [], transactionDepth: 0, transactionStart: null, saved: { features, parameters, data } }),
      setName: (newName) => set({ name: newName }),
      markSaved: () => set({ saved: snapshot() }),
    };
  });
}
