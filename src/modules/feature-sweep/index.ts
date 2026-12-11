import { defineModule, type CommandContext } from '@core/api';
import { sweepParams } from './params';
import { SweepDialog } from './SweepDialog';

// Own artwork: a profile circle and a bent path.
const ICON = '<path d="M4 20V11a7 7 0 017-7h9" stroke-dasharray="3 2"/><ellipse cx="4" cy="20" rx="3" ry="1.5"/><ellipse cx="20" cy="4" rx="1.5" ry="3"/><path d="M1 20V11a10 10 0 0110-10h9M7 20V11a4 4 0 014-4h9"/>';

let translate: (key: string) => string = (key) => key;

/** The active sketch (finished first), a selected sketch, or the last sketch no feature uses yet. */
function profileSketch({ services, contributions }: CommandContext): string | null {
  const sketch = services.get('sketch');
  // Finish the active sketch; it is the profile only if it has a closed region (an open path has none).
  if (sketch.active()) {
    const finished = sketch.finish();
    if (finished && sketch.regions(finished).length > 0) return finished;
  }
  const document = services.get('document');
  const selected = services
    .get('selection')
    .get()
    .find((s) => s.kind === 'feature' && document.getFeature(s.id)?.type === 'sketch-core.sketch' && sketch.regions(s.id).length > 0);
  if (selected?.kind === 'feature') return selected.id;
  const features = document.listFeatures();
  const used = new Set(features.flatMap((f) => contributions.get('features', f.type)?.consumes?.(f.params) ?? []));
  return features.filter((f) => f.type === 'sketch-core.sketch' && !used.has(f.id) && sketch.regions(f.id).length > 0).at(-1)?.id ?? null;
}

/** Sweep (Inventor 2013: 3D-Modell › Erstellen › Sweeping, Shift+S): a profile along a path sketch. */
export default defineModule({
  id: 'feature-sweep',
  version: '1.0.0',
  requires: ['workspace-part', 'sketch-core', 'feature-extrude'],
  translations: {
    de: {
      'feature-sweep.sweep': 'Sweeping',
      'feature-sweep.profile': 'Profil',
      'feature-sweep.profiles_one': '{{count}} Profil gewählt',
      'feature-sweep.profiles_other': '{{count}} Profile gewählt',
      'feature-sweep.path': 'Pfad (Skizze)',
      'feature-sweep.pathMissing': 'Keine Pfad-Skizze',
      'feature-sweep.noProfile': 'Bitte mindestens ein Profil wählen.',
      'feature-sweep.noPath': 'Bitte eine Skizze mit Linien oder Bögen als Pfad wählen.',
      'feature-sweep.noSketch': 'Keine Skizze mit geschlossenem Profil vorhanden. Erst Profil- und Pfadskizze erstellen.',
    },
    en: {
      'feature-sweep.sweep': 'Sweep',
      'feature-sweep.profile': 'Profile',
      'feature-sweep.profiles_one': '{{count}} profile selected',
      'feature-sweep.profiles_other': '{{count}} profiles selected',
      'feature-sweep.path': 'Path (sketch)',
      'feature-sweep.pathMissing': 'No path sketch',
      'feature-sweep.noProfile': 'Please select at least one profile.',
      'feature-sweep.noPath': 'Please choose a sketch with lines or arcs as the path.',
      'feature-sweep.noSketch': 'There is no sketch with a closed profile. Create a profile sketch and a path sketch first.',
    },
  },
  contributes: {
    commands: [
      {
        id: 'feature-sweep.sweep',
        labelKey: 'feature-sweep.sweep',
        icon: ICON,
        shortcut: 'Shift+S',
        ribbon: { tab: '3d-model', group: 'feature-extrude.create', order: 30, size: 'small' },
        isEnabled: ({ services }) => services.has('ui') && services.has('view'),
        run: (ctx) => {
          const ui = ctx.services.get('ui');
          const sketchId = profileSketch(ctx);
          if (!sketchId) return ui.notify(translate('feature-sweep.noSketch'));
          ui.openDialog('feature-sweep.dialog', { sketchId });
        },
      },
    ],
    panels: [{ id: 'feature-sweep.dialog', titleKey: 'feature-sweep.sweep', component: SweepDialog, kind: 'floating' }],
    features: [
      {
        id: 'feature-sweep.sweep',
        version: 1,
        labelKey: 'feature-sweep.sweep',
        namePrefixKey: 'feature-sweep.sweep',
        icon: ICON,
        params: sweepParams,
        editPanel: 'feature-sweep.dialog',
        consumes: (params) => [String(params.sketchId), String(params.pathSketchId)],
      },
    ],
  },
  activate: (ctx) => {
    translate = (key) => ctx.t(key);
  },
});
