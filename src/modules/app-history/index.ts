import { defineModule, type CommandContext } from '@core/api';

const ICONS = {
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 000 12h3"/>',
};

const sketching = ({ services }: CommandContext) => services.has('sketch') && services.get('sketch').active() !== null;

/** Undo/Redo (Ctrl+Z / Ctrl+Y): inside a sketch for sketch edits, otherwise for the feature list. */
export default defineModule({
  id: 'app-history',
  version: '1.0.0',
  translations: {
    de: { 'app-history.undo': 'Rückgängig', 'app-history.redo': 'Wiederherstellen' },
    en: { 'app-history.undo': 'Undo', 'app-history.redo': 'Redo' },
  },
  contributes: {
    commands: [
      {
        id: 'app-history.undo',
        labelKey: 'app-history.undo',
        icon: ICONS.undo,
        shortcut: 'Ctrl+Z',
        quickAccess: { order: 10 },
        isEnabled: (ctx) => sketching(ctx) || ctx.services.get('document').canUndo(),
        run: (ctx) => (sketching(ctx) ? ctx.services.get('sketch').undo() : ctx.services.get('document').undo()),
      },
      {
        id: 'app-history.redo',
        labelKey: 'app-history.redo',
        icon: ICONS.redo,
        shortcut: 'Ctrl+Y',
        quickAccess: { order: 11 },
        isEnabled: (ctx) => sketching(ctx) || ctx.services.get('document').canRedo(),
        run: (ctx) => (sketching(ctx) ? ctx.services.get('sketch').redo() : ctx.services.get('document').redo()),
      },
    ],
  },
});
