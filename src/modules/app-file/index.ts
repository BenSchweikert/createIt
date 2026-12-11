import { defineModule, type CommandContext } from '@core/api';

const ICONS = {
  new: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M12 11v6M9 14h6"/>',
  open: '<path d="M3 7h6l2 2h10v10H3z"/><path d="M3 11h18"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4"/><rect x="8" y="13" width="8" height="5"/>',
};

export const FILE_EXTENSION = '.cit.json';

let translate: (key: string, values?: Record<string, unknown>) => string = (key) => key;

/** Leaves an active sketch first, so it is part of what gets saved or replaced. */
function finishSketch({ services }: CommandContext): void {
  if (services.has('sketch') && services.get('sketch').active()) services.get('sketch').finish();
}

function confirmDiscard({ services }: CommandContext): boolean {
  return !services.get('document').isDirty() || window.confirm(translate('app-file.discard'));
}

function save(ctx: CommandContext): void {
  finishSketch(ctx);
  const document = ctx.services.get('document');
  const url = URL.createObjectURL(new Blob([document.serialize()], { type: 'application/json' }));
  const a = window.document.createElement('a');
  a.href = url;
  a.download = `${document.partName()}${FILE_EXTENSION}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  document.markSaved();
}

function errorMessage(error: unknown): string {
  const code = error instanceof Error ? error.message : String(error);
  const [key, detail] = code.split(':');
  const known = ['not-json', 'not-a-project', 'newer-version', 'invalid-feature', 'invalid-params', 'newer-feature', 'no-migration'];
  return translate(`app-file.error.${known.includes(key!) ? key : 'unknown'}`, { detail: detail ?? code });
}

function open(ctx: CommandContext): void {
  finishSketch(ctx);
  if (!confirmDiscard(ctx)) return;
  const input = window.document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const name = file.name.replace(/\.cit\.json$|\.json$/i, '');
      ctx.services.get('document').load(await file.text(), name);
      ctx.services.get('selection').set([]);
      ctx.services.get('ui').notify(translate('app-file.opened', { name }));
    } catch (error) {
      ctx.services.get('ui').notify(errorMessage(error));
    }
  };
  input.click();
}

/** New, Open and Save of part files (`.cit.json`), as in Inventor's application menu. */
export default defineModule({
  id: 'app-file',
  version: '1.0.0',
  translations: {
    de: {
      'app-file.new': 'Neu',
      'app-file.open': 'Öffnen…',
      'app-file.save': 'Speichern',
      'app-file.discard': 'Das Bauteil enthält ungespeicherte Änderungen. Trotzdem fortfahren?',
      'app-file.opened': '„{{name}}“ geöffnet.',
      'app-file.error.not-json': 'Die Datei ist keine gültige JSON-Datei.',
      'app-file.error.not-a-project': 'Die Datei ist kein createIt-Bauteil.',
      'app-file.error.newer-version': 'Die Datei stammt aus einer neueren createIt-Version.',
      'app-file.error.newer-feature': 'Die Datei nutzt eine neuere Version des Features „{{detail}}“.',
      'app-file.error.invalid-feature': 'Die Datei enthält ein beschädigtes Feature.',
      'app-file.error.invalid-params': 'Das Feature „{{detail}}“ hat ungültige Werte.',
      'app-file.error.no-migration': 'Das Feature „{{detail}}“ kann nicht aktualisiert werden.',
      'app-file.error.unknown': 'Die Datei konnte nicht geöffnet werden: {{detail}}',
    },
    en: {
      'app-file.new': 'New',
      'app-file.open': 'Open…',
      'app-file.save': 'Save',
      'app-file.discard': 'The part has unsaved changes. Continue anyway?',
      'app-file.opened': 'Opened “{{name}}”.',
      'app-file.error.not-json': 'The file is not valid JSON.',
      'app-file.error.not-a-project': 'The file is not a createIt part.',
      'app-file.error.newer-version': 'The file was written by a newer createIt version.',
      'app-file.error.newer-feature': 'The file uses a newer version of the feature “{{detail}}”.',
      'app-file.error.invalid-feature': 'The file contains a damaged feature.',
      'app-file.error.invalid-params': 'The feature “{{detail}}” has invalid values.',
      'app-file.error.no-migration': 'The feature “{{detail}}” cannot be updated.',
      'app-file.error.unknown': 'The file could not be opened: {{detail}}',
    },
  },
  contributes: {
    commands: [
      {
        id: 'app-file.new',
        labelKey: 'app-file.new',
        icon: ICONS.new,
        shortcut: 'Ctrl+N',
        appMenu: { order: 1 },
        quickAccess: { order: 1 },
        run: (ctx) => {
          finishSketch(ctx);
          if (!confirmDiscard(ctx)) return;
          ctx.services.get('document').reset();
          ctx.services.get('selection').set([]);
        },
      },
      { id: 'app-file.open', labelKey: 'app-file.open', icon: ICONS.open, shortcut: 'Ctrl+O', appMenu: { order: 2 }, quickAccess: { order: 2 }, run: open },
      { id: 'app-file.save', labelKey: 'app-file.save', icon: ICONS.save, shortcut: 'Ctrl+S', appMenu: { order: 3 }, quickAccess: { order: 3 }, run: save },
    ],
  },
  activate: (ctx) => {
    translate = (key, values) => ctx.t(key, values);
  },
});
