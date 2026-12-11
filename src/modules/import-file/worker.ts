import { defineWorkerModule } from '@kernel/api';
import { STL_UNITS, unpack } from './codec';
import { importParams } from './params';

export default defineWorkerModule({
  id: 'import-file',
  features: {
    'import-file.body': (raw, kernel) => {
      const p = importParams.parse(raw);
      const scale = p.format === 'stl' ? STL_UNITS[p.unit] : 1;
      return { solid: kernel.importFile(p.format, unpack(p.data), scale), operation: p.operation };
    },
  },
});
