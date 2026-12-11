/**
 * Conformance tests run for every module in src/modules. A new module gets
 * these checks without writing any test code.
 */
import { describe, expect, it } from 'vitest';
import { manifests } from '../../src/app/modules';
import { EXTENSION_POINTS, LANGUAGES, type ModuleManifest } from '../../src/core/extensions';
import { loadModules } from '../../src/core/loader';
import { createSettings, memoryStorage } from '../../src/core/settings';
import { buildKeymap, normalizeShortcut } from '../../src/core/shortcuts';
import { shellTranslations } from '../../src/shell/translations';
import { workerModules } from '../../src/worker/modules';
import { uiKitTranslations } from '../../src/ui-kit';

/** Collects every value of a property named `…Key` (labelKey, tooltipKey, titleKey …). */
function referencedKeys(value: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => referencedKeys(v, out));
  else if (value && typeof value === 'object') {
    for (const [prop, v] of Object.entries(value)) {
      if (/Key$/.test(prop) && typeof v === 'string') out.add(v);
      else referencedKeys(v, out);
    }
  }
  return out;
}

describe('module set', () => {
  it('finds modules', () => {
    expect(manifests.length).toBeGreaterThan(0);
  });

  it('loads every module together without skipping any', () => {
    const { skipped } = loadModules(manifests);
    expect(skipped).toEqual([]);
  });

  it('has no shortcut conflicts in the Inventor 2013 profile', () => {
    const { registry } = loadModules(manifests);
    expect(buildKeymap(registry.list('commands')).conflicts).toEqual([]);
  });

  it('builds the settings from all modules', () => {
    const { registry } = loadModules(manifests);
    const settings = createSettings(registry.list('settings'), memoryStorage());
    for (const field of settings.fields.values()) {
      if (field.optionsFrom) {
        const ids = registry.list(field.optionsFrom).map((o) => o.id);
        expect(ids, `default of ${field.key}`).toContain(field.default);
      }
    }
  });

  it('places every ribbon command in an existing tab and group', () => {
    const { registry } = loadModules(manifests);
    const tabs = new Set(registry.list('ribbonTabs').map((t) => t.id));
    for (const group of registry.list('ribbonGroups')) expect(tabs, `tab of group ${group.id}`).toContain(group.tab);
    for (const command of registry.list('commands')) {
      if (!command.ribbon) continue;
      const group = registry.get('ribbonGroups', command.ribbon.group);
      expect(group, `group of ${command.id}`).toBeDefined();
      expect(group!.tab, `tab of ${command.id}`).toBe(command.ribbon.tab);
    }
  });

  it('has a worker builder for every feature and a writer for every exporter', () => {
    const { registry } = loadModules(manifests);
    const builders = new Set(workerModules.flatMap((w) => Object.keys(w.features ?? {})));
    const writers = new Set(workerModules.flatMap((w) => Object.keys(w.exporters ?? {})));
    for (const feature of registry.list('features')) expect(builders, feature.id).toContain(feature.id);
    for (const exporter of registry.list('exporters')) expect(writers, exporter.id).toContain(exporter.id);
  });

  it('has a UI manifest for every worker module', () => {
    const ids = new Set(manifests.map((m) => m.id));
    for (const w of workerModules) expect(ids, w.id).toContain(w.id);
  });

  it('points every feature edit panel and every panel at a registered panel', () => {
    const { registry } = loadModules(manifests);
    for (const feature of registry.list('features')) {
      if (feature.editPanel) expect(registry.get('panels', feature.editPanel), feature.id).toBeDefined();
    }
  });

  it('has complete ui-kit translations', () => {
    expect(Object.keys(uiKitTranslations.de).sort()).toEqual(Object.keys(uiKitTranslations.en).sort());
  });

  it('has complete shell translations', () => {
    expect(Object.keys(shellTranslations.de).sort()).toEqual(Object.keys(shellTranslations.en).sort());
  });
});

describe.each(manifests.map((m) => [m.id, m] as [string, ModuleManifest]))('module %s', (id, manifest) => {
  it('has a kebab-case id and a semantic version', () => {
    expect(id).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
    expect(manifest.version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('only uses known extension points', () => {
    for (const point of Object.keys(manifest.contributes)) expect(EXTENSION_POINTS).toContain(point);
  });

  it('translates every text into German and English', () => {
    const de = manifest.translations.de;
    const en = manifest.translations.en;
    expect(Object.keys(de).sort()).toEqual(Object.keys(en).sort());
    for (const lang of LANGUAGES) {
      for (const [key, text] of Object.entries(manifest.translations[lang])) {
        expect(key.startsWith(`${id}.`), `key ${key} must start with "${id}."`).toBe(true);
        expect(text.trim(), `${lang}:${key}`).not.toBe('');
      }
    }
  });

  it('defines every text it references', () => {
    for (const key of referencedKeys(manifest.contributes)) {
      for (const lang of LANGUAGES) expect(manifest.translations[lang], `${lang}:${key}`).toHaveProperty([key]);
    }
  });

  it('prefixes command, ribbon group, panel, feature and exporter ids with the module id', () => {
    const c = manifest.contributes;
    for (const item of [...(c.commands ?? []), ...(c.ribbonGroups ?? []), ...(c.panels ?? []), ...(c.features ?? []), ...(c.exporters ?? [])]) {
      expect(item.id.startsWith(`${id}.`), item.id).toBe(true);
    }
  });

  it('uses valid shortcuts', () => {
    for (const command of manifest.contributes.commands ?? []) {
      if (command.shortcut) expect(() => normalizeShortcut(command.shortcut!)).not.toThrow();
    }
  });
});
