import { defineWorkerModule, resolveSketchPlane, type P2, type SketchData } from '@kernel/api';
import { holeParams } from './params';

const THROUGH_ALL = 5000;

export default defineWorkerModule({
  id: 'feature-hole',
  features: {
    'feature-hole.hole': (raw, kernel, context) => {
      const p = holeParams.parse(raw);
      const sketch = context.feature(p.sketchId);
      if (!sketch) throw new Error('The sketch with the hole centres is missing');
      const data = sketch.params as unknown as SketchData;
      const centers: P2[] = p.points.map((id) => {
        const point = data.points.find((q) => q.id === id);
        if (!point) throw new Error('A hole centre point no longer exists in the sketch');
        return [point.x, point.y];
      });
      const extra = p.fit ? 2 * p.clearance : 0;
      const tool = kernel.holeTool(resolveSketchPlane(data, context.workPlane), centers, {
        diameter: p.diameter + extra,
        depth: p.extent === 'throughAll' ? THROUGH_ALL : p.depth,
        counterbore: p.kind === 'counterbore' ? { diameter: p.counterboreDiameter + extra, depth: p.counterboreDepth } : undefined,
        countersink: p.kind === 'countersink' ? { diameter: p.countersinkDiameter + extra, angle: p.countersinkAngle } : undefined,
      });
      return { solid: tool, operation: 'cut' };
    },
  },
});
