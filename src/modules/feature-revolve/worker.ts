import { defineWorkerModule, resolveSketchPlane, profilesOf, toWorld, type SketchData, type Vec3 } from '@kernel/api';
import { revolveParams } from './params';

export default defineWorkerModule({
  id: 'feature-revolve',
  features: {
    'feature-revolve.revolve': (raw, kernel, context) => {
      const p = revolveParams.parse(raw);
      const sketch = context.feature(p.sketchId);
      if (!sketch) throw new Error('The sketch of this revolution is missing');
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
      const dir: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const angle = p.extent === 'full' ? 360 : p.angle;
      return {
        solid: kernel.revolveRegions(plane, profilesOf(data, p.profiles), { origin: a, dir }, angle, p.direction),
        operation: p.operation,
      };
    },
  },
});
