import { defineModule, type CommandContext, type CommandDef, type NavigationMode } from '@core/api';

const hasView = ({ services }: CommandContext) => services.has('view');

function modeCommand(mode: NavigationMode, shortcut: string, icon: string, order: number): CommandDef {
  return {
    id: `view-navigation.${mode}`,
    labelKey: `view-navigation.${mode}`,
    shortcut,
    icon,
    toggleMode: mode,
    navbar: { order },
    ribbon: { tab: 'view', group: 'view-navigation.navigate', order, size: 'small' },
    isEnabled: hasView,
    run: ({ services }) => {
      const view = services.get('view');
      view.setNavigationMode(view.getNavigationMode() === mode ? null : mode);
    },
  };
}

const ICONS = {
  pan: '<path d="M12 3v18M3 12h18"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  zoom: '<circle cx="10" cy="10" r="6"/><path d="M14.5 14.5L20 20M8 10h4M10 8v4"/>',
  orbit: '<path d="M20 12a8 8 0 11-3-6.2"/><path d="M17 2.5V6h3.5"/><circle cx="12" cy="12" r="2"/>',
  previous: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>',
  home: '<path d="M4 11l8-7 8 7M6 9.5V20h12V9.5"/>',
  zoomAll: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/><rect x="9" y="9" width="6" height="6"/>',
};

/** Navigation commands with the Inventor 2013 shortcuts F2–F6 and Home. */
export default defineModule({
  id: 'view-navigation',
  version: '1.0.0',
  requires: ['workspace-part'],
  translations: {
    de: {
      'view-navigation.navigate': 'Navigieren',
      'view-navigation.pan': 'Pan',
      'view-navigation.zoom': 'Zoom',
      'view-navigation.orbit': 'Orbit',
      'view-navigation.previous': 'Vorherige Ansicht',
      'view-navigation.home': 'Ausgangs\u00adansicht',
      'view-navigation.zoomAll': 'Alles zoomen',
    },
    en: {
      'view-navigation.navigate': 'Navigate',
      'view-navigation.pan': 'Pan',
      'view-navigation.zoom': 'Zoom',
      'view-navigation.orbit': 'Orbit',
      'view-navigation.previous': 'Previous View',
      'view-navigation.home': 'Home View',
      'view-navigation.zoomAll': 'Zoom All',
    },
  },
  contributes: {
    ribbonGroups: [{ id: 'view-navigation.navigate', tab: 'view', labelKey: 'view-navigation.navigate', order: 10 }],
    commands: [
      {
        id: 'view-navigation.zoomAll',
        repeatable: false,
        labelKey: 'view-navigation.zoomAll',
        contextMenu: { kinds: ['any'], order: 91 },
        shortcut: 'Home',
        icon: ICONS.zoomAll,
        navbar: { order: 5 },
        ribbon: { tab: 'view', group: 'view-navigation.navigate', order: 1, size: 'large' },
        isEnabled: hasView,
        run: ({ services }) => services.get('view').zoomAll(),
      },
      modeCommand('pan', 'F2', ICONS.pan, 10),
      modeCommand('zoom', 'F3', ICONS.zoom, 20),
      modeCommand('orbit', 'F4', ICONS.orbit, 30),
      {
        id: 'view-navigation.previous',
        repeatable: false,
        labelKey: 'view-navigation.previous',
        contextMenu: { kinds: ['any'], order: 92 },
        shortcut: 'F5',
        icon: ICONS.previous,
        navbar: { order: 40 },
        ribbon: { tab: 'view', group: 'view-navigation.navigate', order: 40, size: 'small' },
        isEnabled: hasView,
        run: ({ services }) => services.get('view').previous(),
      },
      {
        id: 'view-navigation.home',
        repeatable: false,
        labelKey: 'view-navigation.home',
        contextMenu: { kinds: ['any'], order: 90 },
        shortcut: 'F6',
        icon: ICONS.home,
        navbar: { order: 50 },
        ribbon: { tab: 'view', group: 'view-navigation.navigate', order: 2, size: 'large' },
        isEnabled: hasView,
        run: ({ services }) => services.get('view').home(),
      },
    ],
  },
});
