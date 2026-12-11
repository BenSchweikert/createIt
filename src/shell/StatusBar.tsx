import { useTranslation } from 'react-i18next';
import { useStore } from 'zustand';
import { useEffect } from 'react';
import { useApp, useSetting } from './context';
import { useUiState } from './uiState';

export function StatusBar() {
  const { t } = useTranslation();
  const { skipped, geometry } = useApp();
  const kernel = useStore(geometry, (s) => s);
  const navMode = useUiState((s) => s.navMode);
  const prompt = useUiState((s) => s.prompt);
  const statusInfo = useUiState((s) => s.statusInfo);
  const notification = useUiState((s) => s.notification);
  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(() => useUiState.setState({ notification: null }), 5000);
    return () => clearTimeout(timer);
  }, [notification]);
  const unit = useSetting('units.length', 'mm');
  return (
    <footer className="statusbar">
      <span data-testid="status-hint">{navMode ? t(`shell.status.nav.${navMode}`) : (prompt ?? t('shell.status.ready'))}</span>
      {kernel.status === 'loading' && <span data-testid="kernel-status">{t('shell.status.kernelLoading')}</span>}
      {kernel.status === 'error' && (
        <span className="status-warning" data-testid="kernel-status">
          {t('shell.status.kernelError', { message: kernel.failure ?? '' })}
        </span>
      )}
      {kernel.status === 'ready' && kernel.busy && <span>{t('shell.status.busy')}</span>}
      {skipped.length > 0 && (
        <span className="status-warning">{t('shell.status.skipped', { list: skipped.map((s) => s.id).join(', ') })}</span>
      )}
      {notification && (
        <span className="status-notification" role="status" data-testid="notification">
          {notification.text}
        </span>
      )}
      {statusInfo && (
        <span className="status-info" data-testid="status-info">
          {statusInfo}
        </span>
      )}
      <span className="status-right" data-testid="status-unit">
        {unit}
      </span>
    </footer>
  );
}
