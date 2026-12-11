import { createStore, type StoreApi } from 'zustand/vanilla';
import type { BodyMesh, FeatureError, WorkPlaneData } from './geometry';
import type { KernelStatus } from './services';

/** Latest geometry from the worker, for display and the model browser. */
export interface GeometryState {
  status: KernelStatus;
  /** True while a regeneration is running. */
  busy: boolean;
  bodies: BodyMesh[];
  workPlanes: WorkPlaneData[];
  errors: FeatureError[];
  /** Message when the kernel failed to start or crashed. */
  failure?: string;
}

export function createGeometryStore(): StoreApi<GeometryState> {
  return createStore<GeometryState>()(() => ({ status: 'loading', busy: false, bodies: [], workPlanes: [], errors: [] }));
}
