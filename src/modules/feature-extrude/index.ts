import { defineModule, type CommandContext } from '@core/api';
import { ExtrudeDialog } from './ExtrudeDialog';
import { extrudeParams } from './params';

const ICON = '<path d="M5 15l7-4 7 4-7 4z"/><path d="M5 15V9l7-4 7 4v6"/><path d="M12 11V5"/>';

let translate: (key: string) => string = (key) => key;

/** The sketch to extrude: the active sketch (finished first), a selected sketch, or the last unused one. */
function sketchToExtrude({ services }: CommandContext): string | null {
  const sketch = services.get('sketch');
  if (sketch.active()) return sketch.finish();
  const document = services.get('document');
  const features = document.listFeatures();
  const selected = services
    .get('selection')
    .get()
    .find((s) => s.kind === 'feature' && document.getFeature(s.id)?.type === 'sketch-core.sketch');
  if (selected?.kind === 'feature') return selected.id;
  const used = new Set(features.filter((f) => f.type === 'feature-extrude.extrude').map((f) => f.params.sketchId as string));
  return features.filter((f) => f.type === 'sketch-core.sketch' && !used.has(f.id)).at(-1)?.id ?? null;
}

/** Extrusion (Inventor 2013: 3D-Modell › Erstellen › Extrusion, shortcut E). */
export default defineModule({
  id: 'feature-extrude',
  version: '1.0.0',
  requires: ['workspace-part', 'sketch-core'],
  translations: {
    de: {
      'feature-extrude.group': 'Erstellen',
      'feature-extrude.extrude': 'Extrusion',
      'feature-extrude.profile': 'Profil',
      'feature-extrude.profiles_one': '{{count}} Profil gewählt',
      'feature-extrude.profiles_other': '{{count}} Profile gewählt',
      'feature-extrude.distance': 'Abstand',
      'feature-extrude.extent': 'Grenzen',
      'feature-extrude.extent.distance': 'Abstand',
      'feature-extrude.extent.throughAll': 'Durch alle',
      'feature-extrude.extent.toNext': 'Bis Nächste',
      'feature-extrude.direction': 'Richtung',
      'feature-extrude.direction.normal': 'Richtung 1',
      'feature-extrude.direction.reversed': 'Richtung 2',
      'feature-extrude.direction.symmetric': 'Symmetrisch',
      'feature-extrude.noProfile': 'Bitte im Grafikbereich mindestens ein Profil wählen.',
      'feature-extrude.noSketch': 'Keine Skizze zum Extrudieren vorhanden. Erst eine 2D-Skizze erstellen (S).',
      'feature-extrude.noRegion': 'Die Skizze enthält kein geschlossenes Profil.',
    },
    en: {
      'feature-extrude.group': 'Create',
      'feature-extrude.extrude': 'Extrude',
      'feature-extrude.profile': 'Profile',
      'feature-extrude.profiles_one': '{{count}} profile selected',
      'feature-extrude.profiles_other': '{{count}} profiles selected',
      'feature-extrude.distance': 'Distance',
      'feature-extrude.extent': 'Extents',
      'feature-extrude.extent.distance': 'Distance',
      'feature-extrude.extent.throughAll': 'Through All',
      'feature-extrude.extent.toNext': 'To Next',
      'feature-extrude.direction': 'Direction',
      'feature-extrude.direction.normal': 'Direction 1',
      'feature-extrude.direction.reversed': 'Direction 2',
      'feature-extrude.direction.symmetric': 'Symmetric',
      'feature-extrude.noProfile': 'Please select at least one profile in the graphics window.',
      'feature-extrude.noSketch': 'There is no sketch to extrude. Create a 2D sketch first (S).',
      'feature-extrude.noRegion': 'The sketch has no closed profile.',
    },
  },
  contributes: {
    ribbonGroups: [{ id: 'feature-extrude.create', tab: '3d-model', labelKey: 'feature-extrude.group', order: 20 }],
    commands: [
      {
        id: 'feature-extrude.extrude',
        labelKey: 'feature-extrude.extrude',
        icon: ICON,
        shortcut: 'E',
        ribbon: { tab: '3d-model', group: 'feature-extrude.create', order: 10, size: 'large' },
        isEnabled: ({ services }) => services.has('ui') && services.has('view'),
        run: (ctx) => {
          const ui = ctx.services.get('ui');
          const sketchId = sketchToExtrude(ctx);
          if (!sketchId) {
            ui.notify(translate('feature-extrude.noSketch'));
            return;
          }
          if (ctx.services.get('sketch').regions(sketchId).length === 0) {
            ui.notify(translate('feature-extrude.noRegion'));
            return;
          }
          ui.openDialog('feature-extrude.dialog', { sketchId });
        },
      },
    ],
    panels: [{ id: 'feature-extrude.dialog', titleKey: 'feature-extrude.extrude', component: ExtrudeDialog, kind: 'floating' }],
    features: [
      {
        id: 'feature-extrude.extrude',
        version: 1,
        labelKey: 'feature-extrude.extrude',
        namePrefixKey: 'feature-extrude.extrude',
        icon: ICON,
        params: extrudeParams,
        editPanel: 'feature-extrude.dialog',
        consumes: (params) => [String(params.sketchId)],
      },
    ],
  },
  activate: (ctx) => {
    translate = (key) => ctx.t(key);
  },
});
