import { create } from 'zustand';
import type { Environment, NavigationMode } from '../core/services';

/** Transient UI state shared by shell components (not saved). */
interface UiState {
  navMode: NavigationMode | null;
  environment: Environment;
  prompt: string | null;
  statusInfo: string | null;
  notification: { text: string; key: number } | null;
  /** Bumped by `ui.refreshCommands()` so command buttons re-evaluate their state. */
  commandRevision: number;
  /** Last repeatable command, offered as "Repeat" in the marking menu. */
  lastCommand: string | null;
  setNavMode(mode: NavigationMode | null): void;
}

export const useUiState = create<UiState>()((set) => ({
  navMode: null,
  environment: 'part',
  prompt: null,
  statusInfo: null,
  notification: null,
  commandRevision: 0,
  lastCommand: null,
  setNavMode: (navMode) => set({ navMode }),
}));
