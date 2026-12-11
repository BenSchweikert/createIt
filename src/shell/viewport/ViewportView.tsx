import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { MenuEntry, PickItem, SelectionItem, Vec3 } from '../../core/services';
import { sameSelection } from '../../core/selection';
import type { CommandDef } from '../../core/extensions';
import { commandContext, readSetting, runCommand, useApp } from '../context';
import { CommandButton } from '../Ribbon';
import { useUiState } from '../uiState';
import { toPlain } from './cameraMath';
import { ViewCubeController, type CubeLabels } from './ViewCubeController';
import { ViewportController } from './ViewportController';
import { MarkingMenu } from './MarkingMenu';

declare global {
  interface Window {
    /** Read-only hooks for end-to-end tests and debugging. */
    __createit?: {
      getView(): ReturnType<typeof toPlain>;
      isAnimating(): boolean;
      viewCubePoint(dir: Vec3): { x: number; y: number } | null;
      getBodies(): { name: string; triangles: number; volume: number }[];
      getFeatures(): { id: string; type: string; name: string; params: Record<string, unknown>; expressions?: Record<string, string> }[];
      project(point: Vec3): { x: number; y: number };
      getSelection(): string[];
      kernelStatus(): string;
      isBusy(): boolean;
      getSection(): { origin: Vec3; normal: Vec3 } | null;
      /** What a click at the projection of a world point would pick. */
      pickAt(point: Vec3): PickItem | null;
    };
  }
}

function cubeLabels(t: (key: string) => string): CubeLabels {
  return {
    front: t('shell.viewcube.front'),
    back: t('shell.viewcube.back'),
    top: t('shell.viewcube.top'),
    bottom: t('shell.viewcube.bottom'),
    right: t('shell.viewcube.right'),
    left: t('shell.viewcube.left'),
  };
}

