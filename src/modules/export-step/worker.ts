import { defineWorkerModule } from '@kernel/api';

export default defineWorkerModule({
  id: 'export-step',
  exporters: {
    'export-step.step': (bodies, context) =>
      context.kernel.stepFile(
        bodies.map((b) => ({ name: b.name, solid: b.solid })),
        context.unit,
        context.layFlat,
      ),
  },
});
