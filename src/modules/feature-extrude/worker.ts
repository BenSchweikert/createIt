import { defineWorkerModule, resolveSketchPlane, profilesOf, toWorld, type SketchData } from '@kernel/api';
import { extrudeParams } from './params';

const THROUGH_ALL = 5000;

export default defineWorkerModule({
  id: 'feature-extrude',
  features: {
    'feature-extrude.extrude': (raw, kernel, context) => {
      const p = extrudeParams.parse(raw);
      const sketch = context.feature(p.sketchId);
      if (!sketch) throw new Error('The sketch of this extrusion is missing');
      const data = sketch.params as unknown as SketchData;
      const plane = resolveSketchPlane(data, context.workPlane);
      const regions = profilesOf(data, p.profiles);
      if (p.extent !== 'toNext') {
        // "Through all": far beyond any printable part.
        const distance = p.extent === 'throughAll' ? THROUGH_ALL : p.distance;
        return { solid: kernel.extrudeRegions(plane, regions, distance, p.direction), operation: p.operation };
      }
      // "To next" (Inventor: Bis Nächste): a long prism, cut at the first face of the body it meets.
      if (p.direction === 'symmetric') throw new Error('"To next" needs one direction, not symmetric');
      const body = context.body();
      if (!body) throw new Error('There is no body to extrude to');
      const prism = kernel.extrudeRegions(plane, regions, THROUGH_ALL, p.direction);
      const starts = p.profiles.map((q) => toWorld(plane, q));
      // Adding material: the piece from the sketch up to the body; removing: the first run of material.
      const adds = p.operation === 'join' || p.operation === 'newBody';
      const piece = kernel.piecesNear(adds ? kernel.cut(prism, body.solid) : kernel.intersect(prism, body.solid), starts);
      if (adds && kernel.volume(piece) > 0.99 * kernel.volume(prism)) throw new Error('The extrusion meets no face of the body');
      return { solid: piece, operation: p.operation };
    },
  },
});
