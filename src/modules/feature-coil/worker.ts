import { defineWorkerModule, resolveSketchPlane, profilesOf, toWorld, type SketchData, type Vec3 } from '@kernel/api';
import { coilParams, coilSize } from './params';

export default defineWorkerModule({
  id: 'feature-coil',
  features: {
    'feature-coil.coil': (raw, kernel, context) => {
      const p = coilParams.parse(raw);
      const sketch = context.feature(p.sketchId);
      if (!sketch) throw new Error('The sketch of this coil is missing');
      const data = sketch.params as unknown as SketchData;
      const line = data.entities.find((e) => e.id === p.axis);
      if (line?.kind !== 'line') throw new Error('The axis line no longer exists in the sketch');
      const point = (id: string) => {
        const q = data.points.find((x) => x.id === id)!;
        return [q.x, q.y] as [number, number];
      };
      const plane = resolveSketchPlane(data, context.workPlane);
      const a = toWorld(plane, point(line.p1));
      const b = toWorld(plane, point(line.p2));
      const sign = p.flip ? -1 : 1;
      const dir: Vec3 = [(b[0] - a[0]) * sign, (b[1] - a[1]) * sign, (b[2] - a[2]) * sign];
      const { pitch, turns } = coilSize(p);
      return {
        solid: kernel.coilRegions(plane, profilesOf(data, p.profiles), { origin: a, dir }, pitch, turns, p.rotation === 'left'),
        operation: p.operation,
      };
    },
  },
});
