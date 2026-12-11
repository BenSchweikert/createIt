/**
 * createIt project file (`.cit.json`): the feature list, not the geometry.
 * Older feature versions are migrated with the feature's `migrate` functions;
 * unknown feature types are kept so a file is never damaged by a missing module.
 */
import type { FeatureDef } from './extensions';
import { PARAMETER_NAME, type Parameter } from './expr';
import type { FeatureInstance } from './geometry';

export const PROJECT_FORMAT = 'createit-part';
export const PROJECT_VERSION = 1;

export interface ProjectFile {
  format: typeof PROJECT_FORMAT;
  version: number;
  units: 'mm';
  name: string;
  /** User parameters; optional for files written before parameters existed. */
  parameters?: Parameter[];
  features: FeatureInstance[];
  /** Module data (key = module id); kept as is, also for modules this build does not have. */
  data?: Record<string, unknown>;
}

export function serializeProject(name: string, features: FeatureInstance[], parameters: Parameter[] = [], data: Record<string, unknown> = {}): string {
  const file: ProjectFile = {
    format: PROJECT_FORMAT,
    version: PROJECT_VERSION,
    units: 'mm',
    name,
    parameters,
    features,
    ...(Object.keys(data).length > 0 ? { data } : {}),
  };
  return JSON.stringify(file, null, 2);
}

export interface ParsedProject {
  name: string;
  features: FeatureInstance[];
  parameters: Parameter[];
  data: Record<string, unknown>;
  /** Feature types no loaded module knows. */
  unknownTypes: string[];
}

export function parseProject(json: string, featureDef: (type: string) => FeatureDef | undefined): ParsedProject {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('not-json');
  }
  const file = data as Partial<ProjectFile>;
  if (file?.format !== PROJECT_FORMAT || !Array.isArray(file.features)) throw new Error('not-a-project');
  if (typeof file.version !== 'number' || file.version > PROJECT_VERSION) throw new Error('newer-version');

  const unknownTypes = new Set<string>();
  const features = file.features.map((raw) => {
    const f = raw as FeatureInstance;
    if (typeof f?.id !== 'string' || typeof f.type !== 'string' || typeof f.name !== 'string') throw new Error('invalid-feature');
    const def = featureDef(f.type);
    if (!def) {
      unknownTypes.add(f.type);
      return f;
    }
    let params: unknown = f.params;
    let version = typeof f.version === 'number' ? f.version : 1;
    while (version < def.version) {
      const step = def.migrate?.[version];
      if (!step) throw new Error(`no-migration:${f.type}@${version}`);
      params = step(params);
      version++;
    }
    if (version > def.version) throw new Error(`newer-feature:${f.type}`);
    const parsed = def.params.safeParse(params);
    if (!parsed.success) throw new Error(`invalid-params:${f.name}`);
    return { ...f, version, params: parsed.data as Record<string, unknown> };
  });
  const parameters = (Array.isArray(file.parameters) ? file.parameters : []).map((p) => {
    if (!PARAMETER_NAME.test(p?.name ?? '') || typeof p.expression !== 'string' || !['mm', 'deg', 'ul'].includes(p.unit)) {
      throw new Error(`invalid-parameter:${String(p?.name)}`);
    }
    return { name: p.name, unit: p.unit, expression: p.expression, ...(typeof p.comment === 'string' ? { comment: p.comment } : {}) };
  });
  const moduleData = file.data && typeof file.data === 'object' && !Array.isArray(file.data) ? file.data : {};
  return { name: typeof file.name === 'string' && file.name ? file.name : 'Part', features, parameters, data: moduleData, unknownTypes: [...unknownTypes] };
}
