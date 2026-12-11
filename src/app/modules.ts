import type { ModuleManifest } from '../core/extensions';

/**
 * Every folder in src/modules with an index.ts is a module. There is no central
 * list to maintain: adding a folder adds the module.
 */
const found = import.meta.glob<{ default: ModuleManifest }>('../modules/*/index.ts', { eager: true });

export const manifests: ModuleManifest[] = Object.entries(found)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([path, mod]) => {
    const folder = path.split('/').at(-2);
    if (mod.default.id !== folder) {
      throw new Error(`Module in folder "${folder}" declares id "${mod.default.id}"; both must match`);
    }
    return mod.default;
  });
