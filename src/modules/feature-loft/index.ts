import { defineModule } from '@core/api';
import { loftParams } from './params';
import { LoftDialog } from './LoftDialog';

// Own artwork: a large and a small section joined by straight lines.
const ICON = '<ellipse cx="12" cy="19" rx="8" ry="2.5"/><ellipse cx="12" cy="5" rx="4" ry="1.5"/><path d="M4 19L8 5M20 19L16 5"/>';

let translate: (key: string) => string = (key) => key;

/** Loft (Inventor 2013: 3D-Modell › Erstellen › Erhebung, Shift+L): a solid through profiles of several sketches. */
export default defineModule({
  id: 'feature-loft',
  version: '1.0.0',
  requires: ['workspace-part', 'sketch-core', 'feature-extrude'],
  translations: {
    de: {
      'feature-loft.loft': 'Erhebung',
      'feature-loft.sections': 'Querschnitte (Skizzen)',
      'feature-loft.ruled': 'Gerade Übergänge (Regelfläche)',
      'feature-loft.tooFew': 'Bitte mindestens zwei Skizzen als Querschnitte wählen.',
      'feature-loft.noSketch': 'Für eine Erhebung braucht es mindestens zwei Skizzen mit geschlossenem Profil.',
    },
    en: {
      'feature-loft.loft': 'Loft',
      'feature-loft.sections': 'Sections (sketches)',
      'feature-loft.ruled': 'Straight transitions (ruled)',
      'feature-loft.tooFew': 'Please choose at least two sketches as sections.',
      'feature-loft.noSketch': 'A loft needs at least two sketches with a closed profile.',
    },
  },
  contributes: {
    commands: [
      {
        id: 'feature-loft.loft',
        labelKey: 'feature-loft.loft',
        icon: ICON,
        shortcut: 'Shift+L',
        ribbon: { tab: '3d-model', group: 'feature-extrude.create', order: 40, size: 'small' },
        isEnabled: ({ services }) => services.has('ui') && services.has('view'),
        run: ({ services, contributions }) => {
          const ui = services.get('ui');
          const sketch = services.get('sketch');
          if (sketch.active()) sketch.finish();
          const document = services.get('document');
          const features = document.listFeatures();
          const used = new Set(features.flatMap((f) => contributions.get('features', f.type)?.consumes?.(f.params) ?? []));
          const closed = features.filter((f) => f.type === 'sketch-core.sketch' && sketch.regions(f.id).length > 0);
          if (closed.length < 2) return ui.notify(translate('feature-loft.noSketch'));
          // Preselect the sketches selected in the browser, else all unused ones.
          const selection = services.get('selection').get().flatMap((s) => (s.kind === 'feature' ? [s.id] : []));
          const picked = closed.filter((f) => selection.includes(f.id)).map((f) => f.id);
          ui.openDialog('feature-loft.dialog', { sketchIds: picked.length >= 2 ? picked : closed.filter((f) => !used.has(f.id)).map((f) => f.id) });
        },
      },
    ],
    panels: [{ id: 'feature-loft.dialog', titleKey: 'feature-loft.loft', component: LoftDialog, kind: 'floating' }],
    features: [
      {
        id: 'feature-loft.loft',
        version: 1,
        labelKey: 'feature-loft.loft',
        namePrefixKey: 'feature-loft.loft',
        icon: ICON,
        params: loftParams,
        editPanel: 'feature-loft.dialog',
        consumes: (params) => (params.sections as { sketchId: string }[]).map((s) => s.sketchId),
      },
    ],
  },
  activate: (ctx) => {
    translate = (key) => ctx.t(key);
  },
});
