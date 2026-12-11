import { createStore } from 'zustand/vanilla';
import type { SelectionItem, SelectionService } from './services';

/** Selection shared by the model browser, the graphics window and commands. */
export function createSelectionService(): SelectionService {
  const store = createStore<{ items: SelectionItem[] }>()(() => ({ items: [] }));
  return {
    get: () => store.getState().items,
    set: (items) => store.setState({ items }),
    subscribe: (listener) => store.subscribe((state) => listener(state.items)),
  };
}

/** Whether two selection items refer to the same thing. */
export function sameSelection(a: SelectionItem, b: SelectionItem): boolean {
  switch (a.kind) {
    case 'face':
      return b.kind === 'face' && a.bodyId === b.bodyId && a.face === b.face;
    case 'edge':
      return b.kind === 'edge' && a.bodyId === b.bodyId && a.edge === b.edge;
    case 'workPlane':
      return b.kind === 'workPlane' && a.featureId === b.featureId;
    default:
      return a.kind === b.kind && a.id === (b as { id: string }).id;
  }
}
