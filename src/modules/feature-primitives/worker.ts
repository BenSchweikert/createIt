import { defineWorkerModule } from '@kernel/api';
import { boxParams, cylinderParams } from './params';

export default defineWorkerModule({
  id: 'feature-primitives',
  features: {
    'feature-primitives.box': (raw, kernel) => {
      const p = boxParams.parse(raw);
      return { solid: kernel.box([p.length, p.width, p.height], [p.x, p.y, p.z]), operation: p.operation };
    },
    'feature-primitives.cylinder': (raw, kernel) => {
      const p = cylinderParams.parse(raw);
      return { solid: kernel.cylinder(p.diameter / 2, p.height, [p.x, p.y, p.z]), operation: p.operation };
    },
  },
});
