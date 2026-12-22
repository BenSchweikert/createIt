/**
 * Geometry worker: hosts OpenCascade and the worker parts of all modules, so
 * modeling never blocks the user interface.
 */
import wasmUrl from 'replicad-opencascadejs/wasm?url';
import manifoldUrl from 'manifold-3d/manifold.wasm?url';
import type { WorkerMethods, WorkerRequest, WorkerResponse } from '../core/workerProtocol';
import { createOcctKernel } from '../kernel/occt/OcctKernel';
import { GeometryEngine } from './engine';
import { workerModules } from './modules';

/** The worker global, typed without pulling the WebWorker lib into the DOM build. */
const scope = self as unknown as {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};

const engine = createOcctKernel(wasmUrl, manifoldUrl).then((kernel) => new GeometryEngine(kernel, workerModules));

/** Transfers typed-array buffers instead of copying them. */
function transferables(value: unknown, out: Transferable[] = []): Transferable[] {
  if (ArrayBuffer.isView(value)) out.push(value.buffer as ArrayBuffer);
  else if (Array.isArray(value)) value.forEach((v) => transferables(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => transferables(v, out));
  return [...new Set(out)];
}

async function handle(request: WorkerRequest): Promise<unknown> {
  const e = await engine;
  switch (request.method) {
    case 'ready':
      return { kernel: e.kernelName } satisfies WorkerMethods['ready']['result'];
    case 'regenerate': {
      const [features, display] = request.args as WorkerMethods['regenerate']['args'];
      return e.regenerate(features, display);
    }
    case 'export': {
      const [exportRequest] = request.args as WorkerMethods['export']['args'];
      return e.export(exportRequest);
    }
    case 'measure': {
      const [refs] = request.args as WorkerMethods['measure']['args'];
      return e.measure(refs);
    }
    case 'project': {
      const [projectionRequest] = request.args as WorkerMethods['project']['args'];
      return e.project(projectionRequest);
    }
    case 'interference': {
      const [bodyIds] = request.args as WorkerMethods['interference']['args'];
      return e.interference(bodyIds);
    }
  }
}

scope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  let response: WorkerResponse;
  try {
    const result = await handle(request);
    response = { id: request.id, ok: true, result };
    scope.postMessage(response, transferables(result));
  } catch (error) {
    response = { id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) };
    scope.postMessage(response);
  }
};
