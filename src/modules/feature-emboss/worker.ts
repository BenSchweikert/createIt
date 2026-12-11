import { defineWorkerModule, resolveSketchPlane, type P2, type SketchData } from '@kernel/api';
import { fontFor } from './fonts';
import { textGlyphs } from './layout';
import { embossParams } from './params';
import { wrapTool } from './wrap';

export default defineWorkerModule({
  id: 'feature-emboss',
  features: {
    'feature-emboss.emboss': (raw, kernel, context) => {
      const p = embossParams.parse(raw);
      const sketch = context.feature(p.sketchId);
      if (!sketch) throw new Error('The sketch for the text is missing');
      const data = sketch.params as unknown as SketchData;
      const anchors: P2[] =
        p.points.length === 0
          ? [[0, 0]]
          : p.points.map((id) => {
              const point = data.points.find((q) => q.id === id);
              if (!point) throw new Error('A text point no longer exists in the sketch');
              return [point.x, point.y];
            });
      const font = fontFor(p.font);
      const glyphs = anchors.flatMap((anchor) => textGlyphs(font, p.text, { height: p.height, align: p.align, angle: p.angle, anchor }));
      if (glyphs.length === 0) throw new Error('The text has no visible characters');
      const plane = resolveSketchPlane(data, context.workPlane);
      const operation = p.mode === 'raised' ? 'join' : 'cut';
      if (p.wrap) return { solid: wrapTool(kernel, plane, glyphs, p.wrap, p.depth), operation };
      // Raised text grows out of the face (along the normal), engraving goes into it.
      const along = (p.mode === 'raised') !== p.flip;
      return { solid: kernel.extrudeOutlines(plane, glyphs.flat(), p.depth, along ? 'normal' : 'reversed'), operation };
    },
  },
});
