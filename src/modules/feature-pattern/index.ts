import { defineModule } from '@core/api';
import { circularParams, rectangularParams } from './params';
import { CircularDialog, RectangularDialog } from './PatternDialogs';

const ICONS = {
  rectangular: '<rect x="3" y="3" width="6" height="6"/><rect x="15" y="3" width="6" height="6"/><rect x="3" y="15" width="6" height="6"/><rect x="15" y="15" width="6" height="6"/>',
  circular: '<circle cx="12" cy="12" r="8" stroke-dasharray="2 2"/><circle cx="12" cy="4" r="2"/><circle cx="19" cy="16" r="2"/><circle cx="5" cy="16" r="2"/>',
};

/** Rectangular and circular patterns (Inventor 2013: 3D-Modell › Muster). Owns the "Pattern" group. */
export default defineModule({
  id: 'feature-pattern',
  version: '1.0.0',
  requires: ['workspace-part'],
  translations: {
    de: {
      'feature-pattern.group': 'Muster',
      'feature-pattern.rectangular': 'Rechteckig',
      'feature-pattern.circular': 'Polar',
      'feature-pattern.namePrefix.rectangular': 'Rechteckige Anordnung',
      'feature-pattern.namePrefix.circular': 'Polare Anordnung',
      'feature-pattern.source': 'Muster von',
      'feature-pattern.mode.features': 'Features',
      'feature-pattern.mode.body': 'Volumenkörper',
      'feature-pattern.features': 'Features',
      'feature-pattern.featureCount_one': '{{count}} Feature gewählt',
      'feature-pattern.featureCount_other': '{{count}} Features gewählt',
      'feature-pattern.hint': 'Features im Modellbrowser anklicken (Strg für mehrere).',
      'feature-pattern.direction1': 'Richtung 1',
      'feature-pattern.direction2': 'Richtung 2',
      'feature-pattern.useDirection2': 'Zweite Richtung',
      'feature-pattern.reverse': 'Umkehren',
      'feature-pattern.count': 'Anzahl',
      'feature-pattern.spacing': 'Abstand',
      'feature-pattern.rotationAxis': 'Drehachse',
      'feature-pattern.angle': 'Winkel (°)',
      'feature-pattern.axis.x': 'X-Achse',
      'feature-pattern.axis.y': 'Y-Achse',
      'feature-pattern.axis.z': 'Z-Achse',
    },
    en: {
      'feature-pattern.group': 'Pattern',
      'feature-pattern.rectangular': 'Rectangular',
      'feature-pattern.circular': 'Circular',
      'feature-pattern.namePrefix.rectangular': 'Rectangular Pattern',
      'feature-pattern.namePrefix.circular': 'Circular Pattern',
      'feature-pattern.source': 'Pattern of',
      'feature-pattern.mode.features': 'Features',
      'feature-pattern.mode.body': 'Solid body',
      'feature-pattern.features': 'Features',
      'feature-pattern.featureCount_one': '{{count}} feature selected',
      'feature-pattern.featureCount_other': '{{count}} features selected',
      'feature-pattern.hint': 'Click features in the model browser (Ctrl for several).',
      'feature-pattern.direction1': 'Direction 1',
      'feature-pattern.direction2': 'Direction 2',
      'feature-pattern.useDirection2': 'Second direction',
      'feature-pattern.reverse': 'Reverse',
      'feature-pattern.count': 'Count',
      'feature-pattern.spacing': 'Spacing',
      'feature-pattern.rotationAxis': 'Rotation axis',
      'feature-pattern.angle': 'Angle (°)',
      'feature-pattern.axis.x': 'X Axis',
      'feature-pattern.axis.y': 'Y Axis',
      'feature-pattern.axis.z': 'Z Axis',
    },
  },
  contributes: {
    ribbonGroups: [{ id: 'feature-pattern.pattern', tab: '3d-model', labelKey: 'feature-pattern.group', order: 26 }],
    commands: [
      {
        id: 'feature-pattern.rectangular',
        labelKey: 'feature-pattern.rectangular',
        icon: ICONS.rectangular,
        ribbon: { tab: '3d-model', group: 'feature-pattern.pattern', order: 10, size: 'large' },
        isEnabled: ({ services }) => services.has('ui'),
        run: ({ services }) => services.get('ui').openDialog('feature-pattern.rectangularDialog'),
      },
      {
        id: 'feature-pattern.circular',
        labelKey: 'feature-pattern.circular',
        icon: ICONS.circular,
        ribbon: { tab: '3d-model', group: 'feature-pattern.pattern', order: 20, size: 'small' },
        isEnabled: ({ services }) => services.has('ui'),
        run: ({ services }) => services.get('ui').openDialog('feature-pattern.circularDialog'),
      },
    ],
    panels: [
      { id: 'feature-pattern.rectangularDialog', titleKey: 'feature-pattern.namePrefix.rectangular', component: RectangularDialog, kind: 'floating' },
      { id: 'feature-pattern.circularDialog', titleKey: 'feature-pattern.namePrefix.circular', component: CircularDialog, kind: 'floating' },
    ],
    features: [
      { id: 'feature-pattern.rectangular', version: 1, labelKey: 'feature-pattern.rectangular', namePrefixKey: 'feature-pattern.namePrefix.rectangular', icon: ICONS.rectangular, params: rectangularParams, editPanel: 'feature-pattern.rectangularDialog' },
      { id: 'feature-pattern.circular', version: 1, labelKey: 'feature-pattern.circular', namePrefixKey: 'feature-pattern.namePrefix.circular', icon: ICONS.circular, params: circularParams, editPanel: 'feature-pattern.circularDialog' },
    ],
  },
});
