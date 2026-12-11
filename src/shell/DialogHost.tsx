import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from './context';

export interface OpenDialog {
  panelId: string;
  props: Record<string, unknown>;
  /** Changes on every open, so reopening resets the component state. */
  key: number;
}

/**
 * Frame for module dialogs. Floating dialogs sit at the top left of the graphics
 * window like Inventor's feature dialogs, so the model stays visible and navigable.
 */
export function DialogHost({ dialog, onClose }: { dialog: OpenDialog; onClose: () => void }) {
  const { registry } = useApp();
  const { t } = useTranslation();
  const panel = registry.get('panels', dialog.panelId);
  const ref = useRef<HTMLDivElement>(null);

  // Esc cancels the dialog wherever the focus is, as in Inventor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // Focus the first field unless the component already focused one.
  useEffect(() => {
    if (!ref.current?.contains(document.activeElement)) {
      ref.current?.querySelector<HTMLElement>('input, select, button[type="submit"]')?.focus();
    }
  }, [dialog.key]);

  if (!panel) return null;
  const Component = panel.component;
  const frame = (
    <div
      ref={ref}
      className={`dialog module-dialog ${panel.kind === 'modal' ? '' : 'floating'}${panel.size === 'large' ? ' large' : ''}`}
      role="dialog"
      aria-labelledby={`${panel.id}-title`}
      data-panel={panel.id}
    >
      <div className="dialog-title" id={`${panel.id}-title`}>
        <span>{t(panel.titleKey)}</span>
        <button type="button" className="dialog-close" aria-label={t('shell.dialog.close')} onClick={onClose}>
          ×
        </button>
      </div>
      <div className="dialog-content">
        <Component key={dialog.key} props={dialog.props} onClose={onClose} />
      </div>
    </div>
  );
  return panel.kind === 'modal' ? <div className="dialog-backdrop">{frame}</div> : frame;
}
