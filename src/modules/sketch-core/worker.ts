import { defineWorkerModule } from '@kernel/api';

/** A sketch has no solid of its own; features such as an extrusion read it. */
export default defineWorkerModule({
  id: 'sketch-core',
  features: {
    'sketch-core.sketch': () => null,
  },
});
