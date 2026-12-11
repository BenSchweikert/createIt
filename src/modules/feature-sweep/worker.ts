import { defineWorkerModule, pathFromSketch, profilesOf, resolveSketchPlane, reversePath, toWorld, type PlaneBasis, type SketchData } from '@kernel/api';
import { sweepParams } from './params';

/** Distance of a world point from a plane. */
const fromPlane = (plane: PlaneBasis, p: [number, number, number]) =>
  Math.abs((p[0] - plane.origin[0]) * plane.normal[0] + (p[1] - plane.origin[1]) * plane.normal[1] + (p[2] - plane.origin[2]) * plane.normal[2]);

export default defineWorkerModule({
  id: 'feature-sweep',
  features: {
    'feature-sweep.sweep': (raw, kernel, context) => {
      const p = sweepParams.parse(raw);
      const profile = context.feature(p.sketchId);
      const path = context.feature(p.pathSketchId);
      if (!profile) throw new Error('The profile sketch of this sweep is missing');
      if (!path) throw new Error('The path sketch of this sweep is missing');
      const data = profile.params as unknown as SketchData;
      const pathData = path.params as unknown as SketchData;
      const plane = resolveSketchPlane(data, context.workPlane);
      const pathPlane = resolveSketchPlane(pathData, context.workPlane);
      // Walk the path from the end at the profile.
      let chain = pathFromSketch(pathData);
      const first = chain[0]!;
      const last = chain.at(-1)!;
      if (first.kind !== 'circle' && last.kind !== 'circle' && fromPlane(plane, toWorld(pathPlane, last.to)) < fromPlane(plane, toWorld(pathPlane, first.from)))
        chain = reversePath(chain);
      return { solid: kernel.sweepRegions(plane, profilesOf(data, p.profiles), pathPlane, chain), operation: p.operation };
    },
  },
});
