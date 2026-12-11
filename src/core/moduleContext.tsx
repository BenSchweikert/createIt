import { createContext, useContext } from 'react';
import type { CommandContext } from './extensions';

/**
 * What a module's React component (dialog, panel) can use: the same services,
 * settings and contributions a command gets. The shell provides it.
 */
export const ModuleContext = createContext<CommandContext | null>(null);

export function useModule(): CommandContext {
  const ctx = useContext(ModuleContext);
  if (!ctx) throw new Error('useModule outside ModuleContext');
  return ctx;
}
