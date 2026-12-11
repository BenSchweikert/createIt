import { defineWorkerModule } from '@kernel/api';
import { THREAD_PHASES, findCylinder, threadTool } from './geometry';
import { threadParams } from './params';

export default defineWorkerModule({
  id: 'feature-thread',
  features: {
    'feature-thread.thread': (raw, kernel, context) => {
      const p = threadParams.parse(raw);
      const body = context.body(p.bodyId) ?? context.body();
      if (!body) throw new Error('The body of this thread no longer exists');
      const face = findCylinder(p.cylinder, kernel.faces(body.solid).map((f) => f.cylinder));
      if (!face) throw new Error('The round face of this thread no longer exists');
      const before = kernel.volume(body.solid);
      for (const phase of THREAD_PHASES) {
        const tool = threadTool(face, p, phase);
        const groove = kernel.coilRegions(tool.plane, [tool.region], tool.axis, tool.pitch, tool.turns, tool.leftHanded);
        const result = kernel.cut(body.solid, groove);
        // A boolean that missed the groove returns the body unchanged.
        if (before - kernel.volume(result) > 1e-3 * tool.region.area) return { replace: result, body: body.id };
      }
      throw new Error('The thread could not be cut into this face');
    },
  },
});
