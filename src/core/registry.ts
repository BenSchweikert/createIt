import {
  EXTENSION_POINTS,
  LANGUAGES,
  type Contributions,
  type ExtensionPoint,
  type Lang,
  type ModuleManifest,
  type TranslationTable,
} from './extensions';

interface Entry<T> {
  moduleId: string;
  item: T;
}

type ItemOf<P extends ExtensionPoint> = Contributions[P][number];

/** Holds everything the loaded modules contributed. */
export class Registry {
  readonly modules: ModuleManifest[] = [];
  private readonly points = new Map<ExtensionPoint, Map<string, Entry<unknown>>>();
  private readonly translationOwners = new Map<string, string>();
  private readonly translationTables: Record<Lang, TranslationTable> = { de: {}, en: {} };

  constructor() {
    for (const point of EXTENSION_POINTS) this.points.set(point, new Map());
  }

  register(manifest: ModuleManifest): void {
    if (this.modules.some((m) => m.id === manifest.id)) {
      throw new Error(`Module "${manifest.id}" is registered twice`);
    }
    // Validate everything first so a failing module leaves no partial state.
    for (const point of EXTENSION_POINTS) {
      for (const item of (manifest.contributes[point] ?? []) as { id: string }[]) {
        const existing = this.points.get(point)!.get(item.id);
        if (existing) {
          throw new Error(
            `Duplicate ${point} id "${item.id}" in modules "${existing.moduleId}" and "${manifest.id}"`,
          );
        }
      }
    }
    for (const lang of LANGUAGES) {
      for (const key of Object.keys(manifest.translations[lang] ?? {})) {
        const owner = this.translationOwners.get(`${lang}:${key}`);
        if (owner) throw new Error(`Translation key "${key}" defined by "${owner}" and "${manifest.id}"`);
      }
    }

    for (const point of EXTENSION_POINTS) {
      const map = this.points.get(point)!;
      for (const item of (manifest.contributes[point] ?? []) as { id: string }[]) {
        map.set(item.id, { moduleId: manifest.id, item });
      }
    }
    for (const lang of LANGUAGES) {
      for (const [key, text] of Object.entries(manifest.translations[lang] ?? {})) {
        this.translationOwners.set(`${lang}:${key}`, manifest.id);
        this.translationTables[lang][key] = text;
      }
    }
    this.modules.push(manifest);
  }

  /** All items of a point, sorted by `order` where present, otherwise by registration. */
  list<P extends ExtensionPoint>(point: P): ItemOf<P>[] {
    const items = [...this.points.get(point)!.values()].map((e) => e.item as ItemOf<P>);
    return items
      .map((item, index) => ({ item, index }))
      .sort((a, b) => orderOf(a.item, a.index) - orderOf(b.item, b.index))
      .map((x) => x.item);
  }

  get<P extends ExtensionPoint>(point: P, id: string): ItemOf<P> | undefined {
    return this.points.get(point)!.get(id)?.item as ItemOf<P> | undefined;
  }

  ownerOf(point: ExtensionPoint, id: string): string | undefined {
    return this.points.get(point)!.get(id)?.moduleId;
  }

  translations(lang: Lang): TranslationTable {
    return { ...this.translationTables[lang] };
  }
}

function orderOf(item: unknown, index: number): number {
  const order = (item as { order?: unknown }).order;
  return typeof order === 'number' ? order : 10_000 + index;
}
