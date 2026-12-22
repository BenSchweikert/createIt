import type { StoreApi } from 'zustand/vanilla';
import type { DocumentState } from '../core/document';
import type { FeatureInstance, RegenerateResult, TessellationOptions } from '../core/geometry';
import type { GeometryState } from '../core/geometryStore';
import type { KernelService } from '../core/services';
import type { WorkerMethod, WorkerMethods, WorkerResponse } from '../core/workerProtocol';

/** Tessellation for the graphics window; export uses its own, finer settings. */
const DISPLAY_TESSELLATION: TessellationOptions = { chordTolerance: 0.02, angularTolerance: 8 };

/**
 * Talks to the geometry worker. Regenerates whenever the feature list changes;
 * changes that arrive while a run is busy are coalesced into one follow-up run.
 */
export function createKernelClient(
  worker: Worker,
  document: StoreApi<DocumentState>,
  geometry: StoreApi<GeometryState>,
): KernelService {
  let nextId = 1;
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

  worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
    const response = event.data;
    const entry = pending.get(response.id);
    if (!entry) return;
    pending.delete(response.id);
    if (response.ok) entry.resolve(response.result);
    else entry.reject(new Error(response.error));
  };
  worker.onerror = (event) => {
    const message = event.message || 'Geometry worker failed to start';
    geometry.setState({ status: 'error', busy: false, failure: message });
    for (const entry of pending.values()) entry.reject(new Error(message));
    pending.clear();
  };

  function call<M extends WorkerMethod>(method: M, ...args: WorkerMethods[M]['args']): Promise<WorkerMethods[M]['result']> {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      worker.postMessage({ id, method, args });
    });
  }

  call('ready').then(
    () => geometry.setState({ status: 'ready' }),
    (error: Error) => geometry.setState({ status: 'error', failure: error.message }),
  );

  let computedFor: FeatureInstance[] | null = null;
  let lastResult: RegenerateResult = { bodies: [], workPlanes: [], errors: [], duration: 0 };
  let chain: Promise<RegenerateResult> = Promise.resolve(lastResult);

  const schedule = () => {
    chain = chain.then(async () => {
      const features = document.getState().features;
      if (features === computedFor) return lastResult; // already up to date
      geometry.setState({ busy: true });
      try {
        lastResult = await call('regenerate', features, DISPLAY_TESSELLATION);
        computedFor = features;
        if (document.getState().features === features) {
          geometry.setState({ bodies: lastResult.bodies, workPlanes: lastResult.workPlanes, errors: lastResult.errors, busy: false });
        }
      } catch (error) {
        geometry.setState({ busy: false, failure: (error as Error).message });
      }
      return lastResult;
    });
    return chain;
  };

  document.subscribe((state, previous) => {
    if (state.features !== previous.features) void schedule();
  });

  return {
    status: () => geometry.getState().status,
    regenerated: () => schedule(),
    bodies: () => geometry.getState().bodies.map((b) => ({ id: b.id, name: b.name, ...(b.mesh ? { mesh: true } : {}) })),
    workPlane: (featureId) => geometry.getState().workPlanes.find((w) => w.featureId === featureId)?.plane ?? null,
    onRegenerated: (listener) => geometry.subscribe((s, prev) => s.workPlanes !== prev.workPlanes && listener()),
    export: async (request) => {
      await schedule();
      return call('export', request);
    },
    measure: async (refs) => {
      await schedule();
      return call('measure', refs);
    },
    project: async (request) => {
      await schedule();
      return call('project', request);
    },
    interference: async (bodyIds) => {
      await schedule();
      return call('interference', bodyIds ?? null);
    },
  };
}
