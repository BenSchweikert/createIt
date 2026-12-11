import { defineModule } from '@core/api';

/** Common filament materials with their density in g/cm³. */
export default defineModule({
  id: 'data-materials',
  version: '1.0.0',
  translations: { de: {}, en: {} },
  contributes: {
    materials: [
      { id: 'pla', name: 'PLA', density: 1.24 },
      { id: 'petg', name: 'PETG', density: 1.27 },
      { id: 'abs', name: 'ABS', density: 1.04 },
    ],
  },
});
