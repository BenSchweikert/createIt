import { defineWorkerModule } from '@kernel/api';
import { shellParams } from './params';

export default defineWorkerModule({
  id: 'feature-shell',
  features: {
    'feature-shell.shell': (raw, kernel, context) => {
      const p = shellParams.parse(raw);
      const body = context.body(p.body);
      if (!body) throw new Error('The body to shell no longer exists');
      return { replace: kernel.shell(body.solid, p.faces, p.thickness), body: body.id };
    },
  },
});
