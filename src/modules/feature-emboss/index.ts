import { defineModule, type CommandContext, type SketchData } from '@core/api';
import { EmbossDialog, freePoints } from './EmbossDialog';
import { embossParams } from './params';

const ICON = '<path d="M3 18h18"/><path d="M6 15l3.5-9h1L14 15M7.3 12h5.4"/><path d="M15 9h4M17 9v6"/>';

let translate: (key: string) => string = (key) => key;

/** The sketch for the text: the active one, a selected one, the last one with free points, or the last sketch. */
function textSketch({ services }: CommandContext): string | null {
  const sketch = services.get('sketch');
  if (sketch.active()) return sketch.finish();
  const document = services.get('document');
  const isSketch = (id: string) => document.getFeature(id)?.type === 'sketch-core.sketch';
  const selected = services.get('selection').get().find((s) => s.kind === 'feature' && isSketch(s.id));
  if (selected?.kind === 'feature') return selected.id;
  const sketches = document.listFeatures().filter((f) => f.type === 'sketch-core.sketch');
  return (sketches.filter((f) => freePoints(f.params as unknown as SketchData).length > 0).at(-1) ?? sketches.at(-1))?.id ?? null;
}

/** Emboss (Inventor 2013: 3D-Modell › Erstellen › Prägen): text raised from or engraved into the part. */
export default defineModule({
  id: 'feature-emboss',
  version: '1.0.0',
  requires: ['feature-extrude', 'sketch-core'],
  translations: {
    de: {
      'feature-emboss.emboss': 'Prägen',
      'feature-emboss.namePrefix': 'Prägung',
      'feature-emboss.text': 'Text',
      'feature-emboss.position': 'Position',
      'feature-emboss.pointCount_one': 'An {{count}} Skizzenpunkt',
      'feature-emboss.pointCount_other': 'An {{count}} Skizzenpunkten',
      'feature-emboss.atOrigin': 'Am Skizzenursprung',
      'feature-emboss.font': 'Schriftart',
      'feature-emboss.font.regular': 'Sans',
      'feature-emboss.font.bold': 'Sans fett',
      'feature-emboss.height': 'Texthöhe',
      'feature-emboss.align': 'Ausrichtung',
      'feature-emboss.align.left': 'Links',
      'feature-emboss.align.center': 'Zentriert',
      'feature-emboss.align.right': 'Rechts',
      'feature-emboss.angle': 'Drehung (°)',
      'feature-emboss.mode': 'Art',
      'feature-emboss.mode.raised': 'Von Fläche prägen',
      'feature-emboss.mode.engraved': 'Von Fläche gravieren',
      'feature-emboss.depth': 'Tiefe',
      'feature-emboss.flip': 'Richtung umkehren',
      'feature-emboss.wrap': 'Auf Zylinderfläche wickeln',
      'feature-emboss.wrapPick': 'Zylinderfläche wählen',
      'feature-emboss.wrapFace': 'Zylinder Ø {{diameter}}',
      'feature-emboss.noSketch': 'Keine Skizze für den Text. Erst eine Skizze erstellen, z. B. auf der Fläche, und dort Punkte setzen.',
    },
    en: {
      'feature-emboss.emboss': 'Emboss',
      'feature-emboss.namePrefix': 'Emboss',
      'feature-emboss.text': 'Text',
      'feature-emboss.position': 'Position',
      'feature-emboss.pointCount_one': 'At {{count}} sketch point',
      'feature-emboss.pointCount_other': 'At {{count}} sketch points',
      'feature-emboss.atOrigin': 'At the sketch origin',
      'feature-emboss.font': 'Font',
      'feature-emboss.font.regular': 'Sans',
      'feature-emboss.font.bold': 'Sans bold',
      'feature-emboss.height': 'Text height',
      'feature-emboss.align': 'Alignment',
      'feature-emboss.align.left': 'Left',
      'feature-emboss.align.center': 'Center',
      'feature-emboss.align.right': 'Right',
      'feature-emboss.angle': 'Rotation (°)',
      'feature-emboss.mode': 'Type',
      'feature-emboss.mode.raised': 'Emboss from Face',
      'feature-emboss.mode.engraved': 'Engrave from Face',
      'feature-emboss.depth': 'Depth',
      'feature-emboss.flip': 'Flip direction',
      'feature-emboss.wrap': 'Wrap to cylindrical face',
      'feature-emboss.wrapPick': 'Select a cylindrical face',
      'feature-emboss.wrapFace': 'Cylinder Ø {{diameter}}',
      'feature-emboss.noSketch': 'No sketch for the text. Create a sketch first, e.g. on the face, and place points there.',
    },
  },
  contributes: {
    commands: [
      {
        id: 'feature-emboss.emboss',
        labelKey: 'feature-emboss.emboss',
        icon: ICON,
        ribbon: { tab: '3d-model', group: 'feature-extrude.create', order: 40, size: 'small' },
        isEnabled: ({ services }) => services.has('ui'),
        run: (ctx) => {
          const sketchId = textSketch(ctx);
          if (!sketchId) return ctx.services.get('ui').notify(translate('feature-emboss.noSketch'));
          ctx.services.get('ui').openDialog('feature-emboss.dialog', { sketchId });
        },
      },
    ],
    panels: [{ id: 'feature-emboss.dialog', titleKey: 'feature-emboss.emboss', component: EmbossDialog, kind: 'floating' }],
    features: [
      {
        id: 'feature-emboss.emboss',
        version: 1,
        labelKey: 'feature-emboss.emboss',
        namePrefixKey: 'feature-emboss.namePrefix',
        icon: ICON,
        params: embossParams,
        editPanel: 'feature-emboss.dialog',
        consumes: (params) => [String(params.sketchId)],
      },
    ],
  },
  activate: (ctx) => {
    translate = (key) => ctx.t(key);
  },
});
