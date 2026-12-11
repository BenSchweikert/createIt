import { defineWorkerModule, type BuildContext } from '@kernel/api';
import { chamferParams, filletParams } from './params';

const target = (context: BuildContext, id: string) => {
  const body = context.body(id);
  if (!body) throw new Error('The body of the selected edges no longer exists');
  return body;
};

export default defineWorkerModule({
  id: 'feature-fillet',
  features: {
    'feature-fillet.fillet': (raw, kernel, context) => {
      const p = filletParams.parse(raw);
      const body = target(context, p.body);
      return { replace: kernel.fillet(body.solid, p.edges, p.radius), body: body.id };
    },
    'feature-fillet.chamfer': (raw, kernel, context) => {
      const p = chamferParams.parse(raw);
      const body = target(context, p.body);
      return { replace: kernel.chamfer(body.solid, p.edges, p.distance), body: body.id };
    },
  },
});
