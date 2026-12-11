import { defineWorkerModule, profilesOf, resolveSketchPlane, type SketchData } from '@kernel/api';
import { loftParams } from './params';

export default defineWorkerModule({
  id: 'feature-loft',
  features: {
    'feature-loft.loft': (raw, kernel, context) => {
      const p = loftParams.parse(raw);
      const sections = p.sections.map(({ sketchId, profile }, i) => {
        const sketch = context.feature(sketchId);
        if (!sketch) throw new Error(`The sketch of section ${i + 1} is missing`);
        const data = sketch.params as unknown as SketchData;
        const region = profilesOf(data, [profile])[0]!;
        if (region.holes.length > 0) throw new Error(`Section ${i + 1}: profiles with holes cannot be lofted`);
        return { plane: resolveSketchPlane(data, context.workPlane), loop: region.outer };
      });
      return { solid: kernel.loftLoops(sections, p.ruled), operation: p.operation };
    },
  },
});
