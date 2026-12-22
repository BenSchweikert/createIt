import { defineModule, type CommandContext } from '@core/api';
import { threadParams } from './params';
import { ThreadDialog } from './ThreadDialog';

/** Every body is a mesh body (dense STL): a thread cannot work on any of them. */
const onlyMeshBodies = ({ services }: CommandContext) => {
  const bodies = services.has('kernel') ? services.get('kernel').bodies() : [];
  return bodies.length > 0 && bodies.every((b) => b.mesh);
};

// Own artwork: a bolt with thread lines.
const ICON = '<path d="M8 3h8v4H8z"/><path d="M9 7v14h6V7"/><path d="M9 10l6-1.5M9 13l6-1.5M9 16l6-1.5M9 19l6-1.5"/>';

/** Thread (Inventor 2013: 3D-Modell › Ändern › Gewinde), cut as real geometry for 3D printing. */
export default defineModule({
  id: 'feature-thread',
  version: '1.0.0',
  requires: ['feature-fillet'],
  translations: {
    de: {
      'feature-thread.thread': 'Gewinde',
      'feature-thread.face': 'Fläche',
      'feature-thread.faceMissing': 'Runde Fläche wählen (Bolzen oder Bohrung)',
      'feature-thread.faceOuter': 'Außengewinde auf Ø {{diameter}} mm',
      'feature-thread.faceInner': 'Innengewinde in Bohrung Ø {{diameter}} mm',
      'feature-thread.size': 'Größe',
      'feature-thread.pitch': 'Steigung',
      'feature-thread.coreHint': 'Die Bohrung sollte den Kerndurchmesser haben: Ø {{core}} mm.',
      'feature-thread.shaftHint': 'Der Bolzen sollte den Nenndurchmesser haben: Ø {{nominal}} mm.',
      'feature-thread.fullLength': 'Volle Länge',
      'feature-thread.length': 'Länge',
      'feature-thread.offset': 'Versatz',
      'feature-thread.flip': 'Am anderen Ende beginnen',
      'feature-thread.rotation': 'Richtung',
      'feature-thread.rotation.right': 'Rechtsgängig',
      'feature-thread.rotation.left': 'Linksgängig',
      'feature-thread.clearance': 'Spiel (Druck)',
      'feature-thread.hint':
        'Das Gewinde wird als echte Geometrie geschnitten (ISO-Profil, 60°). Das Spiel weitet die Gewinderille je Flanke, damit gedruckte Teile zusammenpassen; 0,1–0,2 mm sind üblich. Vorgabe ist der Parameter „clearance“ aus Optionen › Druck.',
      'feature-thread.noFace': 'Bitte eine runde Fläche (Bolzen oder Bohrung) wählen.',
    },
    en: {
      'feature-thread.thread': 'Thread',
      'feature-thread.face': 'Face',
      'feature-thread.faceMissing': 'Select a round face (shaft or hole)',
      'feature-thread.faceOuter': 'External thread on Ø {{diameter}} mm',
      'feature-thread.faceInner': 'Internal thread in hole Ø {{diameter}} mm',
      'feature-thread.size': 'Size',
      'feature-thread.pitch': 'Pitch',
      'feature-thread.coreHint': 'The hole should have the minor diameter: Ø {{core}} mm.',
      'feature-thread.shaftHint': 'The shaft should have the nominal diameter: Ø {{nominal}} mm.',
      'feature-thread.fullLength': 'Full Length',
      'feature-thread.length': 'Length',
      'feature-thread.offset': 'Offset',
      'feature-thread.flip': 'Start at the other end',
      'feature-thread.rotation': 'Direction',
      'feature-thread.rotation.right': 'Right Hand',
      'feature-thread.rotation.left': 'Left Hand',
      'feature-thread.clearance': 'Clearance (print)',
      'feature-thread.hint':
        'The thread is cut as real geometry (ISO profile, 60°). The clearance widens the groove per flank so printed parts fit together; 0.1–0.2 mm is common. The default is the parameter "clearance" from Options › Printing.',
      'feature-thread.noFace': 'Please select a round face (shaft or hole).',
    },
  },
  contributes: {
    commands: [
      {
        id: 'feature-thread.thread',
        labelKey: 'feature-thread.thread',
        icon: ICON,
        contextMenu: { kinds: ['face'], order: 35, when: (item) => item?.kind === 'face' && !!item.cylinder },
        ribbon: { tab: '3d-model', group: 'feature-fillet.modify', order: 50, size: 'small' },
        isEnabled: (ctx) => ctx.services.has('ui') && !onlyMeshBodies(ctx),
        run: ({ services }) => services.get('ui').openDialog('feature-thread.dialog'),
      },
    ],
    panels: [{ id: 'feature-thread.dialog', titleKey: 'feature-thread.thread', component: ThreadDialog, kind: 'floating' }],
    features: [
      {
        id: 'feature-thread.thread',
        version: 1,
        labelKey: 'feature-thread.thread',
        namePrefixKey: 'feature-thread.thread',
        icon: ICON,
        params: threadParams,
        editPanel: 'feature-thread.dialog',
      },
    ],
  },
});
