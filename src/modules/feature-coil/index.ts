import { defineModule, type CommandContext } from '@core/api';
import { CoilDialog } from './CoilDialog';
import { coilParams } from './params';

// Own artwork: a spring around a dashed axis.
const ICON = '<path d="M12 2v20" stroke-dasharray="3 2"/><path d="M5 5c0-1.5 14-1.5 14 1s-14 1.5-14 4 14 1.5 14 4-14 1.5-14 4 14 1.5 14 1"/>';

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

/** Coil (Inventor 2013: 3D-Modell › Erstellen › Spirale): springs and modelled threads. */
export default defineModule({
  id: 'feature-coil',
  version: '1.0.0',
  requires: ['workspace-part', 'sketch-core', 'feature-extrude'],
  translations: {
    de: {
      'feature-coil.coil': 'Spirale',
      'feature-coil.profile': 'Profil',
      'feature-coil.profiles_one': '{{count}} Profil gewählt',
      'feature-coil.profiles_other': '{{count}} Profile gewählt',
      'feature-coil.axis': 'Achse',
      'feature-coil.axisSelected': 'Achse gewählt',
      'feature-coil.axisMissing': 'Linie als Achse wählen',
      'feature-coil.flip': 'Richtung umkehren',
      'feature-coil.rotation': 'Drehung',
      'feature-coil.rotation.right': 'Rechtsgängig',
      'feature-coil.rotation.left': 'Linksgängig',
      'feature-coil.method': 'Typ',
      'feature-coil.method.pitchRevolution': 'Steigung und Umdrehung',
      'feature-coil.method.revolutionHeight': 'Umdrehung und Höhe',
      'feature-coil.method.pitchHeight': 'Steigung und Höhe',
      'feature-coil.pitch': 'Steigung',
      'feature-coil.revolutions': 'Umdrehungen',
      'feature-coil.height': 'Höhe',
      'feature-coil.size': 'Steigung {{pitch}} mm, {{turns}} Umdrehungen',
      'feature-coil.noProfile': 'Bitte mindestens ein Profil wählen.',
      'feature-coil.noAxis': 'Bitte eine Linie der Skizze als Achse wählen.',
      'feature-coil.noSketch': 'Keine Skizze vorhanden. Erst eine 2D-Skizze mit Profil und Achse erstellen (S).',
      'feature-coil.noRegion': 'Die Skizze enthält kein geschlossenes Profil.',
    },
    en: {
      'feature-coil.coil': 'Coil',
      'feature-coil.profile': 'Profile',
      'feature-coil.profiles_one': '{{count}} profile selected',
      'feature-coil.profiles_other': '{{count}} profiles selected',
      'feature-coil.axis': 'Axis',
      'feature-coil.axisSelected': 'Axis selected',
      'feature-coil.axisMissing': 'Select a line as axis',
      'feature-coil.flip': 'Flip direction',
      'feature-coil.rotation': 'Rotation',
      'feature-coil.rotation.right': 'Right-handed',
      'feature-coil.rotation.left': 'Left-handed',
      'feature-coil.method': 'Type',
      'feature-coil.method.pitchRevolution': 'Pitch and Revolution',
      'feature-coil.method.revolutionHeight': 'Revolution and Height',
      'feature-coil.method.pitchHeight': 'Pitch and Height',
      'feature-coil.pitch': 'Pitch',
      'feature-coil.revolutions': 'Revolution',
      'feature-coil.height': 'Height',
      'feature-coil.size': 'Pitch {{pitch}} mm, {{turns}} revolutions',
      'feature-coil.noProfile': 'Please select at least one profile.',
      'feature-coil.noAxis': 'Please select a sketch line as axis.',
      'feature-coil.noSketch': 'There is no sketch. Create a 2D sketch with a profile and an axis first (S).',
      'feature-coil.noRegion': 'The sketch has no closed profile.',
    },
  },
  contributes: {
    commands: [
      {
        id: 'feature-coil.coil',
        labelKey: 'feature-coil.coil',
        icon: ICON,
        ribbon: { tab: '3d-model', group: 'feature-extrude.create', order: 35, size: 'small' },
        isEnabled: ({ services }) => services.has('ui') && services.has('view'),
        run: (ctx) => {
          const ui = ctx.services.get('ui');
          const sketchId = sketchToUse(ctx);
          if (!sketchId) return ui.notify(translate('feature-coil.noSketch'));
          if (ctx.services.get('sketch').regions(sketchId).length === 0) return ui.notify(translate('feature-coil.noRegion'));
          ui.openDialog('feature-coil.dialog', { sketchId });
        },
      },
    ],
    panels: [{ id: 'feature-coil.dialog', titleKey: 'feature-coil.coil', component: CoilDialog, kind: 'floating' }],
    features: [
      {
        id: 'feature-coil.coil',
        version: 1,
        labelKey: 'feature-coil.coil',
        namePrefixKey: 'feature-coil.coil',
        icon: ICON,
        params: coilParams,
        editPanel: 'feature-coil.dialog',
        consumes: (params) => [String(params.sketchId)],
      },
    ],
  },
  activate: (ctx) => {
    translate = (key) => ctx.t(key);
  },
});
