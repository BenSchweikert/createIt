import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { resolveLanguage, type LanguageSetting } from '../core/i18n';
import { eventToShortcut } from '../core/shortcuts';
import { AppMenu } from './AppMenu';
import { runCommand, useApp, useSetting } from './context';
import { DialogHost, type OpenDialog } from './DialogHost';
import { ModelBrowser } from './ModelBrowser';
import { QuickAccess } from './QuickAccess';
import { OptionsDialog } from './OptionsDialog';
import { Ribbon } from './Ribbon';
import { StatusBar } from './StatusBar';
import { useUiState } from './uiState';
import { ViewportView } from './viewport/ViewportView';

function isTextInput(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
}

export function Shell() {
  const app = useApp();
  const { t } = useTranslation();
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const language = useSetting<LanguageSetting>('ui.language', 'auto');
  const theme = useSetting<string>('ui.theme', 'light');
  const partName = useStore(app.document, (s) => s.name);
  const dialogOpen = dialog !== null;
  const modalOpen = optionsOpen || (dialog !== null && app.registry.get('panels', dialog.panelId)?.kind === 'modal');

  useEffect(() => {
    app.services.provide('ui', {
      openOptions: () => setOptionsOpen(true),
      openDialog: (panelId, props = {}) => {
        if (!app.registry.get('panels', panelId)) throw new Error(`Unknown panel "${panelId}"`);
        setDialog({ panelId, props, key: Date.now() });
      },
      closeDialog: () => setDialog(null),
      setEnvironment: (environment) => useUiState.setState({ environment }),
      environment: () => useUiState.getState().environment,
      setPrompt: (prompt) => useUiState.setState({ prompt }),
      refreshCommands: () => useUiState.setState((s) => ({ commandRevision: s.commandRevision + 1 })),
      setStatusInfo: (statusInfo) => useUiState.setState({ statusInfo }),
      notify: (text) => useUiState.setState({ notification: { text, key: Date.now() } }),
    });
  }, [app]);

  // Commands may depend on the bodies (fillet is off when there are only mesh bodies).
  useEffect(
    () => app.geometry.subscribe((s, prev) => s.bodies !== prev.bodies && useUiState.setState((u) => ({ commandRevision: u.commandRevision + 1 }))),
    [app],
  );

  useEffect(() => {
    const lang = resolveLanguage(language, navigator.language);
    void app.i18n.changeLanguage(lang);
    document.documentElement.lang = lang;
  }, [app, language]);

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const applyTheme = () => {
      root.dataset.theme = theme === 'system' ? (media.matches ? 'dark' : 'light') : String(theme);
    };
    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [theme]);

  useEffect(() => {
    document.title = `${partName} – ${t('shell.title')}`;
  }, [partName, t]);

  // Global shortcuts (Inventor 2013 profile). Modal dialogs and text fields keep their keys.
  useEffect(() => {
    if (modalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || isTextInput(e.target)) return;
      if (e.key === 'Escape') {
        // An open dialog takes Esc itself (DialogHost).
        if (!dialogOpen && app.services.has('view')) app.services.get('view').escape();
        return;
      }
      const shortcut = eventToShortcut(e);
      const commandId = shortcut ? app.keymap.bindings.get(shortcut) : undefined;
      const command = commandId ? app.registry.get('commands', commandId) : undefined;
      if (!command) return;
      e.preventDefault(); // F5 must not reload the page
      runCommand(app, command);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [app, modalOpen, dialogOpen]);

  return (
    <div className="app">
      <header className="titlebar">
        <AppMenu />
        <QuickAccess />
        <span className="app-name">{t('shell.title')}</span>
        <span className="doc-name">{partName}</span>
      </header>
      <Ribbon />
      <div className="workspace">
        <ModelBrowser />
        <ViewportView>{dialog && <DialogHost dialog={dialog} onClose={() => setDialog(null)} />}</ViewportView>
      </div>
      <StatusBar />
      {optionsOpen && <OptionsDialog onClose={() => setOptionsOpen(false)} />}
    </div>
  );
}
