import { defineWorkerModule, type FeatureInstance } from '@kernel/api';
import { componentParams } from './params';

export default defineWorkerModule({
  id: 'feature-component',
  features: {
    /** The placed part, rebuilt from its own features, turned X → Y → Z and moved; one new body. */
    'feature-component.component': (raw, kernel, context) => {
      const p = componentParams.parse(raw);
      const solids = context.buildPart(p.features as unknown as FeatureInstance[]);
      let solid = solids.slice(1).reduce((all, s) => kernel.fuse(all, s), solids[0]!);
      const axes: [number, number, number][] = [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ];
      p.rotation.forEach((angle, i) => {
        if (angle !== 0) solid = kernel.rotate(solid, angle, [0, 0, 0], axes[i]!);
      });
      if (p.position.some((v) => v !== 0)) solid = kernel.translate(solid, p.position);
      return { solid, operation: 'newBody' };
    },
    /** Constraints only position components (in the document); they have no geometry. */
    'feature-component.constraint': () => null,
  },
});
