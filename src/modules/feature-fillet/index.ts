import { defineModule, type CommandContext } from '@core/api';
import { ChamferDialog, FilletDialog } from './EdgeDialog';
import { chamferParams, filletParams } from './params';

/** Every body is a mesh body (dense STL): fillet and chamfer cannot work on any of them. */
const onlyMeshBodies = ({ services }: CommandContext) => {
  const bodies = services.has('kernel') ? services.get('kernel').bodies() : [];
  return bodies.length > 0 && bodies.every((b) => b.mesh);
};

const ICONS = {
  fillet: '<path d="M4 20V10a6 6 0 016-6h10"/><path d="M4 20h16V4" stroke-dasharray="2 2"/>',
  chamfer: '<path d="M4 20V10l6-6h10"/><path d="M4 20h16V4" stroke-dasharray="2 2"/>',
};

/** Fillet and chamfer on picked edges (Inventor 2013: 3D-Modell › Ändern). Owns the "Modify" ribbon group. */
export default defineModule({
  id: 'feature-fillet',
  version: '1.0.0',
  requires: ['workspace-part'],
  translations: {
    de: {
      'feature-fillet.modify': 'Ändern',
      'feature-fillet.fillet': 'Rundung',
      'feature-fillet.chamfer': 'Fase',
      'feature-fillet.edges': 'Kanten',
      'feature-fillet.edgeCount_one': '{{count}} Kante gewählt',
      'feature-fillet.edgeCount_other': '{{count}} Kanten gewählt',
      'feature-fillet.keptEdges_one': '{{count}} Kante (unverändert)',
      'feature-fillet.keptEdges_other': '{{count}} Kanten (unverändert)',
      'feature-fillet.radius': 'Radius',
      'feature-fillet.distance': 'Abstand',
      'feature-fillet.hint': 'Kanten im Grafikbereich anklicken; ein zweiter Klick wählt ab.',
      'feature-fillet.noEdges': 'Bitte mindestens eine Kante wählen.',
    },
    en: {
      'feature-fillet.modify': 'Modify',
      'feature-fillet.fillet': 'Fillet',
      'feature-fillet.chamfer': 'Chamfer',
      'feature-fillet.edges': 'Edges',
      'feature-fillet.edgeCount_one': '{{count}} edge selected',
      'feature-fillet.edgeCount_other': '{{count}} edges selected',
      'feature-fillet.keptEdges_one': '{{count}} edge (unchanged)',
      'feature-fillet.keptEdges_other': '{{count}} edges (unchanged)',
      'feature-fillet.radius': 'Radius',
      'feature-fillet.distance': 'Distance',
      'feature-fillet.hint': 'Click edges in the graphics window; click again to deselect.',
      'feature-fillet.noEdges': 'Please select at least one edge.',
    },
  },
  contributes: {
    ribbonGroups: [{ id: 'feature-fillet.modify', tab: '3d-model', labelKey: 'feature-fillet.modify', order: 25 }],
    commands: [
      {
        id: 'feature-fillet.fillet',
        labelKey: 'feature-fillet.fillet',
        icon: ICONS.fillet,
        contextMenu: { kinds: ['edge'], order: 20 },
        ribbon: { tab: '3d-model', group: 'feature-fillet.modify', order: 20, size: 'large' },
        isEnabled: (ctx) => ctx.services.has('ui') && !onlyMeshBodies(ctx),
        run: ({ services }) => services.get('ui').openDialog('feature-fillet.filletDialog'),
      },
      {
        id: 'feature-fillet.chamfer',
        labelKey: 'feature-fillet.chamfer',
        icon: ICONS.chamfer,
        contextMenu: { kinds: ['edge'], order: 21 },
        ribbon: { tab: '3d-model', group: 'feature-fillet.modify', order: 30, size: 'small' },
        isEnabled: (ctx) => ctx.services.has('ui') && !onlyMeshBodies(ctx),
        run: ({ services }) => services.get('ui').openDialog('feature-fillet.chamferDialog'),
      },
    ],
    panels: [
      { id: 'feature-fillet.filletDialog', titleKey: 'feature-fillet.fillet', component: FilletDialog, kind: 'floating' },
      { id: 'feature-fillet.chamferDialog', titleKey: 'feature-fillet.chamfer', component: ChamferDialog, kind: 'floating' },
    ],
    features: [
      { id: 'feature-fillet.fillet', version: 1, labelKey: 'feature-fillet.fillet', namePrefixKey: 'feature-fillet.fillet', icon: ICONS.fillet, params: filletParams, editPanel: 'feature-fillet.filletDialog' },
      { id: 'feature-fillet.chamfer', version: 1, labelKey: 'feature-fillet.chamfer', namePrefixKey: 'feature-fillet.chamfer', icon: ICONS.chamfer, params: chamferParams, editPanel: 'feature-fillet.chamferDialog' },
    ],
  },
});
