import { createContext, useContext, type ReactNode } from 'react';
import { useStore } from 'zustand';
import type { i18n } from 'i18next';
import type { StoreApi } from 'zustand/vanilla';
import type { Registry } from '../core/registry';
import type { Services } from '../core/services';
import type { Settings, SettingValue } from '../core/settings';
import type { DocumentState } from '../core/document';
import type { Keymap } from '../core/shortcuts';
import type { SkippedModule } from '../core/loader';
import type { CommandContext, CommandDef } from '../core/extensions';
import { useUiState } from './uiState';
import type { GeometryState } from '../core/geometryStore';

export interface AppContextValue {
  registry: Registry;
  services: Services;
  settings: Settings;
  document: StoreApi<DocumentState>;
  geometry: StoreApi<GeometryState>;
  i18n: i18n;
  keymap: Keymap;
  skipped: SkippedModule[];
  /** Created once; also provided to module components through ModuleContext. */
  commandContext: CommandContext;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ value, children }: { value: AppContextValue; children: ReactNode }) {
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const app = useContext(AppContext);
  if (!app) throw new Error('useApp outside AppProvider');
  return app;
}

/**
 * Reads a setting reactively. The fallback applies when the module that defines
 * the key is not loaded, so the shell keeps working with any module set.
 */
export function useSetting<T extends SettingValue>(key: string, fallback: T): T {
  const { settings } = useApp();
  return useStore(settings.store, (s) => (s.values[key] as T | undefined) ?? fallback);
}

export function readSetting<T extends SettingValue>(settings: Settings, key: string, fallback: T): T {
  return (settings.store.getState().values[key] as T | undefined) ?? fallback;
}

export function commandContext(app: AppContextValue): CommandContext {
  return app.commandContext;
}

/** Runs a command if it is enabled and remembers it for "Repeat" in the marking menu. */
export function runCommand(app: AppContextValue, command: CommandDef): void {
  const ctx = commandContext(app);
  if (command.isEnabled && !command.isEnabled(ctx)) return;
  if (command.ribbon && command.repeatable !== false) useUiState.setState({ lastCommand: command.id });
  // As in Inventor, any other command ends Pan/Zoom/Orbit (navigation bar commands keep it).
  if (!command.navbar && ctx.services.has('view')) ctx.services.get('view').setNavigationMode(null);
  command.run(ctx);
}
