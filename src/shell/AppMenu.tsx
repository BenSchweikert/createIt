import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { APP_VERSION, SOURCE_URL } from './buildInfo';
import { useApp } from './context';
import { Icon } from './Icon';
import { useCommandRunner } from './Ribbon';

/** The createIt button at the top left, like Inventor's application menu. */
export function AppMenu() {
  const { registry } = useApp();
  const { t } = useTranslation();
  const run = useCommandRunner();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const commands = registry
    .list('commands')
    .filter((c) => c.appMenu)
    .sort((a, b) => a.appMenu!.order - b.appMenu!.order);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="app-menu" ref={ref}>
      <button
        type="button"
        className="app-logo"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t('shell.appMenu')}
        title={t('shell.appMenu')}
        onClick={() => setOpen(!open)}
      >
        cI
      </button>
      {open && (
        <div className="app-menu-list" role="menu">
          {commands.map((c) => (
            <button
              key={c.id}
              type="button"
              role="menuitem"
              data-command={c.id}
              onClick={() => {
                setOpen(false);
                run(c);
              }}
            >
              <Icon svg={c.icon} size={20} />
              {t(c.labelKey)}
            </button>
          ))}
          <div className="app-menu-about" data-testid="app-about">
            createIt {APP_VERSION} · AGPL-3.0
            <span>
              <a href={SOURCE_URL} target="_blank" rel="noreferrer" data-testid="app-source">
                {t('shell.about.source')}
              </a>
              {' · '}
              <a href={`${import.meta.env.BASE_URL}third-party-licenses.txt`} target="_blank" rel="noreferrer">
                {t('shell.about.licenses')}
              </a>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
