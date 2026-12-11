import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CommandDef } from '../core/extensions';
import { commandContext, runCommand, useApp } from './context';
import { Icon } from './Icon';
import { useUiState } from './uiState';

export function useCommandRunner() {
  const app = useApp();
  return (command: CommandDef) => runCommand(app, command);
}

export function useShortcutOf() {
  const { keymap } = useApp();
  return (commandId: string) => [...keymap.bindings].find(([, id]) => id === commandId)?.[0];
}

export function CommandButton({ command, size }: { command: CommandDef; size: 'large' | 'small' | 'icon' }) {
  const { t } = useTranslation();
  const run = useCommandRunner();
  const shortcutOf = useShortcutOf();
  const navMode = useUiState((s) => s.navMode);
  const app = useApp();
  const shortcut = shortcutOf(command.id);
  useUiState((s) => s.environment); // re-evaluate isEnabled when the environment changes
  useUiState((s) => s.commandRevision);
  const ctx = commandContext(app);
  const enabled = !command.isEnabled || command.isEnabled(ctx);
  const label = t(command.labelKey);
  const tooltip = [command.tooltipKey ? t(command.tooltipKey) : label, shortcut && t('shell.shortcut', { key: shortcut })]
    .filter(Boolean)
    .join('\n');
  const toggles = command.toggleMode !== undefined || command.isActive !== undefined;
  const active = (command.toggleMode !== undefined && command.toggleMode === navMode) || (enabled && !!command.isActive?.(ctx));
  return (
    <button
      type="button"
      className={`cmd cmd-${size}${active ? ' active' : ''}`}
      title={tooltip}
      aria-label={size === 'icon' ? label : undefined}
      aria-pressed={toggles ? active : undefined}
      data-command={command.id}
      disabled={!enabled}
      onClick={() => run(command)}
    >
      <Icon svg={command.icon} size={size === 'large' ? 32 : 18} />
      {size === 'icon' ? null : <span className="cmd-label">{label}</span>}
    </button>
  );
}

export function Ribbon() {
  const { registry } = useApp();
  const { t } = useTranslation();
  const environment = useUiState((s) => s.environment);
  const allTabs = registry.list('ribbonTabs');
  const partTabs = allTabs.filter((tab) => tab.environment === 'part');
  const sketchTabs = allTabs.filter((tab) => tab.environment === 'sketch');
  // In a sketch Inventor shows the sketch tab first and keeps the part tabs.
  const tabs = environment === 'sketch' ? [...sketchTabs, ...partTabs] : partTabs;
  const [active, setActive] = useState(tabs[0]?.id);
  useEffect(() => {
    setActive(environment === 'sketch' ? (sketchTabs[0]?.id ?? partTabs[0]?.id) : partTabs[0]?.id);
  }, [environment]); // eslint-disable-line react-hooks/exhaustive-deps
  const commands = registry.list('commands').filter((c) => c.ribbon?.tab === active);
  const groups = registry
    .list('ribbonGroups')
    .filter((g) => g.tab === active)
    .map((group) => ({
      group,
      commands: commands
        .filter((c) => c.ribbon!.group === group.id)
        .sort((a, b) => (a.ribbon!.order ?? 0) - (b.ribbon!.order ?? 0)),
    }))
    .filter((g) => g.commands.length > 0);

  return (
    <div className="ribbon">
      <div className="ribbon-tabs" role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={tab.id === active}
            data-tab={tab.id}
            className={`ribbon-tab${tab.id === active ? ' active' : ''}`}
            onClick={() => setActive(tab.id)}
          >
            {t(tab.labelKey)}
          </button>
        ))}
      </div>
      <div className="ribbon-panel" role="tabpanel">
        {groups.length === 0 && <div className="ribbon-empty">{t('shell.ribbon.empty')}</div>}
        {groups.map(({ group, commands: groupCommands }) => {
          const large = groupCommands.filter((c) => (c.ribbon!.size ?? 'large') === 'large');
          const small = groupCommands.filter((c) => c.ribbon!.size === 'small');
          const icons = groupCommands.filter((c) => c.ribbon!.size === 'icon');
          return (
            <section key={group.id} className="ribbon-group" data-group={group.id}>
              <div className="ribbon-group-body">
                {large.map((c) => (
                  <CommandButton key={c.id} command={c} size="large" />
                ))}
                {/* Small commands in columns of three (a wrapping flex column would not widen the group). */}
                {Array.from({ length: Math.ceil(small.length / 3) }, (_, i) => small.slice(i * 3, i * 3 + 3)).map((column) => (
                  <div key={column[0]!.id} className="ribbon-small-stack">
                    {column.map((c) => (
                      <CommandButton key={c.id} command={c} size="small" />
                    ))}
                  </div>
                ))}
                {icons.length > 0 && (
                  <div className="ribbon-icon-grid">
                    {icons.map((c) => (
                      <CommandButton key={c.id} command={c} size="icon" />
                    ))}
                  </div>
                )}
              </div>
              <div className="ribbon-group-label">{t(group.labelKey)}</div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
