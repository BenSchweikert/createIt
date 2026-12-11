import type { ModuleManifest } from './extensions';
import { Registry } from './registry';

export interface SkippedModule {
  id: string;
  reason: 'disabled' | 'experimental' | 'missing-dependency' | 'dependency-cycle';
  detail?: string;
}

export interface LoadOptions {
  /** Module ids switched off by the user. */
  disabled?: string[];
  /** Experimental module ids switched on by the user. */
  enabledExperimental?: string[];
}

export interface LoadResult {
  registry: Registry;
  loaded: string[];
  skipped: SkippedModule[];
}

/**
 * Registers modules in dependency order. Modules whose dependencies are missing,
 * disabled or cyclic are skipped instead of breaking the application.
 */
export function loadModules(manifests: ModuleManifest[], options: LoadOptions = {}): LoadResult {
  const registry = new Registry();
  const skipped: SkippedModule[] = [];
  const byId = new Map<string, ModuleManifest>();

  for (const m of manifests) {
    if (byId.has(m.id)) throw new Error(`Two modules use the id "${m.id}"`);
    byId.set(m.id, m);
  }

  const candidates = new Map<string, ModuleManifest>();
  for (const m of manifests) {
    if (options.disabled?.includes(m.id)) skipped.push({ id: m.id, reason: 'disabled' });
    else if (m.experimental && !options.enabledExperimental?.includes(m.id))
      skipped.push({ id: m.id, reason: 'experimental' });
    else candidates.set(m.id, m);
  }

  // Drop modules whose dependencies are not available, repeatedly (transitively).
  let changed = true;
  while (changed) {
    changed = false;
    for (const m of candidates.values()) {
      const missing = (m.requires ?? []).filter((dep) => !candidates.has(dep));
      if (missing.length > 0) {
        candidates.delete(m.id);
        skipped.push({ id: m.id, reason: 'missing-dependency', detail: missing.join(', ') });
        changed = true;
      }
    }
  }

  // Topological order (Kahn), stable by the given manifest order.
  const loaded: string[] = [];
  const done = new Set<string>();
  let progress = true;
  while (progress) {
    progress = false;
    for (const m of candidates.values()) {
      if (done.has(m.id)) continue;
      if ((m.requires ?? []).every((dep) => done.has(dep))) {
        registry.register(m);
        done.add(m.id);
        loaded.push(m.id);
        progress = true;
      }
    }
  }
  for (const m of candidates.values()) {
    if (!done.has(m.id)) skipped.push({ id: m.id, reason: 'dependency-cycle', detail: (m.requires ?? []).join(', ') });
  }

  return { registry, loaded, skipped };
}