export function ViewportView({ children }: { children?: ReactNode }) {
  const app = useApp();
  const { t, i18n } = useTranslation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cubeRef = useRef<HTMLCanvasElement>(null);
  const cubeController = useRef<ViewCubeController | null>(null);
  const setNavMode = useUiState((s) => s.setNavMode);
  const environment = useUiState((s) => s.environment);
  const [ready, setReady] = useState(false);
  const [menu, setMenu] = useState<{ entries: MenuEntry[]; x: number; y: number; key: number } | null>(null);
  const overlays = app.registry.list('overlays');
  const navCommands = app.registry
    .list('commands')
    .filter((c) => c.navbar)
    .sort((a, b) => a.navbar!.order - b.navbar!.order);

  useEffect(() => {
    const viewport = new ViewportController(canvasRef.current!, {
      zoomInvert: () => readSetting(app.settings, 'input.zoomInvert', false),
      animate: () => readSetting(app.settings, 'ui.animateViews', true),
    });
    app.services.provide('view', viewport);
    const cube = new ViewCubeController(cubeRef.current!, viewport, cubeLabels(app.i18n.t.bind(app.i18n)));
    cubeController.current = cube;

    const offMode = viewport.onModeChange(() => setNavMode(viewport.getNavigationMode()));
    // Clicking an origin plane selects it (as in Inventor); clicking empty space clears the selection.
    viewport.onPick = (item, e) => {
      const selection = app.services.get('selection');
      const toggle = e.ctrlKey || e.shiftKey;
      if (!item) {
        if (!toggle) selection.set([]);
        return;
      }
      const current = selection.get();
      const has = current.some((s) => sameSelection(s, item));
      selection.set(toggle ? (has ? current.filter((s) => !sameSelection(s, item)) : [...current, item]) : [item]);
    };
    // Marking menu: "Repeat <last command>" first (top), then what the context offers.
    let opened = 0;
    const openMenu = (entries: MenuEntry[], x: number, y: number) => {
      const repeat = repeatEntry();
      const all = repeat ? [repeat, ...entries] : entries;
      if (all.length > 0) setMenu({ entries: all, x, y, key: ++opened });
    };
    const repeatEntry = (): MenuEntry | null => {
      const id = useUiState.getState().lastCommand;
      const command = id ? app.registry.get('commands', id) : undefined;
      if (!command?.ribbon) return null;
      const tab = app.registry.get('ribbonTabs', command.ribbon.tab);
      if (tab?.environment && tab.environment !== useUiState.getState().environment) return null;
      if (command.isEnabled && !command.isEnabled(commandContext(app))) return null;
      return { label: app.i18n.t('shell.menu.repeat', { name: app.i18n.t(command.labelKey) }), run: () => runCommand(app, command) };
    };
    viewport.onContextMenu = openMenu;
    // Right click in the part environment: select the item under the cursor and offer the
    // commands that apply to it (modules declare them with `contextMenu`).
    viewport.onContextPick = (item, x, y) => {
      const selection = app.services.get('selection');
      if (item && !selection.get().some((s) => sameSelection(s, item))) selection.set([item]);
      if (!item) selection.set([]);
      const kind = item?.kind ?? 'none';
      const ctx = commandContext(app);
      const applies = (c: CommandDef) => {
        const kinds = c.contextMenu!.kinds;
        if (!kinds.includes('any') && !kinds.includes(kind)) return false;
        if (c.contextMenu!.when && !c.contextMenu!.when(item)) return false;
        return !c.isEnabled || c.isEnabled(ctx);
      };
      const commands = app.registry
        .list('commands')
        .filter((c) => c.contextMenu && applies(c))
        .sort((a, b) => a.contextMenu!.order - b.contextMenu!.order);
      // Commands for the picked item first, then the view commands ('any'), divided by a line.
      const entries = commands.map((c, i) => ({
        label: app.i18n.t(c.contextMenu!.labelKey ?? c.labelKey),
        run: () => runCommand(app, c),
        separatorBefore: i > 0 && c.contextMenu!.kinds.includes('any') && !commands[i - 1]!.contextMenu!.kinds.includes('any'),
      }));
      openMenu(entries, x, y);
    };
    const syncSelection = (items: SelectionItem[]) => {
      viewport.setSelectedPlanes(items.flatMap((s) => (s.kind === 'originPlane' ? [s.id] : [])));
      viewport.setSelectedItems(items.filter((s): s is PickItem => s.kind !== 'feature'));
    };
    syncSelection(app.services.get('selection').get());
    const offSelection = app.services.get('selection').subscribe(syncSelection);
    setReady(true);
    viewport.setOriginVisibility(app.document.getState().originVisible);
    viewport.setHiddenBodies(app.document.getState().hiddenBodies);
    const offDoc = app.document.subscribe((s, prev) => {
      if (s.originVisible !== prev.originVisible) viewport.setOriginVisibility(s.originVisible);
      if (s.hiddenBodies !== prev.hiddenBodies) viewport.setHiddenBodies(s.hiddenBodies);
    });
    viewport.setBodies(app.geometry.getState().bodies);
    viewport.setWorkPlanes(app.geometry.getState().workPlanes);
    const offGeometry = app.geometry.subscribe((s, prev) => {
      if (s.workPlanes !== prev.workPlanes) viewport.setWorkPlanes(s.workPlanes);
      if (s.bodies === prev.bodies) return;
      viewport.setBodies(s.bodies);
      // Face indices refer to the old geometry.
      const selection = app.services.get('selection');
      const stale = (i: SelectionItem) => i.kind === 'face' || i.kind === 'edge';
      if (selection.get().some(stale)) selection.set(selection.get().filter((i) => !stale(i)));
    });
    window.__createit = {
      getView: () => toPlain(viewport.getView()),
      isAnimating: () => viewport.isAnimating(),
      viewCubePoint: (dir) => cube.clientPointOf(dir),
      getBodies: () =>
        app.geometry.getState().bodies.map((b) => ({ name: b.name, triangles: b.indices.length / 3, volume: b.volume })),
      kernelStatus: () => app.geometry.getState().status,
      getFeatures: () => structuredClone(app.document.getState().features),
      project: (p) => viewport.project(p),
      getSelection: () => app.services.get('selection').get().map((i) => i.kind),
      isBusy: () => app.geometry.getState().busy,
      getSection: () => viewport.getSectionPlane(),
      pickAt: (p) => {
        const s = viewport.project(p);
        return structuredClone(viewport.pick(s.x, s.y));
      },
    };
    return () => {
      offMode();
      offDoc();
      offGeometry();
      offSelection();
      setReady(false);
      cube.dispose();
      viewport.dispose();
      cubeController.current = null;
      delete window.__createit;
    };
  }, [app, setNavMode]);

  useEffect(() => {
    cubeController.current?.setLabels(cubeLabels(t));
  }, [t, i18n.language]);

  return (
    <main className={`viewport env-${environment}`}>
      <canvas ref={canvasRef} className="viewport-canvas" data-testid="viewport" />
      <div className="viewcube">
        <button
          type="button"
          className="viewcube-home"
          title={t('shell.viewcube.home')}
          aria-label={t('shell.viewcube.home')}
          onClick={() => app.services.get('view').home()}
        >
          <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={1.8}>
            <path d="M4 11l8-7 8 7M6 9.5V20h12V9.5" />
          </svg>
        </button>
        <canvas ref={cubeRef} className="viewcube-canvas" data-testid="viewcube" />
      </div>
      <div className="viewport-overlays">
        {ready && overlays.map((o) => (
          <o.component key={o.id} />
        ))}
      </div>
      {menu && <MarkingMenu key={menu.key} menu={menu} onClose={() => setMenu(null)} />}
      {children}
      {navCommands.length > 0 && (
        <nav className="navbar" aria-label="navigation">
          {navCommands.map((c) => (
            <CommandButton key={c.id} command={c} size="small" />
          ))}
        </nav>
      )}
    </main>
  );
}
