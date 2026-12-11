import { defineModule } from '@core/api';

/** STL export (binary by default, ASCII on request). The writer lives in worker.ts. */
export default defineModule({
  id: 'export-stl',
  version: '1.0.0',
  translations: {
    de: { 'export-stl.label': 'STL-Datei (*.stl)', 'export-stl.ascii': 'Als Text speichern (ASCII)' },
    en: { 'export-stl.label': 'STL file (*.stl)', 'export-stl.ascii': 'Save as text (ASCII)' },
  },
  contributes: {
    exporters: [
      {
        id: 'export-stl.stl',
        labelKey: 'export-stl.label',
        extension: 'stl',
        mimeType: 'model/stl',
        options: [{ key: 'ascii', labelKey: 'export-stl.ascii', type: 'boolean', default: false }],
      },
    ],
  },
});
