import { defineModule } from '@core/api';
import { boxParams, cylinderParams } from './params';
import { BoxDialog, CylinderDialog } from './PrimitiveDialog';

const ICONS = {
  box: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
  cylinder: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/>',
};

/**
 * Primitives box and cylinder (Inventor 2013: 3D-Modell › Grundkörper).
 * Simplified: entered numerically, base on a plane parallel to XY, height along +Z.
 */
export default defineModule({
  id: 'feature-primitives',
  version: '1.0.0',
  requires: ['workspace-part'],
  translations: {
    de: {
      'feature-primitives.group': 'Grundkörper',
      'feature-primitives.box': 'Quader',
      'feature-primitives.cylinder': 'Zylinder',
      'feature-primitives.length': 'Länge (X)',
      'feature-primitives.width': 'Breite (Y)',
      'feature-primitives.height': 'Höhe (Z)',
      'feature-primitives.diameter': 'Durchmesser',
      'feature-primitives.position': 'Mittelpunkt der Grundfläche',
      'feature-primitives.x': 'X',
      'feature-primitives.y': 'Y',
      'feature-primitives.z': 'Z',
      'feature-primitives.invalid': 'Bitte gültige Maße eingeben.',
    },
    en: {
      'feature-primitives.group': 'Primitives',
      'feature-primitives.box': 'Box',
      'feature-primitives.cylinder': 'Cylinder',
      'feature-primitives.length': 'Length (X)',
      'feature-primitives.width': 'Width (Y)',
      'feature-primitives.height': 'Height (Z)',
      'feature-primitives.diameter': 'Diameter',
      'feature-primitives.position': 'Center of the base',
      'feature-primitives.x': 'X',
      'feature-primitives.y': 'Y',
      'feature-primitives.z': 'Z',
      'feature-primitives.invalid': 'Please enter valid dimensions.',
    },
  },
  contributes: {
    ribbonGroups: [{ id: 'feature-primitives.primitives', tab: '3d-model', labelKey: 'feature-primitives.group', order: 30 }],
    commands: [
      {
        id: 'feature-primitives.box',
        labelKey: 'feature-primitives.box',
        icon: ICONS.box,
        ribbon: { tab: '3d-model', group: 'feature-primitives.primitives', order: 10, size: 'large' },
        isEnabled: ({ services }) => services.has('ui'),
        run: ({ services }) => services.get('ui').openDialog('feature-primitives.boxDialog'),
      },
      {
        id: 'feature-primitives.cylinder',
        labelKey: 'feature-primitives.cylinder',
        icon: ICONS.cylinder,
        ribbon: { tab: '3d-model', group: 'feature-primitives.primitives', order: 20, size: 'large' },
        isEnabled: ({ services }) => services.has('ui'),
        run: ({ services }) => services.get('ui').openDialog('feature-primitives.cylinderDialog'),
      },
    ],
    panels: [
      { id: 'feature-primitives.boxDialog', titleKey: 'feature-primitives.box', component: BoxDialog, kind: 'floating' },
      { id: 'feature-primitives.cylinderDialog', titleKey: 'feature-primitives.cylinder', component: CylinderDialog, kind: 'floating' },
    ],
    features: [
      {
        id: 'feature-primitives.box',
        version: 1,
        labelKey: 'feature-primitives.box',
        namePrefixKey: 'feature-primitives.box',
        icon: ICONS.box,
        params: boxParams,
        editPanel: 'feature-primitives.boxDialog',
      },
      {
        id: 'feature-primitives.cylinder',
        version: 1,
        labelKey: 'feature-primitives.cylinder',
        namePrefixKey: 'feature-primitives.cylinder',
        icon: ICONS.cylinder,
        params: cylinderParams,
        editPanel: 'feature-primitives.cylinderDialog',
      },
    ],
  },
});
