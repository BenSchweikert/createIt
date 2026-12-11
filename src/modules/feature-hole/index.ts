import { defineModule, type CommandContext, type SketchData } from '@core/api';
import { HoleDialog, holeCenters } from './HoleDialog';
import { holeParams } from './params';

const ICON = '<path d="M4 9h16v11H4z"/><path d="M9 9v11M15 9v11" stroke-dasharray="2 1.5"/><ellipse cx="12" cy="9" rx="3" ry="1.4"/>';

let translate: (key: string) => string = (key) => key;

/** The sketch with hole centres: the active one, a selected one, or the last sketch with free points. */
function holeSketch({ services }: CommandContext): string | null {
  const sketch = services.get('sketch');
  if (sketch.active()) return sketch.finish();
  const document = services.get('document');
  const hasCenters = (id: string) => {
    const f = document.getFeature(id);
    return f?.type === 'sketch-core.sketch' && holeCenters(f.params as unknown as SketchData).length > 0;
  };
  const selected = services.get('selection').get().find((s) => s.kind === 'feature' && hasCenters(s.id));
  if (selected?.kind === 'feature') return selected.id;
  return document.listFeatures().filter((f) => hasCenters(f.id)).at(-1)?.id ?? null;
}

/** Hole (Inventor 2013: 3D-Modell › Ändern › Bohrung, shortcut H), placed on sketch points. */
export default defineModule({
  id: 'feature-hole',
  version: '1.0.0',
  requires: ['feature-fillet', 'sketch-core'],
  translations: {
    de: {
      'feature-hole.hole': 'Bohrung',
      'feature-hole.centers': 'Mittelpunkte',
      'feature-hole.centerCount_one': '{{count}} Punkt',
      'feature-hole.centerCount_other': '{{count}} Punkte',
      'feature-hole.kind': 'Bohrungsart',
      'feature-hole.kind.simple': 'Einfache Bohrung',
      'feature-hole.kind.counterbore': 'Senkbohrung',
      'feature-hole.kind.countersink': 'Kegelsenkung',
      'feature-hole.diameter': 'Durchmesser',
      'feature-hole.counterboreDiameter': 'Senkungsdurchmesser',
      'feature-hole.counterboreDepth': 'Senkungstiefe',
      'feature-hole.countersinkDiameter': 'Senkungsdurchmesser',
      'feature-hole.countersinkAngle': 'Senkungswinkel (°)',
      'feature-hole.extent': 'Abschluss',
      'feature-hole.extent.distance': 'Abstand',
      'feature-hole.extent.throughAll': 'Durch alle',
      'feature-hole.depth': 'Tiefe',
      'feature-hole.fit': 'Mit Spiel (Passung)',
      'feature-hole.fitResult': 'Ø {{diameter}} (je Seite {{clearance}})',
      'feature-hole.noSketch': 'Keine Skizze mit Bohrungsmittelpunkten. Erst Punkte skizzieren (Skizze › Punkt).',
    },
    en: {
      'feature-hole.hole': 'Hole',
      'feature-hole.centers': 'Centers',
      'feature-hole.centerCount_one': '{{count}} point',
      'feature-hole.centerCount_other': '{{count}} points',
      'feature-hole.kind': 'Hole type',
      'feature-hole.kind.simple': 'Simple hole',
      'feature-hole.kind.counterbore': 'Counterbore',
      'feature-hole.kind.countersink': 'Countersink',
      'feature-hole.diameter': 'Diameter',
      'feature-hole.counterboreDiameter': 'Counterbore diameter',
      'feature-hole.counterboreDepth': 'Counterbore depth',
      'feature-hole.countersinkDiameter': 'Countersink diameter',
      'feature-hole.countersinkAngle': 'Countersink angle (°)',
      'feature-hole.extent': 'Termination',
      'feature-hole.extent.distance': 'Distance',
      'feature-hole.extent.throughAll': 'Through All',
      'feature-hole.depth': 'Depth',
      'feature-hole.fit': 'With clearance (fit)',
      'feature-hole.fitResult': 'Ø {{diameter}} ({{clearance}} per side)',
      'feature-hole.noSketch': 'No sketch with hole centers. Sketch points first (Sketch › Point).',
    },
  },
  contributes: {
    commands: [
      {
        id: 'feature-hole.hole',
        labelKey: 'feature-hole.hole',
        icon: ICON,
        shortcut: 'H',
        ribbon: { tab: '3d-model', group: 'feature-fillet.modify', order: 10, size: 'large' },
        isEnabled: ({ services }) => services.has('ui'),
        run: (ctx) => {
          const sketchId = holeSketch(ctx);
          if (!sketchId) return ctx.services.get('ui').notify(translate('feature-hole.noSketch'));
          ctx.services.get('ui').openDialog('feature-hole.dialog', { sketchId });
        },
      },
    ],
    panels: [{ id: 'feature-hole.dialog', titleKey: 'feature-hole.hole', component: HoleDialog, kind: 'floating' }],
    features: [
      {
        id: 'feature-hole.hole',
        version: 1,
        labelKey: 'feature-hole.hole',
        namePrefixKey: 'feature-hole.hole',
        icon: ICON,
        params: holeParams,
        editPanel: 'feature-hole.dialog',
        consumes: (params) => [String(params.sketchId)],
      },
    ],
  },
  activate: (ctx) => {
    translate = (key) => ctx.t(key);
  },
});
