import { AXES, defineWorkerModule, type BuildContext, type BuildResult, type FeatureOperation, type Solid, type Vec3 } from '@kernel/api';
import { circularParams, rectangularParams } from './params';

/** The material to copy: the tools of the chosen features, or the whole last body (joined). */
function sources(mode: 'features' | 'body', features: string[], context: BuildContext): { solid: Solid; operation: FeatureOperation }[] {
  if (mode === 'body') {
    const body = context.body();
    if (!body) throw new Error('There is no body to pattern');
    return [{ solid: body.solid, operation: 'join' }];
  }
  const tools = features.flatMap((id) => context.toolsOf(id));
  if (tools.length === 0) throw new Error('The selected features add or remove no material to pattern');
  return tools;
}

export default defineWorkerModule({
  id: 'feature-pattern',
  features: {
    'feature-pattern.rectangular': (raw, kernel, context) => {
      const p = rectangularParams.parse(raw);
      const tools = sources(p.mode, p.features, context);
      const dir = (axis: 'x' | 'y' | 'z', reverse: boolean, spacing: number): Vec3 =>
        AXES[axis].map((v) => v * spacing * (reverse ? -1 : 1)) as Vec3;
      const d1 = dir(p.axis1, p.reverse1, p.spacing1);
      const d2 = dir(p.axis2, p.reverse2, p.spacing2);
      const results: BuildResult[] = [];
      for (let i = 0; i < p.count1; i++) {
        for (let j = 0; j < (p.useDirection2 ? p.count2 : 1); j++) {
          if (i === 0 && j === 0) continue; // the original stays where it is
          const offset: Vec3 = [d1[0] * i + d2[0] * j, d1[1] * i + d2[1] * j, d1[2] * i + d2[2] * j];
          for (const t of tools) results.push({ solid: kernel.translate(t.solid, offset), operation: t.operation });
        }
      }
      return results;
    },
    'feature-pattern.circular': (raw, kernel, context) => {
      const p = circularParams.parse(raw);
      const tools = sources(p.mode, p.features, context);
      // A full circle spaces the copies evenly without doubling the original.
      const step = p.angle >= 360 ? 360 / p.count : p.angle / (p.count - 1);
      const results: BuildResult[] = [];
      for (let i = 1; i < p.count; i++) {
        for (const t of tools) results.push({ solid: kernel.rotate(t.solid, step * i, [0, 0, 0], [...AXES[p.axis]] as Vec3), operation: t.operation });
      }
      return results;
    },
  },
});
