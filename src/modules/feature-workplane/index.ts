import { defineModule } from '@core/api';
import { tangentPlaneParams, workPlaneParams } from './params';
import { WorkPlaneDialog } from './WorkPlaneDialog';

const ICON = '<path d="M3 16l6-8h12l-6 8z"/><path d="M12 4v4M10 6l2-2 2 2"/>';

/** Work planes offset from a plane or tangent to a round face (Inventor 2013: 3D-Modell › Arbeitselemente › Ebene). */
export default defineModule({
  id: 'feature-workplane',
  version: '1.0.0',
  requires: ['workspace-part'],
  translations: {
    de: {
      'feature-workplane.group': 'Arbeitselemente',
      'feature-workplane.plane': 'Ebene',
      'feature-workplane.namePrefix': 'Arbeitsebene',
      'feature-workplane.base': 'Ausgangsebene',
      'feature-workplane.baseSelected': 'Ebene gewählt',
      'feature-workplane.baseMissing': 'Ebene, ebene Fläche oder runde Fläche anklicken',
      'feature-workplane.offset': 'Versatz',
      'feature-workplane.tangentName': 'Ebene tangential an Rundung',
      'feature-workplane.cylinderOuter': 'Runde Außenfläche, Ø {{diameter}} mm',
      'feature-workplane.cylinderInner': 'Bohrung (Innenfläche), Ø {{diameter}} mm',
      'feature-workplane.angle': 'Winkel um die Achse (°)',
      'feature-workplane.angleHint': '0° = oben (+Z), gedreht rechtsherum um die Achse',
      'feature-workplane.angleHintVertical': '0° = Richtung +X, gedreht rechtsherum um die Achse',
      'feature-workplane.position': 'Verschiebung entlang der Achse',
      'feature-workplane.distance': 'Abstand zur Fläche',
    },
    en: {
      'feature-workplane.group': 'Work Features',
      'feature-workplane.plane': 'Plane',
      'feature-workplane.namePrefix': 'Work Plane',
      'feature-workplane.base': 'Base plane',
      'feature-workplane.baseSelected': 'Plane selected',
      'feature-workplane.baseMissing': 'Click a plane, a planar face or a round face',
      'feature-workplane.offset': 'Offset',
      'feature-workplane.tangentName': 'Plane tangent to a round face',
      'feature-workplane.cylinderOuter': 'Round outer face, Ø {{diameter}} mm',
      'feature-workplane.cylinderInner': 'Bore (inner face), Ø {{diameter}} mm',
      'feature-workplane.angle': 'Angle around the axis (°)',
      'feature-workplane.angleHint': '0° = up (+Z), turning right-handed around the axis',
      'feature-workplane.angleHintVertical': '0° = towards +X, turning right-handed around the axis',
      'feature-workplane.position': 'Shift along the axis',
      'feature-workplane.distance': 'Distance from the face',
    },
  },
  contributes: {
    ribbonGroups: [{ id: 'feature-workplane.work', tab: '3d-model', labelKey: 'feature-workplane.group', order: 27 }],
    commands: [
      {
        id: 'feature-workplane.plane',
        labelKey: 'feature-workplane.plane',
        icon: ICON,
        shortcut: ']',
        contextMenu: { kinds: ['face', 'originPlane', 'workPlane'], order: 40, labelKey: 'feature-workplane.namePrefix', when: (item) => item?.kind !== 'face' || !!item.plane || !!item.cylinder },
        ribbon: { tab: '3d-model', group: 'feature-workplane.work', order: 10, size: 'large' },
        isEnabled: ({ services }) => services.has('ui'),
        run: ({ services }) => services.get('ui').openDialog('feature-workplane.dialog'),
      },
    ],
    panels: [{ id: 'feature-workplane.dialog', titleKey: 'feature-workplane.namePrefix', component: WorkPlaneDialog, kind: 'floating' }],
    features: [
      {
        id: 'feature-workplane.tangent',
        version: 1,
        labelKey: 'feature-workplane.tangentName',
        namePrefixKey: 'feature-workplane.namePrefix',
        icon: ICON,
        params: tangentPlaneParams,
        editPanel: 'feature-workplane.dialog',
      },
      { id: 'feature-workplane.offset', version: 1, labelKey: 'feature-workplane.plane', namePrefixKey: 'feature-workplane.namePrefix', icon: ICON, params: workPlaneParams, editPanel: 'feature-workplane.dialog' },
    ],
  },
});
