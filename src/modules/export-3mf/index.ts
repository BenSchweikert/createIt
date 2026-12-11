import { defineModule } from '@core/api';

/** 3MF export with units and one object per body. The writer lives in worker.ts. */
export default defineModule({
  id: 'export-3mf',
  version: '1.0.0',
  translations: {
    de: { 'export-3mf.label': '3MF-Datei (*.3mf)' },
    en: { 'export-3mf.label': '3MF file (*.3mf)' },
  },
  contributes: {
    exporters: [{ id: 'export-3mf.3mf', labelKey: 'export-3mf.label', extension: '3mf', mimeType: 'model/3mf' }],
  },
});
