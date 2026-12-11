import { defineWorkerModule, resolvePlaneRef, type BuildResult } from '@kernel/api';
import { mirrorParams } from './params';

export default defineWorkerModule({
  id: 'feature-mirror',
  features: {
    'feature-mirror.mirror': (raw, kernel, context) => {
      const p = mirrorParams.parse(raw);
      const plane = resolvePlaneRef(p.plane, context.workPlane);
      if (p.mode === 'body') {
        const body = context.body();
        if (!body) throw new Error('There is no body to mirror');
        return { solid: kernel.mirror(body.solid, plane.origin, plane.normal), operation: 'join' };
      }
      const tools = p.features.flatMap((id) => context.toolsOf(id));
      if (tools.length === 0) throw new Error('The selected features add or remove no material to mirror');
      return tools.map((t): BuildResult => ({ solid: kernel.mirror(t.solid, plane.origin, plane.normal), operation: t.operation }));
    },
  },
});
