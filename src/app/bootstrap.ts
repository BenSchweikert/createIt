import { createDocumentStore } from '../core/document';
import { createGeometryStore } from '../core/geometryStore';
import { createI18n, resolveLanguage, type LanguageSetting } from '../core/i18n';
import { loadModules } from '../core/loader';
import { createSelectionService } from '../core/selection';
import { Services } from '../core/services';
import { createSettings, type SettingsStorage } from '../core/settings';
import { buildKeymap } from '../core/shortcuts';
import type { AppContextValue } from '../shell/context';
import { shellTranslations } from '../shell/translations';
import { uiKitTranslations } from '../ui-kit';
import { startAutosave } from './autosave';
import { createDocumentService } from './documentService';
import { createKernelClient } from './kernelClient';
import { manifests } from './modules';

const SETTINGS_KEY = 'createit.settings.v1';
const DISABLED_MODULES_KEY = 'createit.modules.disabled';

function localStorageSettings(key: string): SettingsStorage {
  return {
    load: () => {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    },
    save: (values) => localStorage.setItem(key, JSON.stringify(values)),
  };
}

function readDisabledModules(): string[] {
  try {
    const raw = localStorage.getItem(DISABLED_MODULES_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function bootstrap(): Promise<AppContextValue> {
  const { registry, skipped } = loadModules(manifests, { disabled: readDisabledModules() });
  if (skipped.length > 0) console.warn('createIt: modules not loaded', skipped);

  const settings = createSettings(registry.list('settings'), localStorageSettings(SETTINGS_KEY));
  const languageSetting = (settings.store.getState().values['ui.language'] as LanguageSetting | undefined) ?? 'auto';
  const i18n = await createI18n(
    {
      de: { ...shellTranslations.de, ...uiKitTranslations.de, ...registry.translations('de') },
      en: { ...shellTranslations.en, ...uiKitTranslations.en, ...registry.translations('en') },
    },
    resolveLanguage(languageSetting, navigator.language),
  );

  const keymap = buildKeymap(registry.list('commands'));
  if (keymap.conflicts.length > 0) console.warn('createIt: shortcut conflicts', keymap.conflicts);

  const document = createDocumentStore(i18n.t('shell.part.defaultName'));
  const geometry = createGeometryStore();
  const services = new Services();
  const documentService = createDocumentService(document, registry, i18n);
  services.provide('document', documentService);
  const worker = new Worker(new URL('../worker/kernel.worker.ts', import.meta.url), { type: 'module' });
  services.provide('kernel', createKernelClient(worker, document, geometry));
  services.provide('selection', createSelectionService());

  const commandContext = { services, settings, contributions: registry };
  for (const module of registry.modules) {
    module.activate?.({
      ...commandContext,
      provide: (id, service) => services.provide(id, service),
      t: (key, values) => i18n.t(key, values ?? {}),
    });
  }

  await startAutosave(documentService);

  return {
    registry,
    services,
    settings,
    document,
    geometry,
    i18n,
    keymap,
    skipped,
    commandContext,
  };
}
