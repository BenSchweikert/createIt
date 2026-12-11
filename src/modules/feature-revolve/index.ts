import { defineModule, type CommandContext } from '@core/api';
import { revolveParams } from './params';
import { RevolveDialog } from './RevolveDialog';

const ICON = '<path d="M12 3v18" stroke-dasharray="3 2"/><path d="M12 6c5 0 7 2 7 6s-2 6-7 6"/><path d="M12 6c-5 0-7 2-7 6s2 6 7 6"/><path d="M17 16l2 2-3 1"/>';

let translate: (key: string) => string = (key) => key;

/** The active sketch (finished first), a selected sketch, or the last sketch no feature uses yet. */
function sketchToUse({ services, contributions }: CommandContext): string | null {
  const sketch = services.get('sketch');
  if (sketch.active()) return sketch.finish();
  const document = services.get('document');
  const selected = services
    .get('selection')
    .get()
    .find((s) => s.kind === 'feature' && document.getFeature(s.id)?.type === 'sketch-core.sketch');
  if (selected?.kind === 'feature') return selected.id;
  const features = document.listFeatures();
  const used = new Set(features.flatMap((f) => contributions.get('features', f.type)?.consumes?.(f.params) ?? []));
  return features.filter((f) => f.type === 'sketch-core.sketch' && !used.has(f.id)).at(-1)?.id ?? null;
}

/** Revolution (Inventor 2013: 3D-Modell › Erstellen › Drehung, shortcut R). */
export default defineModule({
  id: 'feature-revolve',
  version: '1.0.0',
  requires: ['workspace-part', 'sketch-core', 'feature-extrude'],
  translations: {
    de: {
      'feature-revolve.revolve': 'Drehung',
      'feature-revolve.profile': 'Profil',
      'feature-revolve.profiles_one': '{{count}} Profil gewählt',
      'feature-revolve.profiles_other': '{{count}} Profile gewählt',
      'feature-revolve.axis': 'Achse',
      'feature-revolve.axisSelected': 'Achse gewählt',
      'feature-revolve.axisMissing': 'Linie als Achse wählen',
      'feature-revolve.extent': 'Grenzen',
      'feature-revolve.extent.full': 'Voll',
      'feature-revolve.extent.angle': 'Winkel',
      'feature-revolve.angle': 'Winkel (°)',
      'feature-revolve.direction': 'Richtung',
      'feature-revolve.direction.normal': 'Richtung 1',
      'feature-revolve.direction.reversed': 'Richtung 2',
      'feature-revolve.direction.symmetric': 'Symmetrisch',
      'feature-revolve.noProfile': 'Bitte mindestens ein Profil wählen.',
      'feature-revolve.noAxis': 'Bitte eine Linie der Skizze als Achse wählen.',
      'feature-revolve.noSketch': 'Keine Skizze vorhanden. Erst eine 2D-Skizze erstellen (S).',
      'feature-revolve.noRegion': 'Die Skizze enthält kein geschlossenes Profil.',
    },
    en: {
      'feature-revolve.revolve': 'Revolve',
      'feature-revolve.profile': 'Profile',
      'feature-revolve.profiles_one': '{{count}} profile selected',
      'feature-revolve.profiles_other': '{{count}} profiles selected',
      'feature-revolve.axis': 'Axis',
      'feature-revolve.axisSelected': 'Axis selected',
      'feature-revolve.axisMissing': 'Select a line as axis',
      'feature-revolve.extent': 'Extents',
      'feature-revolve.extent.full': 'Full',
      'feature-revolve.extent.angle': 'Angle',
      'feature-revolve.angle': 'Angle (°)',
      'feature-revolve.direction': 'Direction',
      'feature-revolve.direction.normal': 'Direction 1',
      'feature-revolve.direction.reversed': 'Direction 2',
      'feature-revolve.direction.symmetric': 'Symmetric',
      'feature-revolve.noProfile': 'Please select at least one profile.',
      'feature-revolve.noAxis': 'Please select a sketch line as axis.',
      'feature-revolve.noSketch': 'There is no sketch. Create a 2D sketch first (S).',
      'feature-revolve.noRegion': 'The sketch has no closed profile.',
    },
  },
  contributes: {
    commands: [
      {
        id: 'feature-revolve.revolve',
        labelKey: 'feature-revolve.revolve',
        icon: ICON,
        shortcut: 'R',
        ribbon: { tab: '3d-model', group: 'feature-extrude.create', order: 20, size: 'large' },
        isEnabled: ({ services }) => services.has('ui') && services.has('view'),
        run: (ctx) => {
          const ui = ctx.services.get('ui');
          const sketchId = sketchToUse(ctx);
          if (!sketchId) return ui.notify(translate('feature-revolve.noSketch'));
          if (ctx.services.get('sketch').regions(sketchId).length === 0) return ui.notify(translate('feature-revolve.noRegion'));
          ui.openDialog('feature-revolve.dialog', { sketchId });
        },
      },
    ],
    panels: [{ id: 'feature-revolve.dialog', titleKey: 'feature-revolve.revolve', component: RevolveDialog, kind: 'floating' }],
    features: [
      {
        id: 'feature-revolve.revolve',
        version: 1,
        labelKey: 'feature-revolve.revolve',
        namePrefixKey: 'feature-revolve.revolve',
        icon: ICON,
        params: revolveParams,
        editPanel: 'feature-revolve.dialog',
        consumes: (params) => [String(params.sketchId)],
      },
    ],
  },
  activate: (ctx) => {
    translate = (key) => ctx.t(key);
  },
});
