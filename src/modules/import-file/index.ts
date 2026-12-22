import { defineModule, type CommandContext } from '@core/api';
import { MAX_FILE_BYTES, MAX_STL_TRIANGLES, formatOf, importProblem, importsAsMesh, pack, stlTriangleCount } from './codec';
import { ImportFileDialog } from './ImportFileDialog';
import { importParams } from './params';

// Own artwork: a document with an arrow into a box.
const ICON = '<path d="M5 3h9l4 4v6"/><path d="M14 3v4h4"/><path d="M5 3v10"/><path d="M12 13v8M9 18l3 3 3-3"/><path d="M4 16h4M16 16h4"/>';

let translate: (key: string, options?: Record<string, unknown>) => string = (key) => key;

function importFile(ctx: CommandContext): void {
  const input = window.document.createElement('input');
  input.type = 'file';
  input.accept = '.step,.stp,.stl';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    const ui = ctx.services.get('ui');
    const format = formatOf(file.name);
    if (!format) return ui.notify(translate('import-file.unsupported'));
    if (file.size > MAX_FILE_BYTES) return ui.notify(translate('import-file.tooLarge', { max: MAX_FILE_BYTES / 1024 / 1024 }));
    const bytes = new Uint8Array(await file.arrayBuffer());
    const problem = importProblem(bytes);
    if (problem) return ui.notify(translate(problem.key, problem.values));
    const mesh = importsAsMesh(format, bytes);
    ui.notify(translate('import-file.importing', { name: file.name }));
    const data = pack(bytes);
    const document = ctx.services.get('document');
    const hasBody = document.listFeatures().some((f) => !f.suppressed && f.type !== 'sketch-core.sketch');
    document.addFeature('import-file.body', { fileName: file.name, format, data, unit: 'mm', operation: hasBody ? 'join' : 'newBody' });
    const result = await ctx.services.get('kernel').regenerated();
    const error = result.errors.at(-1);
    if (error) ui.notify(error.message);
    else if (mesh) ui.notify(translate('import-file.importedMesh', { name: file.name, count: stlTriangleCount(bytes), max: MAX_STL_TRIANGLES }));
    else ui.notify(translate('import-file.imported', { name: file.name }));
  };
  input.click();
}

/** Import (Inventor 2013: Verwalten › Einfügen › Importieren): STEP or STL as a base body. */
export default defineModule({
  id: 'import-file',
  version: '1.0.0',
  requires: ['import-ai'],
  translations: {
    de: {
      'import-file.import': 'Importieren',
      'import-file.body': 'Importiert',
      'import-file.file': 'Datei',
      'import-file.unit': 'Einheit der Datei',
      'import-file.unit.mm': 'Millimeter',
      'import-file.unit.cm': 'Zentimeter',
      'import-file.unit.m': 'Meter',
      'import-file.unit.in': 'Zoll',
      'import-file.stepHint': 'STEP enthält exakte Geometrie: Bohrungen, Rundungen und Skizzen auf den Flächen funktionieren wie bei eigenen Körpern.',
      'import-file.stlHint':
        'STL ist ein Dreiecksnetz ohne Einheit. Bis 60.000 Dreiecke wird es ein Volumenkörper; dichtere Netze bleiben ein Netzkörper: Vereinigen, Differenz, Bohrungen, Muster und Export gehen, Rundung, Fase, Wandung und Gewinde nicht.',
      'import-file.unsupported': 'Nur STEP- (*.step, *.stp) und STL-Dateien (*.stl) können importiert werden.',
      'import-file.tooLarge': 'Die Datei ist zu groß: Importiert werden können Dateien bis {{max}} MB.',
      'import-file.importedMesh':
        '„{{name}}“ importiert. Mit {{count, number}} Dreiecken (mehr als {{max, number}}) ist es ein Netzkörper: Vereinigen, Differenz, Bohrungen und Export gehen, Rundung, Fase, Wandung und Gewinde nicht.',
      'import-file.importing': '„{{name}}“ wird importiert …',
      'import-file.imported': '„{{name}}“ importiert.',
    },
    en: {
      'import-file.import': 'Import',
      'import-file.body': 'Imported',
      'import-file.file': 'File',
      'import-file.unit': 'File unit',
      'import-file.unit.mm': 'Millimetres',
      'import-file.unit.cm': 'Centimetres',
      'import-file.unit.m': 'Metres',
      'import-file.unit.in': 'Inches',
      'import-file.stepHint': 'STEP contains exact geometry: holes, fillets and sketches on its faces work as on your own bodies.',
      'import-file.stlHint':
        'STL is a triangle mesh without a unit. Up to 60,000 triangles it becomes a solid body; denser meshes stay a mesh body: join, cut, holes, patterns and export work, fillet, chamfer, shell and thread do not.',
      'import-file.unsupported': 'Only STEP (*.step, *.stp) and STL files (*.stl) can be imported.',
      'import-file.tooLarge': 'The file is too large: files up to {{max}} MB can be imported.',
      'import-file.importedMesh':
        '"{{name}}" imported. With {{count, number}} triangles (more than {{max, number}}) it is a mesh body: join, cut, holes and export work, fillet, chamfer, shell and thread do not.',
      'import-file.importing': 'Importing "{{name}}" …',
      'import-file.imported': '"{{name}}" imported.',
    },
  },
  contributes: {
    commands: [
      {
        id: 'import-file.import',
        labelKey: 'import-file.import',
        icon: ICON,
        ribbon: { tab: 'manage', group: 'import-ai.insert', order: 20, size: 'large' },
        isEnabled: ({ services }) => services.has('ui') && services.has('kernel'),
        run: importFile,
      },
    ],
    panels: [{ id: 'import-file.dialog', titleKey: 'import-file.import', component: ImportFileDialog, kind: 'floating' }],
    features: [
      {
        id: 'import-file.body',
        version: 1,
        labelKey: 'import-file.body',
        namePrefixKey: 'import-file.body',
        icon: ICON,
        params: importParams,
        editPanel: 'import-file.dialog',
      },
    ],
  },
  activate: (ctx) => {
    translate = (key, options) => ctx.t(key, options);
  },
});
