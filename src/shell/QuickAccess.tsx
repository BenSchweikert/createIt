import { useEffect, useReducer } from 'react';
import { useTranslation } from 'react-i18next';
import { commandContext, useApp } from './context';
import { Icon } from './Icon';
import { useCommandRunner, useShortcutOf } from './Ribbon';
import { useUiState } from './uiState';

/** Quick access toolbar in the title bar (New, Open, Save, Undo, Redo), as in Inventor. */
export function QuickAccess() {
  const app = useApp();
  const { t } = useTranslation();
  const run = useCommandRunner();
  const shortcutOf = useShortcutOf();
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  useUiState((s) => s.environment);
  // Enabled states (undo/redo) follow the document.
  useEffect(() => app.document.subscribe(rerender), [app]);
  const commands = app.registry
    .list('commands')
    .filter((c) => c.quickAccess)
    .sort((a, b) => a.quickAccess!.order - b.quickAccess!.order);
  return (
    <div className="quick-access" role="toolbar">
      {commands.map((c) => {
        const shortcut = shortcutOf(c.id);
        const label = t(c.labelKey);
        return (
          <button
            key={c.id}
            type="button"
            data-command={c.id}
            title={shortcut ? `${label} (${shortcut})` : label}
            aria-label={label}
            disabled={!!c.isEnabled && !c.isEnabled(commandContext(app))}
            onClick={() => run(c)}
          >
            <Icon svg={c.icon} size={16} />
          </button>
        );
      })}
    </div>
  );
}
