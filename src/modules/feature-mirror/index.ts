import { defineModule } from '@core/api';
import { MirrorDialog } from './MirrorDialog';
import { mirrorParams } from './params';

const ICON = '<path d="M12 3v18" stroke-dasharray="2 2"/><path d="M9 7L4 12l5 5z"/><path d="M15 7l5 5-5 5z" fill="currentColor" fill-opacity="0.3"/>';

/** Mirror (Inventor 2013: 3D-Modell › Muster › Spiegeln). */
export default defineModule({
  id: 'feature-mirror',
  version: '1.0.0',
  requires: ['feature-pattern'],
  translations: {
    de: {
      'feature-mirror.mirror': 'Spiegeln',
      'feature-mirror.source': 'Spiegeln von',
      'feature-mirror.mode.features': 'Features',
      'feature-mirror.mode.body': 'Volumenkörper',
      'feature-mirror.features': 'Features',
      'feature-mirror.featureCount_one': '{{count}} Feature gewählt',
      'feature-mirror.featureCount_other': '{{count}} Features gewählt',
      'feature-mirror.plane': 'Spiegelebene',
      'feature-mirror.planeSelected': 'Ebene gewählt',
      'feature-mirror.planeMissing': 'Ebene im Grafikbereich wählen',
      'feature-mirror.hint': 'Features im Modellbrowser wählen, Spiegelebene (Ursprungs-, Arbeitsebene oder ebene Fläche) im Grafikbereich anklicken.',
    },
    en: {
      'feature-mirror.mirror': 'Mirror',
      'feature-mirror.source': 'Mirror',
      'feature-mirror.mode.features': 'Features',
      'feature-mirror.mode.body': 'Solid body',
      'feature-mirror.features': 'Features',
      'feature-mirror.featureCount_one': '{{count}} feature selected',
      'feature-mirror.featureCount_other': '{{count}} features selected',
      'feature-mirror.plane': 'Mirror plane',
      'feature-mirror.planeSelected': 'Plane selected',
      'feature-mirror.planeMissing': 'Select a plane in the graphics window',
      'feature-mirror.hint': 'Select features in the model browser, click the mirror plane (origin or work plane, planar face) in the graphics window.',
    },
  },
  contributes: {
    commands: [
      {
        id: 'feature-mirror.mirror',
        labelKey: 'feature-mirror.mirror',
        icon: ICON,
        ribbon: { tab: '3d-model', group: 'feature-pattern.pattern', order: 30, size: 'small' },
        isEnabled: ({ services }) => services.has('ui'),
        run: ({ services }) => services.get('ui').openDialog('feature-mirror.dialog'),
      },
    ],
    panels: [{ id: 'feature-mirror.dialog', titleKey: 'feature-mirror.mirror', component: MirrorDialog, kind: 'floating' }],
    features: [
      { id: 'feature-mirror.mirror', version: 1, labelKey: 'feature-mirror.mirror', namePrefixKey: 'feature-mirror.mirror', icon: ICON, params: mirrorParams, editPanel: 'feature-mirror.dialog' },
    ],
  },
});
