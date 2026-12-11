import type { WorkerModule } from '../kernel/types';

/** Worker parts of all modules: every `src/modules/<id>/worker.ts`. */
const found = import.meta.glob<{ default: WorkerModule }>('../modules/*/worker.ts', { eager: true });

export const workerModules: WorkerModule[] = Object.entries(found)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([path, mod]) => {
    const folder = path.split('/').at(-2);
    if (mod.default.id !== folder) {
      throw new Error(`Worker module in folder "${folder}" declares id "${mod.default.id}"`);
    }
    return mod.default;
  });
