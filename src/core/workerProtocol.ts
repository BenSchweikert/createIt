import type { ExportRequest, ExportResult, FeatureInstance, InterferenceResult, MeasureRef, MeasureResult, ProjectionRequest, ProjectionResult, RegenerateResult, TessellationOptions } from './geometry';

/** Methods the geometry worker offers, with their arguments and results. */
export interface WorkerMethods {
  ready: { args: []; result: { kernel: string } };
  regenerate: { args: [features: FeatureInstance[], display: TessellationOptions]; result: RegenerateResult };
  export: { args: [request: ExportRequest]; result: ExportResult };
  measure: { args: [refs: MeasureRef[]]; result: MeasureResult };
  project: { args: [request: ProjectionRequest]; result: ProjectionResult };
  interference: { args: [bodyIds: string[] | null]; result: InterferenceResult };
}

export type WorkerMethod = keyof WorkerMethods;

export interface WorkerRequest<M extends WorkerMethod = WorkerMethod> {
  id: number;
  method: M;
  args: WorkerMethods[M]['args'];
}

export type WorkerResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string };
