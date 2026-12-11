import { defineModule } from '@core/api';

/** STEP export (AP214, exact B-rep) for other CAD programs. The writer lives in worker.ts. */
export default defineModule({
  id: 'export-step',
  version: '1.0.0',
  translations: {
    de: { 'export-step.label': 'STEP-Datei (*.stp) – exakt, für andere CAD-Programme' },
    en: { 'export-step.label': 'STEP file (*.stp) – exact, for other CAD programs' },
  },
  contributes: {
    exporters: [{ id: 'export-step.step', labelKey: 'export-step.label', extension: 'stp', mimeType: 'application/step' }],
  },
});
